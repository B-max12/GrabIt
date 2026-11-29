use reqwest::Url;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::Result;

pub struct ScribdResolver;

pub fn is_scribd_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("scribd.com")
}

pub fn extract_doc_id(url: &Url) -> Option<String> {
    let path = url.path();
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();

    // Look for segment directly after document / doc / presentation / read / embeds
    for (i, &seg) in segments.iter().enumerate() {
        if matches!(seg, "document" | "doc" | "presentation" | "read" | "embeds") {
            if let Some(&next) = segments.get(i + 1) {
                if let Some(digits) = next.split(|c: char| !c.is_ascii_digit()).next() {
                    if digits.len() >= 4 {
                        return Some(digits.to_string());
                    }
                }
            }
        }
    }

    // Fallback: search any segment containing 5+ consecutive digits
    for seg in segments {
        let digits: String = seg.chars().take_while(|c| c.is_ascii_digit()).collect();
        if digits.len() >= 5 {
            return Some(digits);
        }
    }

    None
}

pub fn extract_slug_title(url: &Url) -> String {
    let path = url.path();
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    if segments.len() >= 3 {
        let slug = segments[2];
        let title = slug.replace(['-', '_'], " ");
        let cleaned = title.trim();
        if !cleaned.is_empty() {
            return cleaned.to_string();
        }
    }
    "Scribd Document".to_string()
}

impl Resolver for ScribdResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_scribd_url(input.url)
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let doc_id = extract_doc_id(input.url).unwrap_or_else(|| "document".to_string());
        let mut title = extract_slug_title(input.url);

        // Fetch page HTML to extract accurate document title if possible
        if let Ok(res) = input
            .client
            .get(input.url.clone())
            .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            .timeout(std::time::Duration::from_secs(input.timeout_secs))
            .send()
            .await
        {
            if let Ok(text) = res.text().await {
                // Check <meta property="og:title" content="...">
                if let Some(pos) = text.find("property=\"og:title\" content=\"") {
                    let rest = &text[pos + 29..];
                    if let Some(end) = rest.find('\"') {
                        let og_title = &rest[..end];
                        if !og_title.trim().is_empty() {
                            title = og_title.trim().to_string();
                        }
                    }
                } else if let Some(pos) = text.find("<title>") {
                    let rest = &text[pos + 7..];
                    if let Some(end) = rest.find("</title>") {
                        let page_title = &rest[..end];
                        let clean = page_title
                            .trim()
                            .replace(" | Scribd", "")
                            .replace(" - Scribd", "");
                        if !clean.trim().is_empty() {
                            title = clean.trim().to_string();
                        }
                    }
                }
            }
        }

        let clean_base = crate::filesystem::sanitize_filename(&title);

        let formats = vec![
            ResourceFormat {
                id: "scribd-pdf".to_string(),
                group: FormatGroup::Document,
                label: "PDF Document (.pdf)".to_string(),
                container: "PDF".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Recommended".to_string()),
                duration_seconds: None,
                source: FormatSource::Scribd {
                    url: input.url.to_string(),
                    doc_id: doc_id.clone(),
                    format: "pdf".to_string(),
                },
            },
            ResourceFormat {
                id: "scribd-docx".to_string(),
                group: FormatGroup::Document,
                label: "Word Document (.docx)".to_string(),
                container: "DOCX".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Editable".to_string()),
                duration_seconds: None,
                source: FormatSource::Scribd {
                    url: input.url.to_string(),
                    doc_id: doc_id.clone(),
                    format: "docx".to_string(),
                },
            },
            ResourceFormat {
                id: "scribd-txt".to_string(),
                group: FormatGroup::Document,
                label: "Plain Text (.txt)".to_string(),
                container: "TXT".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Text Only".to_string()),
                duration_seconds: None,
                source: FormatSource::Scribd {
                    url: input.url.to_string(),
                    doc_id: doc_id.clone(),
                    format: "txt".to_string(),
                },
            },
        ];

        Ok(ResourceInfo {
            title: title.clone(),
            filename: format!("{}.pdf", clean_base),
            mime_type: Some("application/pdf".to_string()),
            final_url: input.url.to_string(),
            duration_seconds: None,
            formats,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_scribd_url() {
        let u1 = Url::parse("https://www.scribd.com/document/552084705/Sample-Notes").unwrap();
        let u2 = Url::parse("https://id.scribd.com/doc/123456/Document").unwrap();
        let u3 = Url::parse("https://example.com/document/123456").unwrap();

        assert!(is_scribd_url(&u1));
        assert!(is_scribd_url(&u2));
        assert!(!is_scribd_url(&u3));
    }

    #[test]
    fn test_extract_doc_id() {
        let u1 = Url::parse("https://www.scribd.com/document/552084705/Sample-Notes").unwrap();
        let u2 = Url::parse("https://www.scribd.com/doc/987654321/Research-Paper").unwrap();
        let u3 = Url::parse("https://www.scribd.com/presentation/44556677/Slides").unwrap();

        assert_eq!(extract_doc_id(&u1), Some("552084705".to_string()));
        assert_eq!(extract_doc_id(&u2), Some("987654321".to_string()));
        assert_eq!(extract_doc_id(&u3), Some("44556677".to_string()));
    }

    #[test]
    fn test_extract_slug_title() {
        let u = Url::parse("https://www.scribd.com/document/552084705/Quantum-Computing-Basics").unwrap();
        assert_eq!(extract_slug_title(&u), "Quantum Computing Basics");
    }
}
