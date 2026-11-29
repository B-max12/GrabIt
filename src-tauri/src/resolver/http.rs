use std::collections::HashSet;
use std::time::Duration;

use reqwest::Url;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo, MAX_TEXT_BYTES};
use crate::errors::Result;
use crate::filesystem::sanitize_filename;

pub struct HtmlResolver;

const MAX_CANDIDATES: usize = 16;

const MEDIA_EXTENSIONS: &[&str] = &[
    "mp4", "mkv", "webm", "mov", "avi",
    "mp3", "m4a", "flac", "opus", "wav", "aac", "ogg",
    "png", "jpg", "jpeg", "gif", "webp",
    "pdf", "doc", "docx", "txt", "epub", "csv", "xlsx",
    "zip", "7z", "rar", "tar", "gz", "xz",
    "exe", "msi", "dmg", "pkg", "appimage", "deb", "rpm", "iso",
    "m3u8", "mpd",
];

const EMBED_PLAYER_HOSTS: &[&str] = &[
    "youtube.com/embed",
    "youtube-nocookie.com/embed",
    "player.vimeo.com",
    "dailymotion.com/embed",
    "geo.dailymotion.com",
    "streamable.com",
    "fast.wistia.net",
    "iframe.mediadelivery.net",
    "videodelivery.net",
    "cloudflarestream.com",
    "rumble.com/embed",
    "player.twitch.tv",
    "w.soundcloud.com/player",
    "bandcamp.com/embeddedplayer",
    "drive.google.com/file/d/",
    "ok.ru/videoembed",
    "vk.com/video_ext.php",
    "odysee.com/$/embed",
    "bitchute.com/embed",
    "loom.com/embed",
    "ted.com/talks",
    "jwplayer.com",
    "viddler.com",
    "vidyard.com",
    "brightcove.net",
    "kaltura.com",
    "sproutvideo.com",
    "bunnycdn.com",
    "b-cdn.net",
    "dood",
    "streamtape",
    "mixdrop",
    "filemoon",
    "voe.sx",
];

fn group_for_ext(ext: &str) -> FormatGroup {
    match ext {
        "mp4" | "mkv" | "webm" | "mov" | "avi" | "m3u8" | "mpd" => FormatGroup::Video,
        "mp3" | "m4a" | "flac" | "opus" | "wav" | "aac" | "ogg" => FormatGroup::Audio,
        "png" | "jpg" | "jpeg" | "gif" | "webp" => FormatGroup::Image,
        "pdf" | "doc" | "docx" | "txt" | "epub" | "csv" | "xlsx" => FormatGroup::Document,
        "zip" | "7z" | "rar" | "tar" | "gz" | "xz" => FormatGroup::Archive,
        "exe" | "msi" | "dmg" | "pkg" | "appimage" | "deb" | "rpm" | "iso" => FormatGroup::Software,
        _ => FormatGroup::Other,
    }
}

fn group_priority(ext: &str) -> u8 {
    match ext {
        "m3u8" | "mpd" | "mp4" | "mkv" | "webm" | "mov" | "avi" => 0,
        "mp3" | "m4a" | "flac" | "opus" | "wav" | "aac" | "ogg" => 1,
        "pdf" | "doc" | "docx" | "zip" | "7z" | "tar" | "gz" | "exe" | "msi" | "dmg" | "deb" | "appimage" => 2,
        _ => 3,
    }
}

fn is_ui_asset(url_str: &str, ext: &str) -> bool {
    if ext == "svg" || ext == "ico" {
        return true;
    }
    let lower = url_str.to_lowercase();
    lower.contains("logo")
        || lower.contains("favicon")
        || lower.contains("thumbnail")
        || lower.contains("profile")
        || lower.contains("header")
        || lower.contains("footer")
        || lower.contains("banner")
        || lower.contains("button")
        || lower.contains("background")
        || lower.contains("pattern")
        || lower.contains("avatar")
        || lower.contains("badge")
        || lower.contains("spinner")
        || lower.contains("sprite")
        || lower.contains("/icons/")
        || lower.contains("/icon/")
        || lower.contains("/assets/")
        || lower.contains("/static/img/")
        || lower.contains("/static/images/")
        || lower.contains("tracking")
        || lower.contains("pixel")
}

/// Scans raw HTML/JS text for inline or JSON-escaped stream/media URLs (e.g. `https:\/\/cdn...\/master.m3u8`).
fn scan_inline_media_urls(sample: &str, seen: &mut HashSet<String>, out: &mut Vec<(Url, String)>) {
    let normalized = sample.replace("\\/", "/").replace("&amp;", "&");
    let mut cursor = 0;
    while let Some(pos) = normalized[cursor..].find("http") {
        let start = cursor + pos;
        let rest = &normalized[start..];
        if !(rest.starts_with("https://") || rest.starts_with("http://")) {
            cursor = start + 4;
            continue;
        }
        let end = rest
            .find(|c: char| {
                c.is_whitespace()
                    || matches!(c, '"' | '\'' | '<' | '>' | ')' | ']' | '}' | '\\' | '`')
            })
            .unwrap_or_else(|| rest.len().min(512));
        let candidate_str = &rest[..end.min(512)];
        cursor = start + end.max(4);

        if let Ok(parsed) = Url::parse(candidate_str) {
            let path = parsed.path().to_lowercase();
            for ext in &[
                "m3u8", "mpd", "mp4", "webm", "mkv", "mov", "mp3", "m4a", "flac", "ogg", "wav",
                "pdf", "zip", "7z", "rar",
            ] {
                if path.ends_with(&format!(".{}", ext)) {
                    let u_str = parsed.to_string();
                    if !is_ui_asset(&u_str, ext) && seen.insert(u_str) {
                        out.push((parsed, (*ext).to_string()));
                        if out.len() >= MAX_CANDIDATES * 2 {
                            return;
                        }
                    }
                    break;
                }
            }
        }
    }
}

