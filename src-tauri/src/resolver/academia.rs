use reqwest::Url;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct AcademiaResolver;

pub fn is_academia_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("academia.edu")
}

pub fn extract_paper_title(html: &str) -> Option<String> {
    // 1. Check <meta name="citation_title" content="...">
    if let Some(pos) = html.find("name=\"citation_title\"") {
        let snippet = &html[pos..pos + 500.min(html.len() - pos)];
        if let Some(cpos) = snippet.find("content=\"") {
            let after = &snippet[cpos + 9..];
            if let Some(end) = after.find('"') {
                let t = after[..end].trim();
                if !t.is_empty() {
                    return Some(html_escape::decode_html_entities(t).to_string());
                }
            }
        }
    }

    // 2. Check <meta property="og:title" content="...">
    if let Some(pos) = html.find("property=\"og:title\"") {
        let snippet = &html[pos..pos + 500.min(html.len() - pos)];
        if let Some(cpos) = snippet.find("content=\"") {
            let after = &snippet[cpos + 9..];
            if let Some(end) = after.find('"') {
                let t = after[..end].trim();
                if !t.is_empty() {
                    let cleaned = t.trim_end_matches(" - Academia.edu").trim();
                    return Some(html_escape::decode_html_entities(cleaned).to_string());
                }
            }
        }
    }

    // 3. Fallback to <title>
    if let Some(start) = html.find("<title>") {
        let after = &html[start + 7..];
        if let Some(end) = after.find("</title>") {
            let t = after[..end].trim();
            let cleaned = t.trim_end_matches(" - Academia.edu").trim();
            if !cleaned.is_empty() {
                return Some(html_escape::decode_html_entities(cleaned).to_string());
            }
        }
    }

    None
}

pub fn extract_pdf_url(html: &str) -> Option<String> {
    // 1. Check <meta name="citation_pdf_url" content="...">
    if let Some(pos) = html.find("name=\"citation_pdf_url\"") {
        let snippet = &html[pos..pos + 500.min(html.len() - pos)];
        if let Some(cpos) = snippet.find("content=\"") {
            let after = &snippet[cpos + 9..];
            if let Some(end) = after.find('"') {
                let u = after[..end].trim();
                if u.starts_with("http") {
                    return Some(html_escape::decode_html_entities(u).to_string());
                }
            }
        }
    }

    // 2. Check data-download_url="..." or direct cloudfront/attachment links
    for pattern in &["data-download_url=\"", "href=\"https://d1wqtxts1xzle7.cloudfront.net/", "href=\"https://www.academia.edu/attachments/"] {
        if let Some(pos) = html.find(pattern) {
            let offset = if pattern.starts_with("data") { pattern.len() } else { 6 };
            let after = &html[pos + offset..];
            if let Some(end) = after.find('"') {
                let u = after[..end].trim();
                if u.starts_with("http") {
                    return Some(html_escape::decode_html_entities(u).to_string());
                }
            }
        }
    }

    None
}

impl Resolver for AcademiaResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_academia_url(input.url)
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let res = input
            .client
            .get(input.url.clone())
            .header(
                reqwest::header::USER_AGENT,
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .send()
            .await?;

        let body = res.text().await?;

        let title = extract_paper_title(&body).unwrap_or_else(|| "Academia Paper".to_string());
        let pdf_url = match extract_pdf_url(&body) {
            Some(u) => u,
            None => {
                if body.contains("Sign in to download") || body.contains("Upgrade to Premium") {
                    return Err(GrabitError::ResourceProtected(
                        "This Academia.edu document requires login or premium membership to download directly."
                            .into(),
                    ));
                }
                return Err(GrabitError::UnsupportedResource(
                    "Could not extract direct PDF stream from Academia.edu page.".into(),
                ));
            }
        };

        let safe_title = title
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|', '_'], " ")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        let filename = if safe_title.to_lowercase().ends_with(".pdf") {
            safe_title
        } else {
            format!("{}.pdf", safe_title)
        };

        let format = ResourceFormat {
            id: "pdf".to_string(),
            group: FormatGroup::Document,
            label: "Original Paper (PDF)".to_string(),
            container: "pdf".to_string(),
            size_bytes: None,
            size_is_estimate: false,
            tag: Some("document".to_string()),
            duration_seconds: None,
            source: FormatSource::Direct {
                url: pdf_url.clone(),
            },
        };

        Ok(ResourceInfo {
            title,
            filename,
            mime_type: Some("application/pdf".to_string()),
            final_url: pdf_url,
            duration_seconds: None,
            formats: vec![format],
        })
    }
}

// Minimal html escape decoder helper
mod html_escape {
    pub fn decode_html_entities(s: &str) -> String {
        s.replace("&amp;", "&")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_academia_url() {
        assert!(is_academia_url(&Url::parse("https://www.academia.edu/12345/Research_Paper").unwrap()));
        assert!(is_academia_url(&Url::parse("https://independent.academia.edu/Author").unwrap()));
        assert!(!is_academia_url(&Url::parse("https://example.com/paper").unwrap()));
    }

    #[test]
    fn test_extract_metadata() {
        let html = r#"
            <html>
                <head>
                    <meta name="citation_title" content="Quantum Mechanics in Complex Systems &amp; Theory">
                    <meta name="citation_pdf_url" content="https://d1wqtxts1xzle7.cloudfront.net/sample.pdf?token=123">
                </head>
                <body></body>
            </html>
        "#;
        assert_eq!(
            extract_paper_title(html),
            Some("Quantum Mechanics in Complex Systems & Theory".to_string())
        );
        assert_eq!(
            extract_pdf_url(html),
            Some("https://d1wqtxts1xzle7.cloudfront.net/sample.pdf?token=123".to_string())
        );
    }
}
