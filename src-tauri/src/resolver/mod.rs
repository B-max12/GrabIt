pub mod academia;
pub mod archive;
pub mod cdp;
pub mod cloud;
pub mod dash;
pub mod direct;
pub mod github;
pub mod hls;
pub mod http;
pub mod media;
pub mod mediafire;
pub mod mega;
pub mod pinterest;
pub mod playlist;
pub mod reddit;
pub mod scribd;

use std::time::Duration;
use reqwest::header::{ACCEPT_RANGES, CONTENT_DISPOSITION, CONTENT_LENGTH, CONTENT_TYPE, ETAG, RANGE};
use reqwest::{Client, StatusCode, Url};
use serde::{Deserialize, Serialize};

use crate::errors::Result;

pub(crate) const MAX_TEXT_BYTES: usize = 2 * 1024 * 1024;

crate::str_enum! {
    FormatGroup {
        Video => "videos",
        Audio => "audio",
        Document => "document",
        Image => "image",
        Archive => "archive",
        Software => "software",
        Other => "other"
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum FormatSource {
    Direct { url: String },
    Hls { playlist_url: String },
    Dash { mpd_url: String, representation_id: String },
    MediaExtractor {
        url: String,
        format_spec: String,
        convert_to_audio: bool,
        audio_format: Option<String>,
        #[serde(default)]
        clip_start: Option<String>,
        #[serde(default)]
        clip_end: Option<String>,
    },
    Scribd {
        url: String,
        doc_id: String,
        format: String,
    },
}

impl FormatSource {
    pub fn primary_url(&self) -> &str {
        match self {
            Self::Direct { url } => url,
            Self::Hls { playlist_url } => playlist_url,
            Self::Dash { mpd_url, .. } => mpd_url,
            Self::MediaExtractor { url, .. } => url,
            Self::Scribd { url, .. } => url,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceFormat {
    pub id: String,
    pub group: FormatGroup,
    pub label: String,
    pub container: String,
    pub size_bytes: Option<u64>,
    pub size_is_estimate: bool,
    pub tag: Option<String>,
    pub duration_seconds: Option<f64>,
    pub source: FormatSource,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceInfo {
    pub title: String,
    pub filename: String,
    pub mime_type: Option<String>,
    pub final_url: String,
    pub duration_seconds: Option<f64>,
    pub formats: Vec<ResourceFormat>,
}

#[derive(Debug, Clone)]
pub struct ProbeInfo {
    pub url: Url,
    pub status: StatusCode,
    pub content_type: Option<String>,
    pub content_length: Option<u64>,
    pub content_disposition: Option<String>,
    pub accept_ranges: bool,
    pub etag: Option<String>,
}

pub struct AnalyzeInput<'a> {
    pub url: &'a Url,
    pub probe: &'a ProbeInfo,
    pub client: &'a Client,
    pub timeout_secs: u64,
}

pub trait Resolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool;
    #[allow(async_fn_in_trait)]
    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo>;
}

pub async fn probe_url(client: &Client, url: &Url, timeout_secs: u64) -> Result<ProbeInfo> {
    let req = client
        .get(url.clone())
        .timeout(Duration::from_secs(timeout_secs))
        .header(RANGE, "bytes=0-0");

    let res = match req.send().await {
        Ok(r) => r,
        Err(_) => {
            // Retry plain HEAD
            client
                .head(url.clone())
                .timeout(Duration::from_secs(timeout_secs))
                .send()
                .await?
        }
    };

    let status = res.status();
    let headers = res.headers();

    let content_type = headers
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.split(';').next().unwrap_or(s).trim().to_lowercase());

    let content_disposition = headers
        .get(CONTENT_DISPOSITION)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let accept_ranges = headers
        .get(ACCEPT_RANGES)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.eq_ignore_ascii_case("bytes"))
        .unwrap_or(false);

    let etag = headers
        .get(ETAG)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let content_length = if let Some(cr) = headers.get("content-range").and_then(|v| v.to_str().ok()) {
        // bytes 0-0/12345
        cr.split('/').last().and_then(|l| l.parse::<u64>().ok())
    } else {
        headers
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok())
    };

    Ok(ProbeInfo {
        url: res.url().clone(),
        status,
        content_type,
        content_length,
        content_disposition,
        accept_ranges,
        etag,
    })
}

pub fn unwrap_wrapped_scheme(raw: &str) -> Option<String> {
    use base64::Engine;
    let trimmed = raw.trim();
    if let Some(payload) = trimmed.strip_prefix("thunder://").or_else(|| trimmed.strip_prefix("THUNDER://")) {
        let b64 = payload.split('&').next().unwrap_or(payload).trim_end_matches('/');
        if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
            let s = String::from_utf8_lossy(&bytes);
            if s.starts_with("AA") && s.ends_with("ZZ") {
                return Some(s[2..s.len() - 2].to_string());
            }
        }
    } else if let Some(payload) = trimmed.strip_prefix("flashget://").or_else(|| trimmed.strip_prefix("FLASHGET://")) {
        let b64 = payload.split('&').next().unwrap_or(payload).trim_end_matches('/');
        if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
            let s = String::from_utf8_lossy(&bytes);
            let s = s.trim_start_matches("[FLASHGET]").trim_end_matches("[FLASHGET]").trim_end_matches("[/FLASHGET]");
            return Some(s.to_string());
        }
    } else if let Some(payload) = trimmed.strip_prefix("qqdl://").or_else(|| trimmed.strip_prefix("QQDL://")) {
        let b64 = payload.split('&').next().unwrap_or(payload).trim_end_matches('/');
        if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(b64) {
            let s = String::from_utf8_lossy(&bytes);
            return Some(s.to_string());
        }
    }
    None
}