/// Scans for `<iframe>`, `<embed>`, and `<object>` tags pointing to embedded video/media players.
fn scan_embedded_players(base_url: &Url, sample: &str) -> Vec<Url> {
    let mut embeds = Vec::new();
    let mut seen = HashSet::new();
    let lower = sample.to_lowercase();

    for tag in &["<iframe", "<embed", "<object"] {
        let mut cursor = 0;
        while let Some(pos) = lower[cursor..].find(tag) {
            let tag_start = cursor + pos;
            let tag_end = lower[tag_start..]
                .find('>')
                .map(|i| tag_start + i + 1)
                .unwrap_or_else(|| sample.len().min(tag_start + 512));
            let snippet = &sample[tag_start..tag_end];
            cursor = tag_end;

            for attr in &["src=\"", "src='", "data-src=\"", "data-src='", "data=\"", "data='"] {
                let q = if attr.ends_with('\'') { '\'' } else { '"' };
                if let Some(apos) = snippet.to_lowercase().find(attr) {
                    let val_start = apos + attr.len();
                    if let Some(vend) = snippet[val_start..].find(q) {
                        let raw = snippet[val_start..val_start + vend].replace("&amp;", "&");
                        if let Ok(resolved) = base_url.join(&raw) {
                            let u_lower = resolved.as_str().to_lowercase();
                            let is_known_embed = EMBED_PLAYER_HOSTS.iter().any(|h| u_lower.contains(h));
                            let looks_like_player = u_lower.contains("embed")
                                || u_lower.contains("player")
                                || u_lower.contains("video");
                            if (is_known_embed || looks_like_player)
                                && !u_lower.contains("google.com/recaptcha")
                                && !u_lower.contains("doubleclick.net")
                                && !u_lower.contains("googlesyndication")
                                && !u_lower.contains("facebook.com/plugins/like")
                                && seen.insert(resolved.to_string())
                            {
                                embeds.push(resolved);
                            }
                        }
                    }
                }
            }
        }
    }
    embeds
}

