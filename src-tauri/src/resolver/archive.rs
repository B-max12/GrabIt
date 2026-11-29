use reqwest::Url;
use serde::Deserialize;
use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};

pub struct ArchiveOrgResolver;

pub fn is_archive_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host.contains("archive.org")
}

pub fn extract_archive_id(url: &Url) -> Option<String> {
    let path = url.path();
    for prefix in &["/details/", "/download/", "/embed/"] {
        if let Some(pos) = path.find(prefix) {
            let rest = &path[pos + prefix.len()..];
            let id = rest.split('/').next().unwrap_or(rest).trim();
            if !id.is_empty() {
                return Some(id.to_string());
            }
        }
    }
    None
}

#[derive(Debug, Deserialize)]
struct ArchiveFile {
    name: String,
    format: Option<String>,
    size: Option<String>,
    length: Option<String>,
    title: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ArchiveMetadataHeader {
    title: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ArchiveMetadataResponse {
    metadata: Option<ArchiveMetadataHeader>,
    files: Option<Vec<ArchiveFile>>,
}

fn classify_archive_file(filename: &str) -> Option<(FormatGroup, String)> {
    let lower = filename.to_lowercase();

    // Skip internal IA metadata
    if lower.ends_with("_meta.xml")
        || lower.ends_with("_files.xml")
        || lower.ends_with("_meta.sqlite")
        || lower.ends_with("_reviews.xml")
        || lower.ends_with(".torrent")
    {
        return None;
    }

    let ext = lower.split('.').last().unwrap_or("");
    match ext {
        "mp4" | "mkv" | "ogv" | "avi" | "mov" | "webm" => {
            Some((FormatGroup::Video, ext.to_string()))
        }
        "mp3" | "flac" | "ogg" | "wav" | "m4a" | "aac" | "opus" => {
            Some((FormatGroup::Audio, ext.to_string()))
        }
        "pdf" | "epub" | "djvu" | "mobi" | "txt" | "cbr" | "cbz" => {
            Some((FormatGroup::Document, ext.to_string()))
        }
        "zip" | "tar" | "gz" | "7z" | "iso" | "rar" | "xz" | "bz2" => {
            Some((FormatGroup::Archive, ext.to_string()))
        }
        "exe" | "deb" | "rpm" | "dmg" | "appimage" | "msi" => {
            Some((FormatGroup::Software, ext.to_string()))
        }
        "jpg" | "jpeg" | "png" | "gif" | "webp" => {
            Some((FormatGroup::Image, ext.to_string()))
        }
        _ => Some((FormatGroup::Other, ext.to_string())),
    }
}

impl Resolver for ArchiveOrgResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        is_archive_url(input.url) && extract_archive_id(input.url).is_some()
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let item_id = extract_archive_id(input.url).ok_or_else(|| {
            GrabitError::UnsupportedResource("Could not extract Archive.org identifier".into())
        })?;

        let meta_url = format!("https://archive.org/metadata/{}", item_id);
        let resp = input.client.get(&meta_url).send().await?;

        if !resp.status().is_success() {
            return Err(GrabitError::UnsupportedResource(format!(
                "Archive.org metadata query failed with status {}",
                resp.status()
            )));
        }

        let body_text = resp.text().await?;
        let data: ArchiveMetadataResponse = serde_json::from_str(&body_text)?;

        let item_title = data
            .metadata
            .and_then(|m| m.title)
            .unwrap_or_else(|| item_id.clone());

        let raw_files = data.files.unwrap_or_default();
        let mut formats: Vec<ResourceFormat> = Vec::new();

        for file in raw_files {
            if let Some((group, container)) = classify_archive_file(&file.name) {
                let size_bytes = file.size.as_ref().and_then(|s| s.parse::<u64>().ok());
                let duration_seconds = file.length.as_ref().and_then(|l| l.parse::<f64>().ok());

                let file_url = format!(
                    "https://archive.org/download/{}/{}",
                    item_id,
                    urlencoding_simple(&file.name)
                );

                let label = file
                    .title
                    .clone()
                    .or(file.format.clone())
                    .unwrap_or_else(|| file.name.clone());

                formats.push(ResourceFormat {
                    id: file.name.clone(),
                    group,
                    label,
                    container,
                    size_bytes,
                    size_is_estimate: false,
                    tag: file.format,
                    duration_seconds,
                    source: FormatSource::Direct { url: file_url },
                });
            }
        }

        if formats.is_empty() {
            return Err(GrabitError::UnsupportedResource(
                "No downloadable media files discovered for this Archive.org item".into(),
            ));
        }

        let primary_format = &formats[0];
        let primary_url = primary_format.source.primary_url().to_string();

        let filename = primary_format.id.clone();

        Ok(ResourceInfo {
            title: item_title,
            filename,
            mime_type: None,
            final_url: primary_url,
            duration_seconds: primary_format.duration_seconds,
            formats,
        })
    }
}

fn urlencoding_simple(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' | b'/' => {
                out.push(b as char);
            }
            b' ' => out.push_str("%20"),
            other => {
                out.push_str(&format!("%{:02X}", other));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_archive_id() {
        let u1 = Url::parse("https://archive.org/details/george-orwell-1984").unwrap();
        assert_eq!(extract_archive_id(&u1), Some("george-orwell-1984".to_string()));

        let u2 = Url::parse("https://archive.org/download/classic_radio_show/ep1.mp3").unwrap();
        assert_eq!(extract_archive_id(&u2), Some("classic_radio_show".to_string()));
    }

    #[test]
    fn test_classify_files() {
        assert_eq!(classify_archive_file("book.pdf"), Some((FormatGroup::Document, "pdf".to_string())));
        assert_eq!(classify_archive_file("track.mp3"), Some((FormatGroup::Audio, "mp3".to_string())));
        assert_eq!(classify_archive_file("video.mp4"), Some((FormatGroup::Video, "mp4".to_string())));
        assert_eq!(classify_archive_file("manifest_meta.xml"), None);
    }
}
