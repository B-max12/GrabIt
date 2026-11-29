use std::time::Duration;
use reqwest::Url;

use super::{
    direct::DirectResolver, AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat,
    ResourceInfo,
};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;

pub struct CloudResolver;

pub fn is_cloud_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("drive.google.com")
        || host.contains("drive.usercontent.google.com")
        || host.contains("docs.google.com")
        || host.contains("dropbox.com")
        || host.contains("1drv.ms")
        || host.contains("onedrive.live.com")
        || host.contains("huggingface.co")
        || host.contains("pixeldrain.com")
        || host.contains("gofile.io")
}

pub fn extract_pixeldrain_id(url: &Url) -> Option<String> {
    let host = url.host_str().unwrap_or("").to_lowercase();
    if !host.contains("pixeldrain.com") {
        return None;
    }
    let segs: Vec<&str> = url.path_segments()?.filter(|s| !s.is_empty()).collect();
    if segs.len() >= 2 && segs[0] == "u" {
        return Some(segs[1].to_string());
    }
    if segs.len() >= 3 && segs[0] == "api" && segs[1] == "file" {
        return Some(segs[2].to_string());
    }
    None
}

pub fn extract_gofile_id(url: &Url) -> Option<String> {
    let host = url.host_str().unwrap_or("").to_lowercase();
    if !host.contains("gofile.io") {
        return None;
    }
    let segs: Vec<&str> = url.path_segments()?.filter(|s| !s.is_empty()).collect();
    if segs.len() >= 2 && segs[0] == "d" {
        return Some(segs[1].to_string());
    }
    None
}

pub fn extract_google_id(url: &Url) -> Option<String> {
    let url_str = url.as_str();
    for marker in &["/file/d/", "/document/d/", "/spreadsheets/d/", "/presentation/d/", "/d/"] {
        if let Some(pos) = url_str.find(marker) {
            let rest = &url_str[pos + marker.len()..];
            let id = rest.split(['/', '?', '&', '#']).next().unwrap_or(rest);
            if !id.is_empty() && id.len() >= 10 {
                return Some(id.to_string());
            }
        }
    }
    if let Some((_, id)) = url.query_pairs().find(|(k, _)| k == "id") {
        if !id.is_empty() {
            return Some(id.to_string());
        }
    }
    None
}

pub fn transform_cloud_url(url: &Url) -> Option<Url> {
    let host = url.host_str().unwrap_or("").to_lowercase();

    // 1. Google Drive -> modern usercontent direct endpoint that bypasses virus-scan HTML page
    if host.contains("drive.google.com") || host.contains("drive.usercontent.google.com") {
        if let Some(id) = extract_google_id(url) {
            let direct = format!(
                "https://drive.usercontent.google.com/download?id={}&export=download&confirm=t",
                id
            );
            return Url::parse(&direct).ok();
        }
    }

    // 2. Dropbox
    if host.contains("dropbox.com") {
        let mut new_url = url.clone();
        let pairs: Vec<(String, String)> = new_url
            .query_pairs()
            .filter(|(k, _)| k != "dl")
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();

        new_url.set_query(None);
        let mut serializer = new_url.query_pairs_mut();
        for (k, v) in pairs {
            serializer.append_pair(&k, &v);
        }
        serializer.append_pair("dl", "1");
        drop(serializer);
        return Some(new_url);
    }

    // 3. OneDrive
    if host.contains("onedrive.live.com") || host.contains("1drv.ms") {
        if url.path().contains("/embed") {
            let mut new_url = url.clone();
            let new_path = new_url.path().replace("/embed", "/download");
            new_url.set_path(&new_path);
            return Some(new_url);
        }
        if url.query_pairs().any(|(k, _)| k == "resid" || k == "id") {
            let mut new_url = url.clone();
            new_url.query_pairs_mut().append_pair("download", "1");
            return Some(new_url);
        }
    }

    // 4. Hugging Face (convert /blob/ to /resolve/ and ensure download=true for high-speed CDN streaming)
    if host.contains("huggingface.co") {
        let mut new_url = url.clone();
        let path = new_url.path().to_string();
        if path.contains("/blob/") {
            let direct_path = path.replace("/blob/", "/resolve/");
            new_url.set_path(&direct_path);
        }
        if !new_url.query_pairs().any(|(k, _)| k == "download") {
            new_url.query_pairs_mut().append_pair("download", "true");
        }
        return Some(new_url);
    }

    None
}