impl Resolver for HtmlResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        if let Some(ref ct) = input.probe.content_type {
            if ct.contains("text/html") || ct.contains("application/xhtml") {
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
        let sample = if text.len() > MAX_TEXT_BYTES {
            &text[..MAX_TEXT_BYTES]
        } else {
            &text
        };

        let mut seen = HashSet::new();
        let mut candidates: Vec<(Url, String)> = Vec::new();

        // 1. Scan HTML attributes (including data-src, data-video, data-file)
        for attr in &[
            "src=\"", "href=\"", "content=\"", "data-src=\"", "data-video=\"", "data-file=\"",
            "src='", "href='", "content='", "data-src='", "data-video='", "data-file='",
        ] {
            let quote_char = if attr.ends_with('\'') { '\'' } else { '"' };
            let mut cursor = 0;
            while let Some(pos) = sample[cursor..].find(attr) {
                let start = cursor + pos + attr.len();
                if let Some(end) = sample[start..].find(quote_char) {
                    let raw_link = sample[start..start + end].replace("&amp;", "&");
                    cursor = start + end;

                    if let Ok(resolved) = input.url.join(&raw_link) {
                        let path = resolved.path().to_lowercase();
                        for ext in MEDIA_EXTENSIONS {
                            if path.ends_with(&format!(".{}", ext)) {
                                let url_str = resolved.to_string();
                                if !is_ui_asset(&url_str, ext) && seen.insert(url_str.clone()) {
                                    candidates.push((resolved, ext.to_string()));
                                    if candidates.len() >= MAX_CANDIDATES * 2 {
                                        break;
                                    }
                                }
                                break;
                            }
                        }
                    }
                } else {
                    break;
                }
                if candidates.len() >= MAX_CANDIDATES * 2 {
                    break;
                }
            }
        }

        // 2. Scan inline scripts / JSON configs for .m3u8, .mpd, .mp4, etc.
        if candidates.len() < MAX_CANDIDATES {
            scan_inline_media_urls(sample, &mut seen, &mut candidates);
        }

        // 3. Scan for embedded players (<iframe>, <embed>, <object>)
        let embedded_players = scan_embedded_players(input.url, sample);

        // If we have an embedded player that Google Drive or yt-dlp can resolve directly and no direct streams,
        // try resolving the first embedded player right away!
        if candidates.iter().all(|(_, ext)| group_priority(ext) >= 3) {
            for embed_url in embedded_players.iter().take(3) {
                if super::cloud::is_cloud_url(embed_url) {
                    if let Ok(p) = super::probe_url(input.client, embed_url, input.timeout_secs).await {
                        let sub = AnalyzeInput {
                            url: embed_url,
                            probe: &p,
                            client: input.client,
                            timeout_secs: input.timeout_secs,
                        };
                        if let Ok(info) = super::cloud::CloudResolver.resolve(&sub).await {
                            return Ok(info);
                        }
                    }
                }
                if super::media::ytdlp_path().is_file()
                    || crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")).is_some()
                {
                    let dummy_probe = super::ProbeInfo {
                        url: embed_url.clone(),
                        status: reqwest::StatusCode::OK,
                        content_type: Some("text/html".to_string()),
                        content_length: None,
                        content_disposition: None,
                        accept_ranges: false,
                        etag: None,
                    };
                    let sub = AnalyzeInput {
                        url: embed_url,
                        probe: &dummy_probe,
                        client: input.client,
                        timeout_secs: input.timeout_secs,
                    };
                    if let Ok(info) = super::media::MediaResolver.resolve(&sub).await {
                        return Ok(info);
                    }
                }
            }
        }

        // Sort candidates: Video (0) -> Audio (1) -> Document/Archive (2) -> Images (3)
        candidates.sort_by_key(|(_, ext)| group_priority(ext));

        let has_real_media = candidates.iter().any(|(_, ext)| group_priority(ext) < 3);
        if !has_real_media && embedded_players.is_empty() {
            return Err(crate::errors::GrabitError::NotFound(
                "No downloadable media, embeds, or streams found on page".to_string(),
            ));
        }

        // Drop standalone images if real media/audio/video exists
        if has_real_media {
            candidates.retain(|(_, ext)| group_priority(ext) < 3);
        }
        candidates.truncate(MAX_CANDIDATES);

        let mut formats = Vec::new();
        for (i, (link, ext)) in candidates.into_iter().enumerate() {
            let fname = link
                .path_segments()
                .and_then(|mut s| s.next_back())
                .unwrap_or("file");

            let source = if ext == "m3u8" {
                FormatSource::Hls { playlist_url: link.to_string() }
            } else if ext == "mpd" {
                FormatSource::Dash { mpd_url: link.to_string(), representation_id: "0".to_string() }
            } else {
                FormatSource::Direct { url: link.to_string() }
            };

            formats.push(ResourceFormat {
                id: format!("page_{}_{}", ext, i),
                group: group_for_ext(&ext),
                label: sanitize_filename(fname),
                container: ext,
                size_bytes: None,
                size_is_estimate: false,
                tag: Some(if i == 0 { "Recommended".to_string() } else { "From page".to_string() }),
                duration_seconds: None,
                source,
            });
        }

        // Also append embedded players as yt-dlp extractor options if any remain
        for (i, embed_url) in embedded_players.into_iter().take(4).enumerate() {
            let host = embed_url.host_str().unwrap_or("embed").to_string();
            formats.push(ResourceFormat {
                id: format!("embed_video_{}", i),
                group: FormatGroup::Video,
                label: format!("Embedded Media ({})", host),
                container: "mp4".to_string(),
                size_bytes: None,
                size_is_estimate: true,
                tag: Some("Embed".to_string()),
                duration_seconds: None,
                source: FormatSource::MediaExtractor {
                    url: embed_url.to_string(),
                    format_spec: "bestvideo+bestaudio/best".to_string(),
                    convert_to_audio: false,
                    audio_format: None,
                    clip_start: None,
                    clip_end: None,
                },
            });
        }

        if formats.is_empty() {
            return Err(crate::errors::GrabitError::NotFound(
                "No downloadable media or files found on page".to_string(),
            ));
        }

        let title = extract_title(sample).unwrap_or_else(|| "Discovered Media".to_string());
        let default_ext = formats.first().map(|f| f.container.as_str()).unwrap_or("mp4");
        let filename = format!("{}.{}", sanitize_filename(&title), default_ext);

        Ok(ResourceInfo {
            title,
            filename,
            mime_type: formats.first().and_then(|f| match f.container.as_str() {
                "mp4" | "m3u8" | "mpd" => Some("video/mp4".to_string()),
                "mp3" => Some("audio/mpeg".to_string()),
                "pdf" => Some("application/pdf".to_string()),
                "png" => Some("image/png".to_string()),
                "jpg" | "jpeg" => Some("image/jpeg".to_string()),
                "webp" => Some("image/webp".to_string()),
                _ => Some("application/octet-stream".to_string()),
            }),
            final_url: input.url.to_string(),
            duration_seconds: None,
            formats,
        })
    }
}

fn extract_title(html: &str) -> Option<String> {
    if let Some(start) = html.find("<title>") {
        if let Some(end) = html[start + 7..].find("</title>") {
            let t = &html[start + 7..start + 7 + end];
            let clean = t.trim();
            if !clean.is_empty() {
                return Some(clean.to_string());
            }
        }
    }
    None
}
