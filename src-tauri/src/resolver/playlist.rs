use super::media::ytdlp_path;
use crate::errors::{GrabitError, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::process::Stdio;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistEntry {
    pub index: usize,
    pub id: String,
    pub title: String,
    pub url: String,
    pub duration: Option<f64>,
    pub thumbnail_url: Option<String>,
    pub uploader: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistInfo {
    pub id: String,
    pub title: String,
    pub uploader: Option<String>,
    pub thumbnail_url: Option<String>,
    pub total_entries: usize,
    pub entries: Vec<PlaylistEntry>,
}

pub fn is_playlist_url(url_str: &str) -> bool {
    if let Ok(u) = reqwest::Url::parse(url_str) {
        let host = u.host_str().unwrap_or("").to_lowercase();
        let path = u.path().to_lowercase();

        // YouTube playlist, channel, or video with list parameter
        if host.contains("youtube.com") || host.contains("youtu.be") {
            if path.contains("/playlist")
                || path.starts_with("/@")
                || path.starts_with("/channel/")
                || path.starts_with("/c/")
                || path.starts_with("/user/")
            {
                return true;
            }
            if u.query_pairs().any(|(k, _)| k == "list") {
                return true;
            }
        }

        // TikTok creator profile (not a single video)
        if host.contains("tiktok.com") && path.starts_with("/@") && !path.contains("/video/") {
            return true;
        }

        // SoundCloud playlist/album set
        if host.contains("soundcloud.com") && path.contains("/sets/") {
            return true;
        }

        // Bandcamp album
        if host.contains("bandcamp.com") && path.contains("/album/") {
            return true;
        }
    }
    false
}

pub async fn analyze_playlist(url: &str) -> Result<PlaylistInfo> {
    let ytdlp = ytdlp_path();
    if !ytdlp.is_file()
        && crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")).is_none()
    {
        return Err(GrabitError::Custom {
            code: "ERR_YTDLP_NOT_FOUND".into(),
            message: "yt-dlp is required to extract playlist contents. Install it in Settings.".into(),
        });
    }

    let mut cmd = Command::new(&ytdlp);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    cmd.arg("-J");
    cmd.arg("--flat-playlist");
    cmd.arg("--no-warnings");
    cmd.arg("--extractor-args").arg("youtubetab:skip=authcheck");
    cmd.arg(url);

    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    let output = cmd.output().await.map_err(|e| GrabitError::Custom {
        code: "ERR_SPAWN".into(),
        message: format!("Failed to run yt-dlp: {}", e),
    })?;

    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(GrabitError::Custom {
            code: "ERR_YTDLP_EXEC".into(),
            message: format!("Playlist analysis failed: {}", err.trim()),
        });
    }

    let stdout_str = String::from_utf8_lossy(&output.stdout);
    let json: Value = serde_json::from_str(&stdout_str).map_err(|e| GrabitError::Custom {
        code: "ERR_JSON_PARSE".into(),
        message: format!("Failed to parse playlist JSON: {}", e),
    })?;

    let id = json
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("playlist")
        .to_string();

    let title = json
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled Playlist")
        .to_string();

    let uploader = json
        .get("uploader")
        .or_else(|| json.get("channel"))
        .or_else(|| json.get("uploader_id"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let thumbnail_url = json
        .get("thumbnail")
        .and_then(|v| v.as_str())
        .or_else(|| {
            json.get("thumbnails")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.last())
                .and_then(|t| t.get("url"))
                .and_then(|u| u.as_str())
        })
        .map(|s| s.to_string());

    let mut entries = Vec::new();

    if let Some(entries_arr) = json.get("entries").and_then(|v| v.as_array()) {
        for (i, item) in entries_arr.iter().enumerate() {
            let entry_id = item
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            let entry_title = item
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Untitled")
                .to_string();

            let entry_url = item
                .get("url")
                .and_then(|v| v.as_str())
                .map(|s| {
                    if s.starts_with("http") {
                        s.to_string()
                    } else {
                        format!("https://www.youtube.com/watch?v={}", s)
                    }
                })
                .unwrap_or_else(|| {
                    if !entry_id.is_empty() {
                        format!("https://www.youtube.com/watch?v={}", entry_id)
                    } else {
                        url.to_string()
                    }
                });

            let duration = item.get("duration").and_then(|v| v.as_f64());

            let entry_thumb = item
                .get("thumbnail")
                .and_then(|v| v.as_str())
                .or_else(|| {
                    item.get("thumbnails")
                        .and_then(|v| v.as_array())
                        .and_then(|arr| arr.last())
                        .and_then(|t| t.get("url"))
                        .and_then(|u| u.as_str())
                })
                .map(|s| s.to_string());

            let entry_uploader = item
                .get("uploader")
                .or_else(|| item.get("channel"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| uploader.clone());

            entries.push(PlaylistEntry {
                index: i + 1,
                id: entry_id,
                title: entry_title,
                url: entry_url,
                duration,
                thumbnail_url: entry_thumb,
                uploader: entry_uploader,
            });
        }
    }

    let total_entries = entries.len();

    Ok(PlaylistInfo {
        id,
        title,
        uploader,
        thumbnail_url,
        total_entries,
        entries,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_playlist_url_detection() {
        assert!(is_playlist_url("https://www.youtube.com/playlist?list=PL123456789"));
        assert!(is_playlist_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123456789"));
        assert!(is_playlist_url("https://youtu.be/watch?v=abc&list=PL987654321"));
        assert!(is_playlist_url("https://soundcloud.com/artist/sets/album-name"));
        assert!(is_playlist_url("https://artist.bandcamp.com/album/great-album"));

        assert!(!is_playlist_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assert!(!is_playlist_url("https://example.com/file.zip"));
        assert!(!is_playlist_url("https://soundcloud.com/artist/single-track"));
    }
}
