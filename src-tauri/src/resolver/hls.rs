use std::time::Duration;
use reqwest::Url;

use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo, MAX_TEXT_BYTES};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;

pub struct HlsResolver;

impl Resolver for HlsResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        let path = input.url.path().to_lowercase();
        if path.ends_with(".m3u8") {
            return true;
        }
        if let Some(ref ct) = input.probe.content_type {
            if ct.contains("mpegurl") {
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

        // True DRM Check (SAMPLE-AES / Widevine / FairPlay). Standard AES-128 is supported natively.
        let upper = text.to_uppercase();
        if upper.contains("#EXT-X-KEY:")
            && (upper.contains("SAMPLE-AES")
                || upper.contains("URN:UUID:")
                || upper.contains("COM.APPLE.STREAMINGKEYDELIVERY"))
        {
            return Err(GrabitError::ResourceProtected(
                "DRM-protected content (Widevine/FairPlay) cannot be downloaded by Grabit.".into(),
            ));
        }

        let is_master = text.contains("#EXT-X-STREAM-INF:");

        if is_master {
            parse_master_playlist(input.url, &text)
        } else {
            // Media playlist
            if !text.contains("#EXT-X-ENDLIST") {
                return Err(GrabitError::UnsupportedResource(
                    "Live streams do not have a fixed end and cannot be downloaded.".into(),
                ));
            }
            parse_media_playlist(input.url, &text)
        }
    }
}

fn parse_master_playlist(base_url: &Url, content: &str) -> Result<ResourceInfo> {
    let mut formats = Vec::new();
    let lines: Vec<&str> = content.lines().collect();
    let mut i = 0;

    let stem = base_url
        .path_segments()
        .and_then(|mut s| s.next_back())
        .map(|s| s.trim_end_matches(".m3u8"))
        .unwrap_or("stream");
    let filename = format!("{}.mp4", sanitize_filename(stem));

    while i < lines.len() {
        let line = lines[i].trim();
        if line.starts_with("#EXT-X-STREAM-INF:") {
            let info = line.strip_prefix("#EXT-X-STREAM-INF:").unwrap_or("");
            let mut bandwidth = 0u64;
            let mut res_label = "Auto".to_string();

            for param in info.split(',') {
                let kv: Vec<&str> = param.split('=').collect();
                if kv.len() == 2 {
                    let k = kv[0].trim().to_uppercase();
                    let v = kv[1].trim().trim_matches('"');
                    if k == "BANDWIDTH" {
                        bandwidth = v.parse::<u64>().unwrap_or(0);
                    } else if k == "RESOLUTION" {
                        if let Some((_w, h)) = v.split_once('x') {
                            res_label = format!("{}p", h);
                        }
                    }
                }
            }

            if i + 1 < lines.len() {
                let uri_line = lines[i + 1].trim();
                if !uri_line.starts_with('#') && !uri_line.is_empty() {
                    let variant_url = base_url.join(uri_line).map_err(|e| {
                        GrabitError::InvalidUrl(format!("Invalid variant URL: {}", e))
                    })?;

                    let format_id = format!("hls_{}_{}", res_label.to_lowercase(), formats.len());
                    formats.push(ResourceFormat {
                        id: format_id,
                        group: FormatGroup::Video,
                        label: res_label,
                        container: "mp4".to_string(),
                        size_bytes: None,
                        size_is_estimate: true,
                        tag: if bandwidth > 0 {
                            Some(format!("{:.1} Mbps", bandwidth as f64 / 1_000_000.0))
                        } else {
                            None
                        },
                        duration_seconds: None,
                        source: FormatSource::Hls {
                            playlist_url: variant_url.to_string(),
                        },
                    });
                }
            }
        }
        i += 1;
    }

    if formats.is_empty() {
        return parse_media_playlist(base_url, content);
    }

    // Set recommended on 720p or first format
    let rec_idx = formats
        .iter()
        .position(|f| f.label == "720p")
        .unwrap_or(0);
    formats[rec_idx].tag = Some("Recommended".to_string());

    Ok(ResourceInfo {
        title: filename.clone(),
        filename,
        mime_type: Some("application/vnd.apple.mpegurl".to_string()),
        final_url: base_url.to_string(),
        duration_seconds: None,
        formats,
    })
}

fn parse_media_playlist(base_url: &Url, content: &str) -> Result<ResourceInfo> {
    let mut duration_total = 0.0f64;
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("#EXTINF:") {
            if let Some(dur_str) = trimmed.strip_prefix("#EXTINF:") {
                let clean = dur_str.split(',').next().unwrap_or("0");
                if let Ok(d) = clean.parse::<f64>() {
                    duration_total += d;
                }
            }
        }
    }

    let stem = base_url
        .path_segments()
        .and_then(|mut s| s.next_back())
        .map(|s| s.trim_end_matches(".m3u8"))
        .unwrap_or("stream");
    let filename = format!("{}.mp4", sanitize_filename(stem));

    let format = ResourceFormat {
        id: "hls_media".to_string(),
        group: FormatGroup::Video,
        label: "HLS Stream".to_string(),
        container: "mp4".to_string(),
        size_bytes: None,
        size_is_estimate: true,
        tag: Some("Stream".to_string()),
        duration_seconds: if duration_total > 0.0 {
            Some(duration_total)
        } else {
            None
        },
        source: FormatSource::Hls {
            playlist_url: base_url.to_string(),
        },
    };

    Ok(ResourceInfo {
        title: filename.clone(),
        filename,
        mime_type: Some("application/vnd.apple.mpegurl".to_string()),
        final_url: base_url.to_string(),
        duration_seconds: if duration_total > 0.0 {
            Some(duration_total)
        } else {
            None
        },
        formats: vec![format],
    })
}
