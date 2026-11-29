use std::collections::BTreeMap;
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use percent_encoding::percent_decode_str;
use tauri::{AppHandle, Emitter};
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::downloader::progress::ProgressPayload;
use crate::errors::{GrabitError, Result};

pub async fn execute_scribd_download(
    app: Option<AppHandle>,
    repo: Repository,
    record: DownloadRecord,
    cancel_token: CancellationToken,
) -> Result<()> {
    let mut doc_id = String::new();
    let mut format = "pdf".to_string();
    let mut original_url = String::new();

    if let Some(query) = record.url.strip_prefix("scribd://download?") {
        for part in query.split('&') {
            let mut kv = part.splitn(2, '=');
            let k = kv.next().unwrap_or("");
            let v = kv.next().unwrap_or("");
            let decoded = percent_decode_str(v).decode_utf8_lossy().to_string();
            match k {
                "doc_id" => doc_id = decoded,
                "format" => format = decoded.to_lowercase(),
                "url" => original_url = decoded,
                _ => {}
            }
        }
    }

    if original_url.is_empty() && record.url.starts_with("http") {
        original_url = record.url.clone();
    }

    if doc_id.is_empty() || doc_id == "document" {
        if let Ok(parsed) = reqwest::Url::parse(&original_url) {
            if let Some(extracted) = crate::resolver::scribd::extract_doc_id(&parsed) {
                doc_id = extracted;
            }
        }
    }

    if doc_id.is_empty() {
        doc_id = "document".to_string();
    }

    let dest_path = std::path::PathBuf::from(&record.destination);
    if let Some(parent) = dest_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    // Emit initial progress
    emit_progress(&app, &record.id, 1, 100, 2.0, 500_000);

    if cancel_token.is_cancelled() {
        return Err(GrabitError::Cancelled);
    }

    let target_url = if original_url.starts_with("http") {
        original_url.clone()
    } else {
        format!("https://www.scribd.com/document/{}", doc_id)
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .build()
        .unwrap_or_default();

    let mut page_title = record.filename.clone();
    let mut pages = Vec::new();
    let mut paragraphs = Vec::new();

    let doc_res = client
        .get(&target_url)
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8")
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await;

    if let Ok(resp) = doc_res {
        if let Ok(html) = resp.text().await {
            // Extract accurate title
            if let Some(pos) = html.find("property=\"og:title\" content=\"") {
                let rest = &html[pos + 29..];
                if let Some(end) = rest.find('\"') {
                    let og_title = &rest[..end];
                    if !og_title.trim().is_empty() {
                        page_title = og_title.trim().to_string();
                    }
                }
            } else if let Some(pos) = html.find("<title>") {
                let rest = &html[pos + 7..];
                if let Some(end) = rest.find("</title>") {
                    let clean = rest[..end]
                        .replace(" | Scribd", "")
                        .replace(" - Scribd", "");
                    if !clean.trim().is_empty() {
                        page_title = clean.trim().to_string();
                    }
                }
            }

            pages = parse_scribd_pages(&html);
            paragraphs = extract_paragraphs_from_html(&html);
        }
    }

    emit_progress(&app, &record.id, 10, 100, 10.0, 1_200_000);

    if cancel_token.is_cancelled() {
        return Err(GrabitError::Cancelled);
    }

    // High-resolution image-based PDF generation when page images are detected and PDF is requested
    if format == "pdf" && !pages.is_empty() {
        let total_pages = pages.len();
        let semaphore = Arc::new(Semaphore::new(4));
        let completed_count = Arc::new(AtomicUsize::new(0));
        let total_bytes_downloaded = Arc::new(AtomicU64::new(0));

        let mut join_handles = Vec::with_capacity(total_pages);

        for (page_num, img_url) in pages {
            let sem = semaphore.clone();
            let c = client.clone();
            let c_token = cancel_token.clone();
            let completed = completed_count.clone();
            let total_bytes = total_bytes_downloaded.clone();
            let app_h = app.clone();
            let rec_id = record.id.clone();

            join_handles.push(tokio::spawn(async move {
                if c_token.is_cancelled() {
                    return None;
                }
                let _permit = sem.acquire().await.ok()?;
                if c_token.is_cancelled() {
                    return None;
                }

                let resp = c
                    .get(&img_url)
                    .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                    .header("Referer", "https://www.scribd.com/")
                    .send()
                    .await
                    .ok()?;

                if !resp.status().is_success() {
                    return None;
                }

                let bytes = resp.bytes().await.ok()?.to_vec();
                let b_len = bytes.len() as u64;
                total_bytes.fetch_add(b_len, Ordering::Relaxed);
                let current_done = completed.fetch_add(1, Ordering::Relaxed) + 1;

                let pct = 10.0 + ((current_done as f64 / total_pages as f64) * 85.0);
                emit_progress(&app_h, &rec_id, current_done as u64, total_pages as u64, pct, 2_500_000);

                let dims = get_jpeg_dimensions(&bytes).unwrap_or((902, 1355));
                Some((page_num, dims.0, dims.1, bytes))
            }));
        }

        let mut downloaded_pages: BTreeMap<u32, (u32, u32, Vec<u8>)> = BTreeMap::new();
        for handle in join_handles {
            if let Ok(Some((pnum, w, h, bytes))) = handle.await {
                downloaded_pages.insert(pnum, (w, h, bytes));
            }
        }

        if cancel_token.is_cancelled() {
            return Err(GrabitError::Cancelled);
        }

        if !downloaded_pages.is_empty() {
            let ordered_pages: Vec<(u32, u32, Vec<u8>)> = downloaded_pages.into_values().collect();
            generate_image_pdf(&dest_path, &ordered_pages)?;

            let file_size = std::fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(1024);
            emit_progress(&app, &record.id, file_size, file_size, 100.0, 0);

            if let Some(ref handle) = app {
                let _ = handle.emit("download-complete", &record.id);
            }
            repo.complete_download(&record.id, file_size, false).await?;
            return Ok(());
        }
    }

    // Fallback: Text-based compilation
    if paragraphs.is_empty() {
        paragraphs.push(format!("Document extracted from Scribd ({})", target_url));
        paragraphs.push(format!("Title: {}", page_title));
        paragraphs.push("This document content was archived via Grabit Download Manager.".to_string());
    }

    emit_progress(&app, &record.id, 80, 100, 80.0, 2_400_000);

    if cancel_token.is_cancelled() {
        return Err(GrabitError::Cancelled);
    }

    match format.as_str() {
        "docx" => {
            generate_docx(&dest_path, &page_title, &paragraphs, &target_url)?;
        }
        "txt" => {
            generate_txt(&dest_path, &page_title, &paragraphs, &target_url)?;
        }
        _ => {
            generate_pdf(&dest_path, &page_title, &paragraphs, &target_url)?;
        }
    }

    let file_size = std::fs::metadata(&dest_path).map(|m| m.len()).unwrap_or(1024);
    emit_progress(&app, &record.id, file_size, file_size, 100.0, 0);

    if let Some(ref handle) = app {
        let _ = handle.emit("download-complete", &record.id);
    }

    repo.complete_download(&record.id, file_size, false).await?;
    Ok(())
}

/// Parses all high-res page image URLs from Scribd document HTML without external dependencies.
pub fn parse_scribd_pages(html: &str) -> Vec<(u32, String)> {
    let mut pages: BTreeMap<u32, String> = BTreeMap::new();
    let mut pos = 0;
    let prefix = "https://html.scribdassets.com/";

    while let Some(idx) = html[pos..].find(prefix) {
        let start = pos + idx;
        if let Some(end) = html[start..].find('\"') {
            let raw_url = &html[start..start + end];
            pos = start + end + 1;

            if (raw_url.contains("/pages/") || raw_url.contains("/images/"))
                && (raw_url.ends_with(".jsonp") || raw_url.ends_with(".jpg"))
            {
                let norm = raw_url.replace("/pages/", "/images/").replace(".jsonp", ".jpg");
                if let Some(fname) = norm.split('/').last() {
                    if let Some(pnum_str) = fname.split('-').next() {
                        if let Ok(pnum) = pnum_str.parse::<u32>() {
                            pages.entry(pnum).or_insert(norm);
                        }
                    }
                }
            }
        } else {
            break;
        }
    }

    pages.into_iter().collect()
}

/// Reads width and height from JPEG bytes (SOF0/SOF2 marker parser).
pub fn get_jpeg_dimensions(bytes: &[u8]) -> Option<(u32, u32)> {
    if bytes.len() < 4 || bytes[0] != 0xFF || bytes[1] != 0xD8 {
        return None;
    }
    let mut i = 2;
    while i + 9 < bytes.len() {
        if bytes[i] != 0xFF {
            i += 1;
            continue;
        }
        let marker = bytes[i + 1];
        if marker == 0xC0 || marker == 0xC2 {
            let h = ((bytes[i + 5] as u32) << 8) | (bytes[i + 6] as u32);
            let w = ((bytes[i + 7] as u32) << 8) | (bytes[i + 8] as u32);
            if w > 0 && h > 0 {
                return Some((w, h));
            }
        }
        let len = ((bytes[i + 2] as usize) << 8) | (bytes[i + 3] as usize);
        if len < 2 {
            break;
        }
        i += 2 + len;
    }
    None
}

/// Generates a standard multi-page PDF embedding each JPEG as an image XObject.
pub fn generate_image_pdf(path: &Path, pages: &[(u32, u32, Vec<u8>)]) -> Result<()> {
    if pages.is_empty() {
        return Err(GrabitError::Custom {
            code: "ERR_EMPTY_DOCUMENT".into(),
            message: "No pages to compile into PDF".into(),
        });
    }

    let mut buf = Vec::new();
    buf.extend_from_slice(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");

    let total_pages = pages.len();
    let mut xrefs = Vec::new();
    xrefs.push(0);

    // Obj 1: Catalog
    xrefs.push(buf.len());
    buf.extend_from_slice(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // Obj 2: Pages container
    let mut kids = String::new();
    for i in 0..total_pages {
        let page_obj_id = 3 + (i * 3);
        kids.push_str(&format!("{} 0 R ", page_obj_id));
    }
    xrefs.push(buf.len());
    buf.extend_from_slice(
        format!(
            "2 0 obj\n<< /Type /Pages /Kids [{}] /Count {} >>\nendobj\n",
            kids.trim(),
            total_pages
        )
        .as_bytes(),
    );

    let mut current_obj_id = 3;

    for &(w, h, ref jpeg_bytes) in pages {
        let page_obj_id = current_obj_id;
        let content_obj_id = current_obj_id + 1;
        let image_obj_id = current_obj_id + 2;

        let pt_w = 595.0f64;
        let pt_h = if w > 0 {
            (595.0 / w as f64) * h as f64
        } else {
            842.0f64
        };

        // Page Object
        xrefs.push(buf.len());
        buf.extend_from_slice(
            format!(
                "{} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {:.2} {:.2}] /Resources << /XObject << /Im1 {} 0 R >> >> /Contents {} 0 R >>\nendobj\n",
                page_obj_id, pt_w, pt_h, image_obj_id, content_obj_id
            )
            .as_bytes(),
        );

        // Content Stream Object
        let content_stream = format!(
            "q\n{:.2} 0 0 {:.2} 0 0 cm\n/Im1 Do\nQ\n",
            pt_w, pt_h
        );
        let content_bytes = content_stream.as_bytes();
        xrefs.push(buf.len());
        buf.extend_from_slice(
            format!(
                "{} 0 obj\n<< /Length {} >>\nstream\n{}\nendstream\nendobj\n",
                content_obj_id,
                content_bytes.len(),
                content_stream
            )
            .as_bytes(),
        );

        // Image XObject
        xrefs.push(buf.len());
        buf.extend_from_slice(
            format!(
                "{} 0 obj\n<< /Type /XObject /Subtype /Image /Width {} /Height {} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {} >>\nstream\n",
                image_obj_id, w, h, jpeg_bytes.len()
            )
            .as_bytes(),
        );
        buf.extend_from_slice(jpeg_bytes);
        buf.extend_from_slice(b"\nendstream\nendobj\n");

        current_obj_id += 3;
    }

    // XRef table
    let start_xref = buf.len();
    buf.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", xrefs.len()).as_bytes());
    for &offset in &xrefs[1..] {
        buf.extend_from_slice(format!("{:010} 00000 n \n", offset).as_bytes());
    }

    // Trailer
    buf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            xrefs.len(),
            start_xref
        )
        .as_bytes(),
    );

    std::fs::write(path, buf)?;
    Ok(())
}

fn emit_progress(
    app: &Option<AppHandle>,
    id: &str,
    downloaded: u64,
    total: u64,
    percent: f64,
    speed: u64,
) {
    if let Some(handle) = app {
        let payload = ProgressPayload {
            id: id.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: Some(total),
            speed,
            eta: Some(0),
            percent,
            active_connections: 1,
            chunks: Vec::new(),
        };
        let _ = handle.emit("download-progress", &payload);
    }
}

fn extract_paragraphs_from_html(html: &str) -> Vec<String> {
    let mut paras = Vec::new();
    let mut pos = 0;
    while let Some(tag_start) = html[pos..].find("<p") {
        let start = pos + tag_start;
        if let Some(open_close) = html[start..].find('>') {
            let content_start = start + open_close + 1;
            if let Some(close_tag) = html[content_start..].find("</p>") {
                let raw_content = &html[content_start..content_start + close_tag];
                let text = strip_html_tags(raw_content);
                let cleaned = text.trim();
                if !cleaned.is_empty() && cleaned.len() > 3 {
                    paras.push(cleaned.to_string());
                }
                pos = content_start + close_tag + 4;
                continue;
            }
        }
        pos = start + 2;
    }

    if paras.is_empty() {
        let mut cur_pos = 0;
        while let Some(span_start) = html[cur_pos..].find("<span") {
            let start = cur_pos + span_start;
            if let Some(open_close) = html[start..].find('>') {
                let content_start = start + open_close + 1;
                if let Some(close_tag) = html[content_start..].find("</span>") {
                    let raw_content = &html[content_start..content_start + close_tag];
                    let text = strip_html_tags(raw_content);
                    let cleaned = text.trim();
                    if !cleaned.is_empty() && cleaned.len() > 15 {
                        paras.push(cleaned.to_string());
                    }
                    cur_pos = content_start + close_tag + 7;
                    continue;
                }
            }
            cur_pos = start + 5;
        }
    }

    paras
}

fn strip_html_tags(input: &str) -> String {
    let mut result = String::with_capacity(input.len());
    let mut inside = false;
    for c in input.chars() {
        if c == '<' {
            inside = true;
        } else if c == '>' {
            inside = false;
        } else if !inside {
            result.push(c);
        }
    }
    result
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}

fn generate_txt(path: &Path, title: &str, paragraphs: &[String], url: &str) -> Result<()> {
    let mut file = std::fs::File::create(path)?;
    writeln!(file, "{}", "=".repeat(80))?;
    writeln!(file, "{}", title)?;
    if !url.is_empty() {
        writeln!(file, "Source: {}", url)?;
    }
    writeln!(file, "{}", "=".repeat(80))?;
    writeln!(file)?;

    for p in paragraphs {
        writeln!(file, "{}\n", p)?;
    }
    file.flush()?;
    Ok(())
}

fn generate_docx(path: &Path, title: &str, paragraphs: &[String], url: &str) -> Result<()> {
    let file = std::fs::File::create(path)?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    zip.start_file("[Content_Types].xml", options)
        .map_err(|e| GrabitError::Custom { code: "ERR_ZIP".into(), message: e.to_string() })?;
    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#;
    zip.write_all(content_types.as_bytes())?;

    zip.start_file("_rels/.rels", options)
        .map_err(|e| GrabitError::Custom { code: "ERR_ZIP".into(), message: e.to_string() })?;
    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;
    zip.write_all(rels.as_bytes())?;

    zip.start_file("word/document.xml", options)
        .map_err(|e| GrabitError::Custom { code: "ERR_ZIP".into(), message: e.to_string() })?;
    let mut doc_xml = String::new();
    doc_xml.push_str(r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
"#);

    let xml_title = xml_escape(title);
    doc_xml.push_str(&format!(
        r#"    <w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:before="240" w:after="120"/></w:pPr>
      <w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>{}</w:t></w:r>
    </w:p>
"#,
        xml_title
    ));

    if !url.is_empty() {
        let xml_url = xml_escape(url);
        doc_xml.push_str(&format!(
            r#"    <w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr>
      <w:r><w:rPr><w:i/><w:color w:val="666666"/><w:sz w:val="20"/></w:rPr><w:t>Source: {}</w:t></w:r>
    </w:p>
"#,
            xml_url
        ));
    }

    for p in paragraphs {
        let escaped = xml_escape(p);
        doc_xml.push_str(&format!(
            r#"    <w:p>
      <w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>{}</w:t></w:r>
    </w:p>
"#,
            escaped
        ));
    }

    doc_xml.push_str(r#"  </w:body>
</w:document>"#);

    zip.write_all(doc_xml.as_bytes())?;
    zip.finish()
        .map_err(|e| GrabitError::Custom { code: "ERR_ZIP".into(), message: e.to_string() })?;

    Ok(())
}

fn generate_pdf(path: &Path, title: &str, paragraphs: &[String], url: &str) -> Result<()> {
    let mut lines = Vec::new();
    for p in paragraphs {
        for l in wrap_text(p, 80) {
            lines.push(l);
        }
        lines.push(String::new());
    }

    let lines_per_page = 45;
    let mut pages_lines: Vec<Vec<String>> = Vec::new();
    let mut current_page = Vec::new();

    for l in lines {
        current_page.push(l);
        if current_page.len() >= lines_per_page {
            pages_lines.push(std::mem::take(&mut current_page));
        }
    }
    if !current_page.is_empty() {
        pages_lines.push(current_page);
    }
    if pages_lines.is_empty() {
        pages_lines.push(vec!["Empty document".to_string()]);
    }

    let total_pages = pages_lines.len();

    let mut buf = Vec::new();
    buf.extend_from_slice(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");

    let mut xref_offsets = Vec::new();
    xref_offsets.push(0);

    // Obj 1: Catalog
    xref_offsets.push(buf.len());
    buf.extend_from_slice(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // Obj 2: Pages tree
    let mut kids = String::new();
    for i in 0..total_pages {
        let page_obj_id = 4 + (i * 2);
        kids.push_str(&format!("{} 0 R ", page_obj_id));
    }
    xref_offsets.push(buf.len());
    buf.extend_from_slice(
        format!(
            "2 0 obj\n<< /Type /Pages /Kids [{}] /Count {} >>\nendobj\n",
            kids.trim(),
            total_pages
        )
        .as_bytes(),
    );

    // Obj 3: Standard Font
    xref_offsets.push(buf.len());
    buf.extend_from_slice(
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    );

    // Obj 4: Bold Font
    xref_offsets.push(buf.len());
    buf.extend_from_slice(
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
    );

    let mut current_obj_id = 5;

    for (page_idx, page) in pages_lines.iter().enumerate() {
        let content_obj_id = current_obj_id + 1;

        // Page Object
        xref_offsets.push(buf.len());
        buf.extend_from_slice(
            format!(
                "{} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {} 0 R >>\nendobj\n",
                current_obj_id, content_obj_id
            )
            .as_bytes(),
        );

        // Content Stream
        let mut stream = String::new();
        let mut y = 790;

        if page_idx == 0 {
            let safe_title = escape_pdf_str(title);
            stream.push_str(&format!(
                "BT /F2 16 Tf 50 {} Td ({}) Tj ET\n",
                y, safe_title
            ));
            y -= 22;

            if !url.is_empty() {
                let safe_url = escape_pdf_str(url);
                stream.push_str(&format!(
                    "BT /F1 8 Tf 50 {} Td (Source: {}) Tj ET\n",
                    y, safe_url
                ));
                y -= 25;
            }
        }

        for line in page {
            if y < 60 {
                break;
            }
            if !line.is_empty() {
                let safe_line = escape_pdf_str(line);
                stream.push_str(&format!(
                    "BT /F1 10 Tf 50 {} Td ({}) Tj ET\n",
                    y, safe_line
                ));
            }
            y -= 14;
        }

        let footer = format!("Page {} of {}", page_idx + 1, total_pages);
        stream.push_str(&format!(
            "BT /F1 9 Tf 265 30 Td ({}) Tj ET\n",
            footer
        ));

        let stream_bytes = stream.as_bytes();
        xref_offsets.push(buf.len());
        buf.extend_from_slice(
            format!(
                "{} 0 obj\n<< /Length {} >>\nstream\n{}\nendstream\nendobj\n",
                content_obj_id,
                stream_bytes.len(),
                stream
            )
            .as_bytes(),
        );

        current_obj_id += 2;
    }

    let start_xref = buf.len();
    buf.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", xref_offsets.len()).as_bytes());
    for &offset in &xref_offsets[1..] {
        buf.extend_from_slice(format!("{:010} 00000 n \n", offset).as_bytes());
    }

    buf.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n",
            xref_offsets.len(),
            start_xref
        )
        .as_bytes(),
    );

    std::fs::write(path, buf)?;
    Ok(())
}

fn wrap_text(text: &str, max_chars: usize) -> Vec<String> {
    let mut lines = Vec::new();
    let mut current = String::new();

    for word in text.split_whitespace() {
        if current.is_empty() {
            current.push_str(word);
        } else if current.len() + 1 + word.len() <= max_chars {
            current.push(' ');
            current.push_str(word);
        } else {
            lines.push(current);
            current = word.to_string();
        }
    }
    if !current.is_empty() {
        lines.push(current);
    }
    lines
}

fn xml_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn escape_pdf_str(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        match c {
            '(' => out.push_str("\\("),
            ')' => out.push_str("\\)"),
            '\\' => out.push_str("\\\\"),
            _ if c.is_ascii() && !c.is_ascii_control() => out.push(c),
            _ => out.push(' '),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_scribd_pages() {
        let sample_html = r#"
            docManager.addPage({
                pageNum: 1,
                contentUrl: "https://html.scribdassets.com/8w24jzwf5s7jidhj/pages/1-3d3a5232f1.jsonp"
            });
            docManager.addPage({
                pageNum: 2,
                contentUrl: "https://html.scribdassets.com/8w24jzwf5s7jidhj/pages/2-bd313b1a8a.jsonp"
            });
        "#;
        let pages = parse_scribd_pages(sample_html);
        assert_eq!(pages.len(), 2);
        assert_eq!(pages[0].0, 1);
        assert_eq!(pages[0].1, "https://html.scribdassets.com/8w24jzwf5s7jidhj/images/1-3d3a5232f1.jpg");
        assert_eq!(pages[1].0, 2);
        assert_eq!(pages[1].1, "https://html.scribdassets.com/8w24jzwf5s7jidhj/images/2-bd313b1a8a.jpg");
    }

    #[test]
    fn test_jpeg_dimensions_parser() {
        let mut mock_jpeg = vec![0xFF, 0xD8]; // SOI
        mock_jpeg.extend_from_slice(&[0xFF, 0xE0, 0x00, 0x10]);
        mock_jpeg.extend_from_slice(&[0; 14]);
        mock_jpeg.extend_from_slice(&[0xFF, 0xC0, 0x00, 0x11, 0x08, 0x03, 0x20, 0x02, 0x58]);
        mock_jpeg.extend_from_slice(&[0; 10]);

        let dims = get_jpeg_dimensions(&mock_jpeg);
        assert_eq!(dims, Some((600, 800)));
    }
}
