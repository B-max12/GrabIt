use super::{AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat, ResourceInfo};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;
use serde_json::Value;
use std::path::PathBuf;
use std::process::Stdio;
use tokio::process::Command;

pub struct MediaResolver;

pub fn ytdlp_path() -> PathBuf {
    // 1. Managed app data directory (app.grabit.desktop and grabit)
    for app_data in crate::toolchain::platforms::candidate_app_data_dirs() {
        let managed = app_data.join("bin").join(crate::toolchain::binary_filename("yt-dlp"));
        if managed.is_file() {
            return managed;
        }
    }
    let local_data = PathBuf::from("./data/bin").join(crate::toolchain::binary_filename("yt-dlp"));
    if local_data.is_file() {
        return local_data;
    }

    // 2. ~/.local/bin
    if let Ok(home) = std::env::var("HOME") {
        let local_p = PathBuf::from(home).join(".local/bin").join(crate::toolchain::binary_filename("yt-dlp"));
        if local_p.is_file() {
            return local_p;
        }
    }

    // 3. System PATH
    if let Some(p) = crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")) {
        return p;
    }

    PathBuf::from(crate::toolchain::binary_filename("yt-dlp"))
}

pub fn ffmpeg_path() -> PathBuf {
    // 1. Managed app data directory (app.grabit.desktop and grabit)
    for app_data in crate::toolchain::platforms::candidate_app_data_dirs() {
        let managed = app_data.join("bin").join(crate::toolchain::binary_filename("ffmpeg"));
        if managed.is_file() {
            return managed;
        }
    }
    let local_data = PathBuf::from("./data/bin").join(crate::toolchain::binary_filename("ffmpeg"));
    if local_data.is_file() {
        return local_data;
    }

    // 2. ~/.local/bin
    if let Ok(home) = std::env::var("HOME") {
        let local_p = PathBuf::from(home).join(".local/bin").join(crate::toolchain::binary_filename("ffmpeg"));
        if local_p.is_file() {
            return local_p;
        }
    }

    // 3. System PATH
    if let Some(p) = crate::toolchain::find_in_path(&crate::toolchain::binary_filename("ffmpeg")) {
        return p;
    }

    PathBuf::from(crate::toolchain::binary_filename("ffmpeg"))
}

fn is_direct_static_file(u: &reqwest::Url) -> bool {
    let path = u.path().to_lowercase();
    path.contains("/s/search/audio/")
        || path.ends_with(".mp3")
        || path.ends_with(".mp4")
        || path.ends_with(".m4a")
        || path.ends_with(".webm")
        || path.ends_with(".wav")
        || path.ends_with(".ogg")
        || path.ends_with(".flac")
        || path.ends_with(".jpg")
        || path.ends_with(".jpeg")
        || path.ends_with(".png")
        || path.ends_with(".zip")
}

pub fn is_hard_supported_url(url_str: &str) -> bool {
    if let Ok(u) = reqwest::Url::parse(url_str) {
        if is_direct_static_file(&u) {
            return false;
        }
        let host = u.host_str().unwrap_or("").to_lowercase();
        host.contains("youtube.com")
            || host.contains("youtu.be")
            || host.contains("vimeo.com")
            || host.contains("tiktok.com")
            || host.contains("instagram.com")
            || host.contains("facebook.com")
            || host.contains("twitch.tv")
    } else {
        false
    }
}

pub fn is_supported_url(url_str: &str) -> bool {
    if is_hard_supported_url(url_str) {
        return true;
    }
    if let Ok(u) = reqwest::Url::parse(url_str) {
        if is_direct_static_file(&u) {
            return false;
        }
        let host = u.host_str().unwrap_or("").to_lowercase();
        host.contains("twitter.com")
            || host.contains("x.com")
            || host.contains("reddit.com")
            || host.contains("soundcloud.com")
            || host.contains("audiomack.com")
            || host.contains("bandcamp.com")
            || host.contains("mixcloud.com")
            || host.contains("dailymotion.com")
            || host.contains("bilibili.com")
    } else {
        false
    }
}