/// Parse hidden input value from Google Drive virus-scan confirmation HTML form.
fn extract_html_input(html: &str, name: &str) -> Option<String> {
    let needle = format!("name=\"{}\"", name);
    let pos = html.find(&needle)?;
    let slice = &html[pos..html.len().min(pos + 240)];
    let v_pos = slice.find("value=\"")?;
    let rest = &slice[v_pos + 7..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn extract_gdrive_filename_from_html(html: &str) -> Option<String> {
    // Look for <span class="uc-name-size"><a ...>FILENAME</a>
    if let Some(pos) = html.find("uc-name-size") {
        let slice = &html[pos..html.len().min(pos + 400)];
        if let Some(a_start) = slice.find("<a") {
            if let Some(gt) = slice[a_start..].find('>') {
                let rest = &slice[a_start + gt + 1..];
                if let Some(a_end) = rest.find("</a>") {
                    let name = rest[..a_end].trim();
                    if !name.is_empty() {
                        return Some(sanitize_filename(name));
                    }
                }
            }
        }
    }
    None
}

fn resolve_google_docs(url: &Url, id: &str) -> Option<ResourceInfo> {
    let path = url.path().to_lowercase();
    if path.contains("/document/") {
        let formats = vec![
            ResourceFormat {
                id: "gdoc_pdf".into(),
                group: FormatGroup::Document,
                label: "PDF Document (.pdf)".into(),
                container: "pdf".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Recommended".into()),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/document/d/{}/export?format=pdf", id),
                },
            },
            ResourceFormat {
                id: "gdoc_docx".into(),
                group: FormatGroup::Document,
                label: "Microsoft Word (.docx)".into(),
                container: "docx".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/document/d/{}/export?format=docx", id),
                },
            },
            ResourceFormat {
                id: "gdoc_txt".into(),
                group: FormatGroup::Document,
                label: "Plain Text (.txt)".into(),
                container: "txt".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/document/d/{}/export?format=txt", id),
                },
            },
            ResourceFormat {
                id: "gdoc_epub".into(),
                group: FormatGroup::Document,
                label: "EPUB eBook (.epub)".into(),
                container: "epub".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/document/d/{}/export?format=epub", id),
                },
            },
        ];
        return Some(ResourceInfo {
            title: format!("Google Document ({})", &id[..id.len().min(8)]),
            filename: format!("google-doc-{}.pdf", &id[..id.len().min(8)]),
            mime_type: Some("application/pdf".into()),
            final_url: url.to_string(),
            duration_seconds: None,
            formats,
        });
    }

    if path.contains("/spreadsheets/") {
        let formats = vec![
            ResourceFormat {
                id: "gsheet_xlsx".into(),
                group: FormatGroup::Document,
                label: "Excel Spreadsheet (.xlsx)".into(),
                container: "xlsx".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Recommended".into()),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/spreadsheets/d/{}/export?format=xlsx", id),
                },
            },
            ResourceFormat {
                id: "gsheet_csv".into(),
                group: FormatGroup::Document,
                label: "CSV Table (.csv)".into(),
                container: "csv".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/spreadsheets/d/{}/export?format=csv", id),
                },
            },
            ResourceFormat {
                id: "gsheet_pdf".into(),
                group: FormatGroup::Document,
                label: "PDF Document (.pdf)".into(),
                container: "pdf".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/spreadsheets/d/{}/export?format=pdf", id),
                },
            },
        ];
        return Some(ResourceInfo {
            title: format!("Google Sheet ({})", &id[..id.len().min(8)]),
            filename: format!("google-sheet-{}.xlsx", &id[..id.len().min(8)]),
            mime_type: Some("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".into()),
            final_url: url.to_string(),
            duration_seconds: None,
            formats,
        });
    }

    if path.contains("/presentation/") {
        let formats = vec![
            ResourceFormat {
                id: "gslides_pdf".into(),
                group: FormatGroup::Document,
                label: "PDF Presentation (.pdf)".into(),
                container: "pdf".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Recommended".into()),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/presentation/d/{}/export/pdf", id),
                },
            },
            ResourceFormat {
                id: "gslides_pptx".into(),
                group: FormatGroup::Document,
                label: "PowerPoint (.pptx)".into(),
                container: "pptx".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: None,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://docs.google.com/presentation/d/{}/export/pptx", id),
                },
            },
        ];
        return Some(ResourceInfo {
            title: format!("Google Slides ({})", &id[..id.len().min(8)]),
            filename: format!("google-slides-{}.pdf", &id[..id.len().min(8)]),
            mime_type: Some("application/pdf".into()),
            final_url: url.to_string(),
            duration_seconds: None,
            formats,
        });
    }

    None
}

