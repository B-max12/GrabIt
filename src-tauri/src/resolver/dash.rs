use std::time::Duration;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo, MAX_TEXT_BYTES};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;

pub struct DashResolver;

impl Resolver for DashResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        let path = input.url.path().to_lowercase();
        if path.ends_with(".mpd") {
            return true;
        }
        if let Some(ref ct) = input.probe.content_type {
            if ct.contains("dash+xml") {
                return true;
            }
        }
        false
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let res = input
            .client
            .get(input.url.clone())
            .timeout(Duration::from_secs(input.timeout_secs))
            .send()
            .await?;

        let text = res.text().await?;
        if text.len() > MAX_TEXT_BYTES {
            return Err(GrabitError::UnsupportedResource(
                "Manifest is too large.".into(),
            ));
        }

        // DRM Check (doc §1: never bypass DRM)
        if text.contains("<ContentProtection") || text.contains("<contentprotection") {
            return Err(GrabitError::ResourceProtected(
                "Protected content cannot be downloaded by Grabit.".into(),
            ));
        }

        // Dynamic / Live stream check
        if text.contains("type=\"dynamic\"") || text.contains("type='dynamic'") {
            return Err(GrabitError::UnsupportedResource(
                "Live streams do not have a fixed end and cannot be downloaded.".into(),
            ));
        }

        parse_dash_mpd(input.url, &text)
    }
}

fn parse_dash_mpd(base_url: &reqwest::Url, content: &str) -> Result<ResourceInfo> {
    let mut formats = Vec::new();

    // Parse mediaPresentationDuration="PT596.0S" or similar
    let duration_sec = parse_iso_duration(content);

    let stem = base_url
        .path_segments()
        .and_then(|mut s| s.next_back())
        .map(|s| s.trim_end_matches(".mpd"))
        .unwrap_or("dash_stream");
    let filename = format!("{}.mp4", sanitize_filename(stem));

    // Basic XML scan for Representation tags
    let mut cursor = 0;
    while let Some(pos) = content[cursor..].find("<Representation") {
        let start = cursor + pos;
        if let Some(end) = content[start..].find('>') {
            let tag_content = &content[start..start + end];
            cursor = start + end;

            let id = extract_attr(tag_content, "id").unwrap_or_else(|| format!("rep_{}", formats.len()));
            let bandwidth = extract_attr(tag_content, "bandwidth")
                .and_then(|b| b.parse::<u64>().ok())
                .unwrap_or(0);
            let height = extract_attr(tag_content, "height")
                .and_then(|h| h.parse::<u32>().ok());
            let mime = extract_attr(tag_content, "mimeType");

            let is_audio = mime.as_deref().map(|m| m.starts_with("audio")).unwrap_or(false)
                || tag_content.contains("audio");

            let group = if is_audio {
                FormatGroup::Audio
            } else {
                FormatGroup::Video
            };

            let label = if let Some(h) = height {
                format!("{}p", h)
            } else if is_audio {
                format!("{:.0} kbps", (bandwidth as f64) / 1000.0)
            } else {
                format!("Video ({:.1} Mbps)", (bandwidth as f64) / 1_000_000.0)
            };

            let tag = if is_audio {
                Some("Audio only".to_string())
            } else {
                Some("Video only".to_string())
            };

            let size_bytes = if let (Some(dur), true) = (duration_sec, bandwidth > 0) {
                Some(((bandwidth as f64 * dur) / 8.0) as u64)
            } else {
                None
            };

            formats.push(ResourceFormat {
                id: format!("dash_{}", id),
                group,
                label,
                container: if is_audio { "m4a".to_string() } else { "mp4".to_string() },
                size_bytes,
                size_is_estimate: true,
                tag,
                duration_seconds: duration_sec,
                source: FormatSource::Dash {
                    mpd_url: base_url.to_string(),
                    representation_id: id,
                },
            });
        } else {
            break;
        }
    }

    if formats.is_empty() {
        formats.push(ResourceFormat {
            id: "dash_main".to_string(),
            group: FormatGroup::Video,
            label: "DASH Stream".to_string(),
            container: "mp4".to_string(),
            size_bytes: None,
            size_is_estimate: true,
            tag: Some("Video only".to_string()),
            duration_seconds: duration_sec,
            source: FormatSource::Dash {
                mpd_url: base_url.to_string(),
                representation_id: "0".to_string(),
            },
        });
    }

    Ok(ResourceInfo {
        title: filename.clone(),
        filename,
        mime_type: Some("application/dash+xml".to_string()),
        final_url: base_url.to_string(),
        duration_seconds: duration_sec,
        formats,
    })
}

fn extract_attr(tag: &str, attr: &str) -> Option<String> {
    let pattern = format!("{}=\"", attr);
    if let Some(pos) = tag.find(&pattern) {
        let val_start = pos + pattern.len();
        if let Some(end) = tag[val_start..].find('"') {
            return Some(tag[val_start..val_start + end].to_string());
        }
    }
    None
}

fn parse_iso_duration(content: &str) -> Option<f64> {
    if let Some(val) = extract_attr(content, "mediaPresentationDuration") {
        // e.g. PT596.000S or PT1H2M30S
        let s = val.trim_start_matches("PT");
        if s.ends_with('S') {
            let num = s.trim_end_matches('S');
            if let Ok(sec) = num.parse::<f64>() {
                return Some(sec);
            }
        }
    }
    None
}
