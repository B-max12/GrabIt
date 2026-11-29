use reqwest::Url;
use serde_json::Value;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct PinterestResolver;

pub fn is_pinterest_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("pinterest.com") || host == "pin.it"
}

pub fn upgrade_to_original_image(img_url: &str) -> String {
    // Pinterest serves thumbnails as 236x, 474x, 564x, 736x. Upgrading to originals/ gives maximum quality.
    for size in &["/236x/", "/474x/", "/564x/", "/736x/"] {
        if img_url.contains(size) {
            return img_url.replace(size, "/originals/");
        }
    }
    img_url.to_string()
}

pub fn extract_og_tag(html: &str, property: &str) -> Option<String> {
    let target = format!("property=\"{}\"", property);
    let pos = html.find(&target)?;
    let snippet = &html[pos..pos + 500.min(html.len() - pos)];
    let cpos = snippet.find("content=\"")?;
    let after = &snippet[cpos + 9..];
    let end = after.find('"')?;
    let val = &after[..end].trim();
    if !val.is_empty() {
        Some(val.to_string())
    } else {
        None
    }
}

pub fn extract_pinterest_media(html: &str) -> (Option<String>, Option<String>, Option<String>) {
    // Returns (Title, HighResImageUrl, VideoUrl)
    let title = extract_og_tag(html, "og:title")
        .map(|t| t.trim_end_matches(" | Pinterest").trim().to_string());
    let mut image_url = extract_og_tag(html, "og:image").map(|u| upgrade_to_original_image(&u));
    let mut video_url = extract_og_tag(html, "og:video");

    // Check __PWS_DATA__ JSON script if present for highest-grade streams
    if let Some(pos) = html.find("id=\"__PWS_DATA__\"") {
        let snippet = &html[pos..];
        if let Some(start) = snippet.find('>') {
            let json_text = &snippet[start + 1..];
            if let Some(end) = json_text.find("</script>") {
                if let Ok(data) = serde_json::from_str::<Value>(&json_text[..end]) {
                    // Search recursively or through props
                    if let Some(v_url) = find_key_str(&data, "url", ".mp4") {
                        video_url = Some(v_url);
                    }
                    if let Some(i_url) = find_key_str(&data, "url", "originals") {
                        image_url = Some(i_url);
                    }
                }
            }
        }
    }

    (title, image_url, video_url)
}

fn find_key_str(val: &Value, key: &str, contains: &str) -> Option<String> {
    match val {
        Value::Object(map) => {
            for (k, v) in map {
                if k == key {
                    if let Some(s) = v.as_str() {
                        if s.contains(contains) {
                            return Some(s.to_string());
                        }
                    }
                }
                if let Some(found) = find_key_str(v, key, contains) {
                    return Some(found);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr {
                if let Some(found) = find_key_str(item, key, contains) {
                    return Some(found);
                }
            }
        }
        _ => {}
    }
    None
}

impl Resolver for PinterestResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_pinterest_url(input.url)
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let final_url = input.url.clone();

        // Handle pin.it shortlinks by following redirect
        let resp = input
            .client
            .get(final_url.clone())
            .header(
                reqwest::header::USER_AGENT,
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .send()
            .await?;

        let body = resp.text().await?;

        let (title_opt, image_opt, video_opt) = extract_pinterest_media(&body);

        let title = title_opt.unwrap_or_else(|| "Pinterest Pin".to_string());
        let safe_title = title
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|', '_'], " ")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");

        let mut formats = Vec::new();

        if let Some(v_url) = video_opt {
            formats.push(ResourceFormat {
                id: "video-mp4".to_string(),
                group: FormatGroup::Video,
                label: "Original Video (MP4)".to_string(),
                container: "mp4".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("video".to_string()),
                duration_seconds: None,
                source: FormatSource::Direct { url: v_url.clone() },
            });
        }

        if let Some(i_url) = image_opt {
            let ext = i_url.split('.').last().unwrap_or("jpg").split('?').next().unwrap_or("jpg");
            formats.push(ResourceFormat {
                id: "image-original".to_string(),
                group: FormatGroup::Image,
                label: "Original Master Image".to_string(),
                container: ext.to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("image".to_string()),
                duration_seconds: None,
                source: FormatSource::Direct { url: i_url.clone() },
            });
        }

        if formats.is_empty() {
            return Err(GrabitError::UnsupportedResource(
                "Could not extract downloadable image or video from Pinterest Pin".into(),
            ));
        }

        let primary_format = &formats[0];
        let primary_url = primary_format.source.primary_url().to_string();
        let filename = format!("{}.{}", safe_title, primary_format.container);

        Ok(ResourceInfo {
            title,
            filename,
            mime_type: None,
            final_url: primary_url,
            duration_seconds: None,
            formats,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_pinterest_url() {
        assert!(is_pinterest_url(&Url::parse("https://www.pinterest.com/pin/123456789/").unwrap()));
        assert!(is_pinterest_url(&Url::parse("https://pin.it/abc1234").unwrap()));
    }

    #[test]
    fn test_upgrade_to_original_image() {
        let thumb = "https://i.pinimg.com/736x/aa/bb/cc/aabbcc123.jpg";
        assert_eq!(
            upgrade_to_original_image(thumb),
            "https://i.pinimg.com/originals/aa/bb/cc/aabbcc123.jpg"
        );
    }
}