fn estimate_format_size(json_val: &Value, max_height: Option<u64>, is_audio: bool) -> Option<u64> {
    if let Some(formats) = json_val.get("formats").and_then(|f| f.as_array()) {
        let mut best_size: Option<u64> = None;
        for fmt in formats {
            let size = fmt
                .get("filesize")
                .and_then(|v| v.as_u64())
                .or_else(|| fmt.get("filesize_approx").and_then(|v| v.as_u64()));

            if is_audio {
                let vcodec = fmt.get("vcodec").and_then(|v| v.as_str()).unwrap_or("");
                let acodec = fmt.get("acodec").and_then(|v| v.as_str()).unwrap_or("");
                if vcodec == "none" && acodec != "none" {
                    if let Some(s) = size {
                        best_size = Some(best_size.map_or(s, |prev| prev.max(s)));
                    }
                }
            } else if let Some(limit_h) = max_height {
                if let Some(h) = fmt.get("height").and_then(|v| v.as_u64()) {
                    if h <= limit_h {
                        if let Some(s) = size {
                            best_size = Some(best_size.map_or(s, |prev| prev.max(s)));
                        }
                    }
                }
            } else {
                // best video
                if let Some(s) = size {
                    best_size = Some(best_size.map_or(s, |prev| prev.max(s)));
                }
            }
        }
        if best_size.is_some() {
            return best_size;
        }
    }
    json_val
        .get("filesize")
        .and_then(|v| v.as_u64())
        .or_else(|| json_val.get("filesize_approx").and_then(|v| v.as_u64()))
}

