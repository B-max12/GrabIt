use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::Result;
use crate::filesystem::sanitize_filename;
use std::path::Path;

pub struct DirectResolver;

impl Resolver for DirectResolver {
    fn can_resolve(&self, _input: &AnalyzeInput) -> bool {
        true
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        // Guard against downloading bare HTML web pages when media extraction fails
        if let Some(ref ct) = input.probe.content_type {
            if ct.contains("text/html") {
                let is_attachment = input
                    .probe
                    .content_disposition
                    .as_ref()
                    .map_or(false, |cd| cd.to_lowercase().contains("attachment"));
                if !is_attachment {
                    return Err(crate::errors::GrabitError::UnsupportedResource(
                        "This webpage loads media dynamically with JavaScript (or is a homepage). Open the specific video in your browser, press Play, and click the Grabit Browser Extension to capture the live stream.".to_string(),
                    ));
                }
            }
        }

        let filename = derive_filename(input);
        let ext = Path::new(&filename)
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_lowercase();

        let group = match ext.as_str() {
            "mp4" | "mkv" | "webm" | "mov" | "avi" => FormatGroup::Video,
            "mp3" | "m4a" | "flac" | "opus" | "wav" | "aac" => FormatGroup::Audio,
            "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" => FormatGroup::Image,
            "pdf" | "doc" | "docx" | "txt" | "epub" | "csv" | "xlsx" => FormatGroup::Document,
            "zip" | "7z" | "rar" | "tar" | "gz" | "xz" => FormatGroup::Archive,
            "exe" | "msi" | "dmg" | "pkg" | "appimage" | "deb" | "rpm" | "iso" => {
                FormatGroup::Software
            }
            _ => FormatGroup::Other,
        };

        let container = if ext.is_empty() {
            "file".to_string()
        } else {
            ext.clone()
        };

        let format = ResourceFormat {
            id: "original".to_string(),
            group,
            label: "Original".to_string(),
            container,
            size_bytes: input.probe.content_length,
            size_is_estimate: false,
            tag: if input.probe.accept_ranges {
                Some("Resumable".to_string())
            } else {
                None
            },
            duration_seconds: None,
            source: FormatSource::Direct {
                url: input.probe.url.to_string(),
            },
        };

        Ok(ResourceInfo {
            title: filename.clone(),
            filename,
            mime_type: input.probe.content_type.clone(),
            final_url: input.probe.url.to_string(),
            duration_seconds: None,
            formats: vec![format],
        })
    }
}

fn mime_to_ext(mime: &str) -> Option<&'static str> {
    match mime.split(';').next().unwrap_or(mime).trim().to_lowercase().as_str() {
        "image/jpeg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        "image/gif" => Some("gif"),
        "image/svg+xml" => Some("svg"),
        "image/bmp" => Some("bmp"),
        "video/mp4" => Some("mp4"),
        "video/webm" => Some("webm"),
        "video/x-matroska" => Some("mkv"),
        "audio/mpeg" | "audio/mp3" => Some("mp3"),
        "audio/mp4" | "audio/x-m4a" => Some("m4a"),
        "audio/ogg" => Some("ogg"),
        "audio/wav" | "audio/x-wav" => Some("wav"),
        "application/pdf" => Some("pdf"),
        "application/zip" => Some("zip"),
        "application/x-tar" => Some("tar"),
        "application/gzip" => Some("gz"),
        _ => None,
    }
}

fn derive_filename(input: &AnalyzeInput) -> String {
    let mut raw = if let Some(ref cd) = input.probe.content_disposition {
        if let Some(pos) = cd.find("filename=") {
            let val = &cd[pos + 9..];
            let clean = val.trim_matches(|c| c == '"' || c == '\'').split(';').next().unwrap_or(val).trim();
            if !clean.is_empty() {
                sanitize_filename(clean)
            } else {
                String::new()
            }
        } else {
            String::new()
        }
    } else {
        String::new()
    };

    if raw.is_empty() {
        if let Some(mut segs) = input.probe.url.path_segments() {
            if let Some(last) = segs.next_back() {
                let unescaped = percent_encoding::percent_decode_str(last).decode_utf8_lossy();
                let clean = sanitize_filename(&unescaped);
                if !clean.is_empty() && clean != "download" {
                    raw = clean;
                }
            }
        }
    }

    if raw.is_empty() {
        raw = "download".to_string();
    }

    // Check if raw filename has an extension
    let has_ext = Path::new(&raw).extension().is_some();
    if !has_ext {
        if let Some(ref ct) = input.probe.content_type {
            if let Some(ext) = mime_to_ext(ct) {
                raw.push('.');
                raw.push_str(ext);
            }
        }
    }

    raw
}
