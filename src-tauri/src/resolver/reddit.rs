use reqwest::Url;
use serde_json::Value;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct RedditResolver;

pub fn is_reddit_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("reddit.com") || host == "redd.it" || host == "v.redd.it"
}

pub fn normalize_reddit_json_url(url: &Url) -> Option<Url> {
    let host = url.host_str().unwrap_or("").to_lowercase();

    // 1. v.redd.it/{id}
    if host == "v.redd.it" {
        return None; // hand off to direct or HLS probe
    }

    // 2. redd.it/{id} -> reddit.com/comments/{id}.json
    if host == "redd.it" {
        let id = url.path().trim_matches('/');
        if !id.is_empty() {
            return Url::parse(&format!("https://www.reddit.com/comments/{}.json?raw_json=1", id)).ok();
        }
    }

    // 3. reddit.com/r/.../comments/{id}/...
    if host.contains("reddit.com") {
        let mut clean = url.clone();
        let path = clean.path().trim_end_matches('/');
        clean.set_path(&format!("{}.json", path));
        clean.set_query(Some("raw_json=1"));
        return Some(clean);
    }

    None
}

impl Resolver for RedditResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_reddit_url(input.url) && normalize_reddit_json_url(input.url).is_some()
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let json_url = normalize_reddit_json_url(input.url).ok_or_else(|| {
            GrabitError::UnsupportedResource("Could not construct Reddit API JSON URL".into())
        })?;

        let res = input
            .client
            .get(json_url)
            .header(
                reqwest::header::USER_AGENT,
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            )
            .send()
            .await?;

        if !res.status().is_success() {
            return Err(GrabitError::UnsupportedResource(format!(
                "Reddit API returned HTTP status {}",
                res.status()
            )));
        }

        let body_str = res.text().await?;
        let root: Value = serde_json::from_str(&body_str)?;

        // Root is array: [ { "data": { "children": [ { "data": post } ] } } ]
        let post = root
            .as_array()
            .and_then(|a| a.first())
            .and_then(|p| p.get("data"))
            .and_then(|d| d.get("children"))
            .and_then(|c| c.as_array())
            .and_then(|a| a.first())
            .and_then(|c| c.get("data"))
            .ok_or_else(|| {
                GrabitError::UnsupportedResource("Could not find post data in Reddit response".into())
            })?;

        let title = post
            .get("title")
            .and_then(|t| t.as_str())
            .unwrap_or("Reddit Post")
            .to_string();

        let safe_title = title
            .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|', '_'], " ")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");

        let mut formats = Vec::new();

        // 1. Check video media (reddit_video or crosspost)
        let video_obj = post
            .get("secure_media")
            .and_then(|m| m.get("reddit_video"))
            .or_else(|| {
                post.get("crosspost_parent_list")
                    .and_then(|cp| cp.as_array())
                    .and_then(|a| a.first())
                    .and_then(|p| p.get("secure_media"))
                    .and_then(|m| m.get("reddit_video"))
            });

        if let Some(vid) = video_obj {
            let duration = vid.get("duration").and_then(|d| d.as_f64());
            let height = vid.get("height").and_then(|h| h.as_u64()).unwrap_or(720);

            // HLS playlist
            if let Some(hls_url) = vid.get("hls_url").and_then(|h| h.as_str()) {
                formats.push(ResourceFormat {
                    id: format!("hls-{}p", height),
                    group: FormatGroup::Video,
                    label: format!("HD Stream ({}p HLS)", height),
                    container: "mp4".to_string(),
                    size_bytes: None,
                    size_is_estimate: false,
                    tag: Some("hls".to_string()),
                    duration_seconds: duration,
                    source: FormatSource::Hls {
                        playlist_url: hls_url.to_string(),
                    },
                });
            }

            // Fallback direct video stream
            if let Some(fallback) = vid.get("fallback_url").and_then(|f| f.as_str()) {
                formats.push(ResourceFormat {
                    id: format!("dash-{}p", height),
                    group: FormatGroup::Video,
                    label: format!("Direct Video Track ({}p)", height),
                    container: "mp4".to_string(),
                    size_bytes: None,
                    size_is_estimate: false,
                    tag: Some("video-only".to_string()),
                    duration_seconds: duration,
                    source: FormatSource::Direct {
                        url: fallback.to_string(),
                    },
                });
            }
        }

        // 2. Check high-res image / gallery
        if formats.is_empty() {
            if let Some(url_overridden) = post.get("url_overridden_by_dest").and_then(|u| u.as_str()) {
                let lower = url_overridden.to_lowercase();
                if lower.ends_with(".jpg")
                    || lower.ends_with(".jpeg")
                    || lower.ends_with(".png")
                    || lower.ends_with(".gif")
                    || lower.ends_with(".webp")
                {
                    let ext = lower.split('.').last().unwrap_or("jpg").to_string();
                    formats.push(ResourceFormat {
                        id: "image-direct".to_string(),
                        group: FormatGroup::Image,
                        label: "Original Image".to_string(),
                        container: ext,
                        size_bytes: None,
                        size_is_estimate: false,
                        tag: Some("image".to_string()),
                        duration_seconds: None,
                        source: FormatSource::Direct {
                            url: url_overridden.to_string(),
                        },
                    });
                }
            }
        }

        if formats.is_empty() {
            return Err(GrabitError::UnsupportedResource(
                "No downloadable media (video or image) detected in Reddit submission".into(),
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
            duration_seconds: primary_format.duration_seconds,
            formats,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_reddit_url() {
        assert!(is_reddit_url(&Url::parse("https://www.reddit.com/r/gaming/comments/123/cool_clip/").unwrap()));
        assert!(is_reddit_url(&Url::parse("https://redd.it/123456").unwrap()));
    }

    #[test]
    fn test_normalize_reddit_json_url() {
        let u1 = Url::parse("https://www.reddit.com/r/videos/comments/abc123/great_video").unwrap();
        let json_url = normalize_reddit_json_url(&u1).unwrap();
        assert_eq!(
            json_url.as_str(),
            "https://www.reddit.com/r/videos/comments/abc123/great_video.json?raw_json=1"
        );

        let u2 = Url::parse("https://redd.it/abc123").unwrap();
        let json_url2 = normalize_reddit_json_url(&u2).unwrap();
        assert_eq!(
            json_url2.as_str(),
            "https://www.reddit.com/comments/abc123.json?raw_json=1"
        );
    }
}