impl Resolver for MediaResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        if is_supported_url(input.url.as_str()) {
            return true;
        }

        // Universal 1800+ site support: if yt-dlp is available and the target is an HTML page
        // (or probe failed/returned no binary content-type), let yt-dlp's 1800+ extractors
        // and generic embedded-media extractor inspect it.
        let has_ytdlp = ytdlp_path().is_file()
            || crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")).is_some();

        if !has_ytdlp {
            return false;
        }

        match input.probe.content_type.as_deref() {
            Some(ct) => ct.contains("text/html") || ct.contains("application/xhtml"),
            None => true,
        }
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let ytdlp = ytdlp_path();
        if !ytdlp.is_file()
            && crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")).is_none()
        {
            return Err(GrabitError::Custom {
                code: "ERR_YTDLP_NOT_FOUND".into(),
                message: "yt-dlp binary is required for media extraction. Install it via Media Engine Setup.".into(),
            });
        }

        let url_str = input.url.to_string();

        let mut cmd = Command::new(&ytdlp);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        cmd.arg("-J")
            .arg("--no-playlist")
            .arg("--no-warnings")
            .arg("--skip-download")
            .arg("--extractor-args")
            .arg("youtubetab:skip=authcheck")
            .arg("--socket-timeout")
            .arg("15")
            .arg(&url_str)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let output = tokio::time::timeout(
            std::time::Duration::from_secs(30),
            cmd.output(),
        )
        .await
        .map_err(|_| GrabitError::Custom {
            code: "ERR_TIMEOUT".into(),
            message: "Media information probe timed out".into(),
        })?
        .map_err(|e| GrabitError::Custom {
            code: "ERR_EXEC".into(),
            message: format!("Failed to execute yt-dlp: {}", e),
        })?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let raw_line = stderr
                .lines()
                .find(|l| l.contains("ERROR:"))
                .map(|l| l.trim_start_matches("ERROR:").trim())
                .unwrap_or_else(|| stderr.lines().next().unwrap_or("Media extraction failed").trim());

            let clean_msg = if raw_line.contains("JSONDecodeError") || raw_line.contains("Failed to parse JSON") {
                if url_str.contains("audiomack.com") {
                    "Audiomack's public API is currently incompatible with yt-dlp. Please use a direct download link or try another source.".to_string()
                } else {
                    "Media platform error: Provider's response could not be parsed by the extractor.".to_string()
                }
            } else if raw_line.contains("Sign in to confirm you’re not a bot") || raw_line.contains("Sign in to confirm your age") {
                "Authentication required: This content requires sign-in or browser cookies to analyze.".to_string()
            } else if raw_line.contains("Private video") || raw_line.contains("This video is private") {
                "This video is private and cannot be accessed.".to_string()
            } else if raw_line.contains("Video unavailable") {
                "This media is unavailable or has been removed by the provider.".to_string()
            } else {
                // Strip redundant trailing github issue advice for a cleaner UI
                raw_line.split("; please report this issue").next().unwrap_or(raw_line).trim().to_string()
            };

            return Err(GrabitError::Custom {
                code: "ERR_YTDLP".into(),
                message: clean_msg,
            });
        }

        let json_val: Value = serde_json::from_slice(&output.stdout).map_err(|e| GrabitError::Custom {
            code: "ERR_JSON".into(),
            message: format!("Failed to parse media metadata: {}", e),
        })?;

        let raw_title = json_val
            .get("title")
            .or_else(|| json_val.get("fulltitle"))
            .and_then(|v| v.as_str())
            .unwrap_or("video");

        let duration = json_val.get("duration").and_then(|v| v.as_f64());
        let clean_title = sanitize_filename(raw_title);

        let mut formats = Vec::new();

        // 1. High-Quality Video Formats
        let size_best = estimate_format_size(&json_val, None, false);
        let size_1080 = estimate_format_size(&json_val, Some(1080), false);
        let size_720 = estimate_format_size(&json_val, Some(720), false);
        let size_480 = estimate_format_size(&json_val, Some(480), false);
        let size_audio = estimate_format_size(&json_val, None, true);

        formats.push(ResourceFormat {
            id: "ytdlp_best".to_string(),
            group: FormatGroup::Video,
            label: "Best Video & Audio (MP4)".to_string(),
            container: "mp4".to_string(),
            size_bytes: size_best,
            size_is_estimate: size_best.is_some(),
            tag: Some("Best Quality".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b".to_string(),
                convert_to_audio: false,
                audio_format: None,
                clip_start: None,
                clip_end: None,
            },
        });

        formats.push(ResourceFormat {
            id: "ytdlp_1080p".to_string(),
            group: FormatGroup::Video,
            label: "1080p Full HD (MP4)".to_string(),
            container: "mp4".to_string(),
            size_bytes: size_1080,
            size_is_estimate: size_1080.is_some(),
            tag: Some("1080p".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080] / best".to_string(),
                convert_to_audio: false,
                audio_format: None,
                clip_start: None,
                clip_end: None,
            },
        });

        formats.push(ResourceFormat {
            id: "ytdlp_720p".to_string(),
            group: FormatGroup::Video,
            label: "720p HD (MP4)".to_string(),
            container: "mp4".to_string(),
            size_bytes: size_720,
            size_is_estimate: size_720.is_some(),
            tag: Some("720p".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720] / best".to_string(),
                convert_to_audio: false,
                audio_format: None,
                clip_start: None,
                clip_end: None,
            },
        });

        formats.push(ResourceFormat {
            id: "ytdlp_480p".to_string(),
            group: FormatGroup::Video,
            label: "480p SD (MP4)".to_string(),
            container: "mp4".to_string(),
            size_bytes: size_480,
            size_is_estimate: size_480.is_some(),
            tag: Some("480p".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "bv*[height<=480][ext=mp4]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480] / best".to_string(),
                convert_to_audio: false,
                audio_format: None,
                clip_start: None,
                clip_end: None,
            },
        });

        // 2. Audio Extraction Formats (Convert Video to Audio)
        formats.push(ResourceFormat {
            id: "ytdlp_audio_mp3_320".to_string(),
            group: FormatGroup::Audio,
            label: "Convert to MP3 (High Quality, 320 kbps)".to_string(),
            container: "mp3".to_string(),
            size_bytes: size_audio,
            size_is_estimate: size_audio.is_some(),
            tag: Some("Audio · MP3 320k".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "ba/b".to_string(),
                convert_to_audio: true,
                audio_format: Some("mp3".to_string()),
                clip_start: None,
                clip_end: None,
            },
        });

        formats.push(ResourceFormat {
            id: "ytdlp_audio_m4a".to_string(),
            group: FormatGroup::Audio,
            label: "Convert to M4A / AAC".to_string(),
            container: "m4a".to_string(),
            size_bytes: size_audio,
            size_is_estimate: size_audio.is_some(),
            tag: Some("Audio · AAC".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "ba/b".to_string(),
                convert_to_audio: true,
                audio_format: Some("m4a".to_string()),
                clip_start: None,
                clip_end: None,
            },
        });

        formats.push(ResourceFormat {
            id: "ytdlp_audio_wav".to_string(),
            group: FormatGroup::Audio,
            label: "Convert to WAV (Lossless)".to_string(),
            container: "wav".to_string(),
            size_bytes: size_audio.map(|s| s * 2), // WAV uncompressed estimate
            size_is_estimate: size_audio.is_some(),
            tag: Some("Audio · Lossless".to_string()),
            duration_seconds: duration,
            source: FormatSource::MediaExtractor {
                url: url_str.clone(),
                format_spec: "ba/b".to_string(),
                convert_to_audio: true,
                audio_format: Some("wav".to_string()),
                clip_start: None,
                clip_end: None,
            },
        });

        Ok(ResourceInfo {
            title: clean_title.clone(),
            filename: format!("{}.mp4", clean_title),
            mime_type: Some("video/mp4".to_string()),
            final_url: url_str,
            duration_seconds: duration,
            formats,
        })
    }
}