/// Extracts a clean HTTP(S) URL from raw embed code (`<iframe src="...">`, `<video src="...">`,
/// `<embed src="...">`, `<object data="...">`) or pasted text snippets.
pub fn extract_url_from_input(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(unwrapped) = unwrap_wrapped_scheme(trimmed) {
        return unwrapped;
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") || trimmed.starts_with("magnet:") {
        return trimmed.to_string();
    }

    // 1. Check HTML attributes inside pasted embed snippets
    let lower = trimmed.to_lowercase();
    for attr in &["src=\"", "src='", "data=\"", "data='", "href=\"", "href='"] {
        let q = if attr.ends_with('\'') { '\'' } else { '"' };
        if let Some(pos) = lower.find(attr) {
            let start = pos + attr.len();
            if let Some(end) = trimmed[start..].find(q) {
                let candidate = trimmed[start..start + end].trim().replace("&amp;", "&");
                if candidate.starts_with("//") {
                    return format!("https:{}", candidate);
                }
                if candidate.starts_with("http://") || candidate.starts_with("https://") {
                    return candidate;
                }
            }
        }
    }

    // 2. Fall back to finding first https?:// URL in pasted text
    for scheme in &["https://", "http://"] {
        if let Some(pos) = trimmed.find(scheme) {
            let rest = &trimmed[pos..];
            let end = rest
                .find(|c: char| c.is_whitespace() || matches!(c, '"' | '\'' | '<' | '>' | ')' | ']' | '}'))
                .unwrap_or(rest.len());
            return rest[..end].replace("&amp;", "&");
        }
    }

    trimmed.to_string()
}

pub async fn analyze(
    url: &Url,
    client: &Client,
    timeout_secs: u64,
) -> Result<ResourceInfo> {
    // Some video/CDN sites reject Range/HEAD probes; fall back to an unknown ProbeInfo
    // so yt-dlp and specialized site resolvers can still inspect the URL.
    let probe = match probe_url(client, url, timeout_secs).await {
        Ok(p) => p,
        Err(_) => ProbeInfo {
            url: url.clone(),
            status: StatusCode::OK,
            content_type: None,
            content_length: None,
            content_disposition: None,
            accept_ranges: false,
            etag: None,
        },
    };

    let input = AnalyzeInput {
        url,
        probe: &probe,
        client,
        timeout_secs,
    };

    // 0. Custom Community JS Extractor Plugins
    if let Ok(Some(plugin_info)) = crate::plugins::try_resolve_plugin(url.as_str()).await {
        return Ok(plugin_info);
    }

    // 1. Specialized Site Resolvers (MUST run BEFORE generic HTML / Media resolvers!)
    if github::GitHubResolver.can_resolve(&input) {
        if let Ok(info) = github::GitHubResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if cloud::CloudResolver.can_resolve(&input) {
        match cloud::CloudResolver.resolve(&input).await {
            Ok(info) => return Ok(info),
            Err(e) => return Err(e),
        }
    }

    if scribd::ScribdResolver.can_resolve(&input) {
        if let Ok(info) = scribd::ScribdResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if academia::AcademiaResolver.can_resolve(&input) {
        if let Ok(info) = academia::AcademiaResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if archive::ArchiveOrgResolver.can_resolve(&input) {
        if let Ok(info) = archive::ArchiveOrgResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if mega::MegaResolver.can_resolve(&input) {
        if let Ok(info) = mega::MegaResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if mediafire::MediaFireResolver.can_resolve(&input) {
        if let Ok(info) = mediafire::MediaFireResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if pinterest::PinterestResolver.can_resolve(&input) {
        if let Ok(info) = pinterest::PinterestResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if reddit::RedditResolver.can_resolve(&input) {
        if let Ok(info) = reddit::RedditResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    // 2. Direct Stream Manifests (HLS / DASH)
    if hls::HlsResolver.can_resolve(&input) {
        if let Ok(info) = hls::HlsResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    if dash::DashResolver.can_resolve(&input) {
        if let Ok(info) = dash::DashResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    // 3. Direct Binary File fast-path (skip yt-dlp/HTML when server already serves a direct file)
    if let Some(ref ct) = input.probe.content_type {
        let is_html = ct.contains("text/html") || ct.contains("application/xhtml");
        if !is_html && !media::is_supported_url(input.url.as_str()) {
            return direct::DirectResolver.resolve(&input).await;
        }
    }

    // 4. Universal 1800+ Sites Media Engine (yt-dlp native extractors + generic extractor)
    if media::MediaResolver.can_resolve(&input) {
        match media::MediaResolver.resolve(&input).await {
            Ok(info) => return Ok(info),
            Err(e) => {
                if media::is_supported_url(input.url.as_str()) {
                    return Err(e);
                }
            }
        }
    }

    // 5. Deep HTML, Inline Script & Iframe Embed Scanner
    if http::HtmlResolver.can_resolve(&input) {
        if let Ok(info) = http::HtmlResolver.resolve(&input).await {
            return Ok(info);
        }
    }

    // 6. Direct Download Fallback
    direct::DirectResolver.resolve(&input).await
}