impl Resolver for CloudResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_cloud_url(input.url)
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let host = input.url.host_str().unwrap_or("").to_lowercase();

        // 1. Google Docs / Sheets / Slides
        if host.contains("docs.google.com") {
            if let Some(id) = extract_google_id(input.url) {
                if let Some(info) = resolve_google_docs(input.url, &id) {
                    return Ok(info);
                }
            }
        }

        // 2. Google Drive with large-file confirmation bypass
        if host.contains("drive.google.com") || host.contains("drive.usercontent.google.com") {
            let id = extract_google_id(input.url).ok_or_else(|| {
                GrabitError::UnsupportedResource(
                    "Could not find a Google Drive file ID in this URL (folders must be shared as individual files).".to_string(),
                )
            })?;

            let mut direct_url = Url::parse(&format!(
                "https://drive.usercontent.google.com/download?id={}&export=download&confirm=t",
                id
            ))
            .map_err(|e| GrabitError::UnsupportedResource(e.to_string()))?;

            let mut probe = super::probe_url(input.client, &direct_url, input.timeout_secs).await?;

            // If Google Drive still responded with HTML (e.g. virus scan confirmation form with uuid),
            // fetch the form HTML and extract confirm/uuid tokens to get the real download URL.
            let is_html = probe
                .content_type
                .as_deref()
                .map(|c| c.contains("text/html"))
                .unwrap_or(false);

            if is_html {
                if let Ok(resp) = input
                    .client
                    .get(direct_url.clone())
                    .timeout(Duration::from_secs(input.timeout_secs))
                    .send()
                    .await
                {
                    if let Ok(html) = resp.text().await {
                        if let Some(uuid) = extract_html_input(&html, "uuid") {
                            let confirm = extract_html_input(&html, "confirm").unwrap_or_else(|| "t".to_string());
                            let confirmed = format!(
                                "https://drive.usercontent.google.com/download?id={}&export=download&confirm={}&uuid={}",
                                id, confirm, uuid
                            );
                            if let Ok(u) = Url::parse(&confirmed) {
                                direct_url = u;
                                if let Ok(p2) = super::probe_url(input.client, &direct_url, input.timeout_secs).await {
                                    probe = p2;
                                }
                            }
                        } else if html.contains("Google Drive - Quota exceeded") || html.contains("too many users have viewed or downloaded") {
                            return Err(GrabitError::Custom {
                                code: "RESOURCE_PROTECTED".into(),
                                message: "Google Drive download quota exceeded for this file. Try again later.".into(),
                            });
                        } else if html.contains("accounts.google.com/ServiceLogin") || html.contains("Request access") {
                            return Err(GrabitError::Custom {
                                code: "RESOURCE_PROTECTED".into(),
                                message: "This Google Drive file is private. Change sharing to 'Anyone with the link'.".into(),
                            });
                        } else if let Some(fname) = extract_gdrive_filename_from_html(&html) {
                            // Still give a direct format pointing to usercontent download
                            return Ok(ResourceInfo {
                                title: fname.clone(),
                                filename: fname.clone(),
                                mime_type: Some("application/octet-stream".into()),
                                final_url: direct_url.to_string(),
                                duration_seconds: None,
                                formats: vec![ResourceFormat {
                                    id: "gdrive_direct".into(),
                                    group: FormatGroup::Other,
                                    label: format!("Google Drive ({})", fname),
                                    container: std::path::Path::new(&fname)
                                        .extension()
                                        .and_then(|s| s.to_str())
                                        .unwrap_or("file")
                                        .to_lowercase(),
                                    size_bytes: None,
                                    size_is_estimate: false,
                                    tag: Some("Google Drive".into()),
                                    duration_seconds: None,
                                    source: FormatSource::Direct {
                                        url: direct_url.to_string(),
                                    },
                                }],
                            });
                        }
                    }
                }
            }

            let sub_input = AnalyzeInput {
                url: &direct_url,
                probe: &probe,
                client: input.client,
                timeout_secs: input.timeout_secs,
            };
            return DirectResolver.resolve(&sub_input).await;
        }

        // 3. Pixeldrain (metadata via /api/file/{id}/info -> direct /api/file/{id}?download)
        if let Some(pd_id) = extract_pixeldrain_id(input.url) {
            let info_url = format!("https://pixeldrain.com/api/file/{}/info", pd_id);
            let direct_url = format!("https://pixeldrain.com/api/file/{}?download", pd_id);
            let mut filename = format!("pixeldrain_{}.bin", pd_id);
            let mut size_bytes = None;
            let mut mime_type = Some("application/octet-stream".to_string());

            if let Ok(resp) = input
                .client
                .get(&info_url)
                .timeout(Duration::from_secs(input.timeout_secs))
                .send()
                .await
            {
                if let Ok(text) = resp.text().await {
                    if let Ok(json_val) = serde_json::from_str::<serde_json::Value>(&text) {
                        if let Some(name) = json_val.get("name").and_then(|v| v.as_str()) {
                            if !name.trim().is_empty() {
                                filename = sanitize_filename(name);
                            }
                        }
                        if let Some(sz) = json_val.get("size").and_then(|v| v.as_u64()) {
                            size_bytes = Some(sz);
                        }
                        if let Some(mime) = json_val.get("mime_type").and_then(|v| v.as_str()) {
                            mime_type = Some(mime.to_string());
                        }
                    }
                }
            }

            let ext = std::path::Path::new(&filename)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("bin")
                .to_lowercase();

            return Ok(ResourceInfo {
                title: filename.clone(),
                filename,
                mime_type,
                final_url: direct_url.clone(),
                duration_seconds: None,
                formats: vec![ResourceFormat {
                    id: "pixeldrain_direct".into(),
                    group: FormatGroup::Other,
                    label: "Pixeldrain Direct".into(),
                    container: ext,
                    size_bytes,
                    size_is_estimate: false,
                    tag: Some("Direct".into()),
                    duration_seconds: None,
                    source: FormatSource::Direct { url: direct_url },
                }],
            });
        }

        // 4. Gofile folder / file resolver (best-effort guest account token API)
        if let Some(gf_id) = extract_gofile_id(input.url) {
            if let Ok(acc_resp) = input
                .client
                .post("https://api.gofile.io/accounts")
                .timeout(Duration::from_secs(input.timeout_secs))
                .send()
                .await
            {
                if let Ok(acc_txt) = acc_resp.text().await {
                    if let Ok(acc_json) = serde_json::from_str::<serde_json::Value>(&acc_txt) {
                        if let Some(token) = acc_json
                            .get("data")
                            .and_then(|d| d.get("token"))
                            .and_then(|t| t.as_str())
                        {
                            let contents_url = format!("https://api.gofile.io/contents/{}", gf_id);
                            if let Ok(c_resp) = input
                                .client
                                .get(&contents_url)
                                .bearer_auth(token)
                                .header("X-Website-Token", "4fd6sg89d7s6")
                                .timeout(Duration::from_secs(input.timeout_secs))
                                .send()
                                .await
                            {
                                if let Ok(c_txt) = c_resp.text().await {
                                    if let Ok(c_json) = serde_json::from_str::<serde_json::Value>(&c_txt) {
                                        if let Some(children) = c_json
                                            .get("data")
                                            .and_then(|d| d.get("children"))
                                            .and_then(|c| c.as_object())
                                        {
                                            let mut formats = Vec::new();
                                            let mut first_name = format!("gofile_{}.bin", gf_id);
                                            for (idx, (_, child)) in children.iter().enumerate() {
                                                let link = child.get("link").and_then(|v| v.as_str()).unwrap_or("");
                                                let name = child
                                                    .get("name")
                                                    .and_then(|v| v.as_str())
                                                    .map(sanitize_filename)
                                                    .unwrap_or_else(|| format!("gofile_{}_{}.bin", gf_id, idx + 1));
                                                let size = child.get("size").and_then(|v| v.as_u64());
                                                if link.starts_with("http") {
                                                    if idx == 0 {
                                                        first_name = name.clone();
                                                    }
                                                    let ext = std::path::Path::new(&name)
                                                        .extension()
                                                        .and_then(|s| s.to_str())
                                                        .unwrap_or("bin")
                                                        .to_lowercase();
                                                    formats.push(ResourceFormat {
                                                        id: format!("gofile_{}", idx),
                                                        group: FormatGroup::Other,
                                                        label: name,
                                                        container: ext,
                                                        size_bytes: size,
                                                        size_is_estimate: false,
                                                        tag: Some(if idx == 0 { "Recommended".into() } else { "Gofile".into() }),
                                                        duration_seconds: None,
                                                        source: FormatSource::Direct {
                                                            url: link.to_string(),
                                                        },
                                                    });
                                                }
                                            }
                                            if !formats.is_empty() {
                                                return Ok(ResourceInfo {
                                                    title: first_name.clone(),
                                                    filename: first_name,
                                                    mime_type: None,
                                                    final_url: input.url.to_string(),
                                                    duration_seconds: None,
                                                    formats,
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // 5. Dropbox / OneDrive / Hugging Face
        let direct_url = transform_cloud_url(input.url).unwrap_or_else(|| input.url.clone());
        let probe = super::probe_url(input.client, &direct_url, input.timeout_secs).await?;
        let sub_input = AnalyzeInput {
            url: &direct_url,
            probe: &probe,
            client: input.client,
            timeout_secs: input.timeout_secs,
        };

        DirectResolver.resolve(&sub_input).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_google_drive_url_transform() {
        let url = Url::parse("https://drive.google.com/file/d/1A2B3C4D5E6F7G8H/view?usp=sharing").unwrap();
        assert!(is_cloud_url(&url));
        let direct = transform_cloud_url(&url).unwrap();
        assert_eq!(
            direct.as_str(),
            "https://drive.usercontent.google.com/download?id=1A2B3C4D5E6F7G8H&export=download&confirm=t"
        );
    }

    #[test]
    fn test_google_docs_resolve() {
        let url = Url::parse("https://docs.google.com/document/d/1A2B3C4D5E6F7G8H/edit").unwrap();
        assert!(is_cloud_url(&url));
        let id = extract_google_id(&url).unwrap();
        let info = resolve_google_docs(&url, &id).unwrap();
        assert_eq!(info.formats.len(), 4);
    }

    #[test]
    fn test_dropbox_url_transform() {
        let url = Url::parse("https://www.dropbox.com/s/xyz123/file.zip?dl=0").unwrap();
        assert!(is_cloud_url(&url));
        let direct = transform_cloud_url(&url).unwrap();
        assert!(direct.as_str().contains("dl=1"));
    }

    #[test]
    fn test_onedrive_url_transform() {
        let url = Url::parse("https://onedrive.live.com/embed?cid=123&resid=456").unwrap();
        assert!(is_cloud_url(&url));
        let direct = transform_cloud_url(&url).unwrap();
        assert!(direct.path().contains("/download"));
    }

    #[test]
    fn test_pixeldrain_and_gofile_extraction() {
        let pd = Url::parse("https://pixeldrain.com/u/AbCd1234").unwrap();
        assert!(is_cloud_url(&pd));
        assert_eq!(extract_pixeldrain_id(&pd).as_deref(), Some("AbCd1234"));

        let pd_api = Url::parse("https://pixeldrain.com/api/file/Zz9988").unwrap();
        assert_eq!(extract_pixeldrain_id(&pd_api).as_deref(), Some("Zz9988"));

        let gf = Url::parse("https://gofile.io/d/XyZ789").unwrap();
        assert!(is_cloud_url(&gf));
        assert_eq!(extract_gofile_id(&gf).as_deref(), Some("XyZ789"));
    }
}
