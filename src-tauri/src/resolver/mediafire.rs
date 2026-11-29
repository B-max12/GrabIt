use reqwest::Url;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct MediaFireResolver;

pub fn is_mediafire_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("mediafire.com")
}

pub fn extract_mediafire_direct_url(html: &str) -> Option<String> {
    // 1. Search for href="https://download*.mediafire.com/..."
    if let Some(pos) = html.find("href=\"https://download") {
        let after = &html[pos + 6..];
        if let Some(end) = after.find('"') {
            let u = &after[..end];
            if !u.is_empty() {
                return Some(u.to_string());
            }
        }
    }

    // 2. Search for id="downloadButton" href="..."
    if let Some(pos) = html.find("id=\"downloadButton\"") {
        let snippet = &html[pos..pos + 500.min(html.len() - pos)];
        if let Some(hpos) = snippet.find("href=\"") {
            let after = &snippet[hpos + 6..];
            if let Some(end) = after.find('"') {
                let u = &after[..end];
                if u.starts_with("http") {
                    return Some(u.to_string());
                }
            }
        }
    }

    // 3. Search aria-label="Download file" href="..."
    if let Some(pos) = html.find("aria-label=\"Download file\"") {
        let snippet = &html[pos.saturating_sub(200)..pos + 300.min(html.len() - pos)];
        if let Some(hpos) = snippet.find("href=\"") {
            let after = &snippet[hpos + 6..];
            if let Some(end) = after.find('"') {
                let u = &after[..end];
                if u.starts_with("http") {
                    return Some(u.to_string());
                }
            }
        }
    }

    None
}

pub fn extract_mediafire_filename(html: &str) -> Option<String> {
    // 1. <div class="filename">...</div>
    if let Some(pos) = html.find("class=\"filename\"") {
        let snippet = &html[pos..pos + 300.min(html.len() - pos)];
        if let Some(start) = snippet.find('>') {
            let after = &snippet[start + 1..];
            if let Some(end) = after.find('<') {
                let name = after[..end].trim();
                if !name.is_empty() {
                    return Some(name.to_string());
                }
            }
        }
    }

    // 2. <meta property="og:title" content="...">
    if let Some(pos) = html.find("property=\"og:title\"") {
        let snippet = &html[pos..pos + 300.min(html.len() - pos)];
        if let Some(cpos) = snippet.find("content=\"") {
            let after = &snippet[cpos + 9..];
            if let Some(end) = after.find('"') {
                let name = after[..end].trim();
                if !name.is_empty() {
                    return Some(name.to_string());
                }
            }
        }
    }

    None
}

pub fn parse_size_str(text: &str) -> Option<u64> {
    // e.g. "12.34 MB", "500 KB", "1.2 GB"
    let parts: Vec<&str> = text.split_whitespace().collect();
    if parts.len() < 2 {
        return None;
    }
    let val: f64 = parts[0].parse().ok()?;
    let unit = parts[1].to_uppercase();
    let bytes = match unit.as_str() {
        "B" => val as u64,
        "KB" | "KIB" => (val * 1024.0) as u64,
        "MB" | "MIB" => (val * 1024.0 * 1024.0) as u64,
        "GB" | "GIB" => (val * 1024.0 * 1024.0 * 1024.0) as u64,
        _ => return None,
    };
    Some(bytes)
}

impl Resolver for MediaFireResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_mediafire_url(input.url)
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let resp = input
            .client
            .get(input.url.clone())
            .header(
                reqwest::header::USER_AGENT,
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .send()
            .await?;

        let body = resp.text().await?;

        // Check for CAPTCHA prompt
        if body.contains("g-recaptcha") || body.contains("cf-turnstile") || body.contains("Authorize Download") {
            return Err(GrabitError::ResourceProtected(
                "MediaFire requires interactive CAPTCHA verification to proceed.".into(),
            ));
        }

        let direct_url = extract_mediafire_direct_url(&body).ok_or_else(|| {
            GrabitError::UnsupportedResource("Could not locate direct download link on MediaFire page.".into())
        })?;

        let filename = extract_mediafire_filename(&body).unwrap_or_else(|| {
            direct_url
                .split('/')
                .last()
                .and_then(|s| s.split('?').next())
                .unwrap_or("mediafire_download.bin")
                .to_string()
        });

        let ext = filename.split('.').last().unwrap_or("bin").to_lowercase();
        let group = match ext.as_str() {
            "mp4" | "mkv" | "avi" | "mov" | "webm" => FormatGroup::Video,
            "mp3" | "flac" | "wav" | "m4a" | "aac" => FormatGroup::Audio,
            "pdf" | "doc" | "docx" | "txt" | "epub" => FormatGroup::Document,
            "zip" | "rar" | "7z" | "tar" | "gz" | "iso" => FormatGroup::Archive,
            "exe" | "msi" | "deb" | "dmg" | "appimage" => FormatGroup::Software,
            "png" | "jpg" | "jpeg" | "gif" | "webp" => FormatGroup::Image,
            _ => FormatGroup::Other,
        };

        let format = ResourceFormat {
            id: "direct".to_string(),
            group,
            label: filename.clone(),
            container: ext,
            size_bytes: None,
            size_is_estimate: false,
            tag: Some("mediafire".to_string()),
            duration_seconds: None,
            source: FormatSource::Direct {
                url: direct_url.clone(),
            },
        };

        Ok(ResourceInfo {
            title: filename.clone(),
            filename,
            mime_type: None,
            final_url: direct_url,
            duration_seconds: None,
            formats: vec![format],
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_mediafire_url() {
        assert!(is_mediafire_url(&Url::parse("https://www.mediafire.com/file/abc1234/test.zip/file").unwrap()));
        assert!(is_mediafire_url(&Url::parse("https://mediafire.com/?abc1234").unwrap()));
    }

    #[test]
    fn test_extract_direct_url_and_filename() {
        let html = r#"
            <html>
                <div class="filename">My_Document_2024.pdf</div>
                <a class="inputpops popsok" id="downloadButton" href="https://download1592.mediafire.com/xyz123/abc1234/My_Document_2024.pdf" aria-label="Download file">
                    Download (15.2 MB)
                </a>
            </html>
        "#;
        assert_eq!(
            extract_mediafire_direct_url(html),
            Some("https://download1592.mediafire.com/xyz123/abc1234/My_Document_2024.pdf".to_string())
        );
        assert_eq!(
            extract_mediafire_filename(html),
            Some("My_Document_2024.pdf".to_string())
        );
    }
}
