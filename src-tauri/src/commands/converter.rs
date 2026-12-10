use std::path::{Path, PathBuf};
use std::process::Stdio;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncBufReadExt;
use tokio::process::Command;

use crate::errors::{GrabitError, Result};
use crate::resolver::media::ffmpeg_path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbeInfo {
    pub path: String,
    pub size_bytes: u64,
    pub duration_seconds: Option<f64>,
    pub resolution: Option<String>,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub ffmpeg_available: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertMediaRequest {
    pub job_id: String,
    pub input_path: String,
    pub preset: String,
    pub trim_start: Option<String>,
    pub trim_end: Option<String>,
    pub output_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertMediaProgress {
    pub job_id: String,
    pub percent: f64,
    pub speed: String,
    pub out_time_seconds: f64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConvertMediaResult {
    pub output_path: String,
    pub output_filename: String,
    pub output_size_bytes: u64,
    pub duration_seconds: Option<f64>,
}

fn find_ffmpeg_binary() -> Option<PathBuf> {
    let managed = ffmpeg_path();
    if managed.is_file() {
        return Some(managed);
    }
    // Check PATH fallback
    let candidate = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let full = dir.join(candidate);
            if full.is_file() {
                return Some(full);
            }
        }
    }
    None
}

pub fn parse_timestamp_seconds(ts: &str) -> Option<f64> {
    let clean = ts.trim();
    if clean.is_empty() {
        return None;
    }
    let parts: Vec<&str> = clean.split(':').collect();
    match parts.len() {
        1 => parts[0].parse::<f64>().ok(),
        2 => {
            let m: f64 = parts[0].parse().ok()?;
            let s: f64 = parts[1].parse().ok()?;
            Some(m * 60.0 + s)
        }
        3 => {
            let h: f64 = parts[0].parse().ok()?;
            let m: f64 = parts[1].parse().ok()?;
            let s: f64 = parts[2].parse().ok()?;
            Some(h * 3600.0 + m * 60.0 + s)
        }
        _ => None,
    }
}

pub fn parse_ffmpeg_duration(stderr: &str) -> Option<f64> {
    let idx = stderr.find("Duration:")?;
    let rest = &stderr[idx + 9..];
    let token = rest.split(',').next()?.trim();
    if token.eq_ignore_ascii_case("N/A") {
        return None;
    }
    parse_timestamp_seconds(token)
}

fn parse_ffmpeg_probe_fields(stderr: &str) -> (Option<String>, Option<String>, Option<String>) {
    let mut video_codec = None;
    let mut resolution = None;
    let mut audio_codec = None;

    for line in stderr.lines() {
        let trimmed = line.trim();
        if trimmed.contains("Video:") && video_codec.is_none() {
            if let Some(after) = trimmed.split("Video:").nth(1) {
                let parts: Vec<&str> = after.split(',').map(|s| s.trim()).collect();
                if let Some(first) = parts.first() {
                    let codec = first.split_whitespace().next().unwrap_or("").to_string();
                    if !codec.is_empty() {
                        video_codec = Some(codec);
                    }
                }
                for p in &parts[1..] {
                    let tok = p.split_whitespace().next().unwrap_or("");
                    if let Some((w, h)) = tok.split_once('x') {
                        if w.chars().all(|c| c.is_ascii_digit())
                            && h.chars().all(|c| c.is_ascii_digit())
                            && w.len() >= 3
                            && h.len() >= 3
                        {
                            resolution = Some(format!("{}x{}", w, h));
                            break;
                        }
                    }
                }
            }
        } else if trimmed.contains("Audio:") && audio_codec.is_none() {
            if let Some(after) = trimmed.split("Audio:").nth(1) {
                if let Some(first) = after.split(',').next() {
                    let codec = first.trim().split_whitespace().next().unwrap_or("").to_string();
                    if !codec.is_empty() {
                        audio_codec = Some(codec);
                    }
                }
            }
        }
    }

    (video_codec, resolution, audio_codec)
}

pub fn compute_target_video_bitrate_kbps(target_mb: f64, duration_secs: f64, audio_kbps: u64) -> u64 {
    let safe_dur = duration_secs.max(1.0);
    // Reserve ~6% container overhead so final file stays cleanly under target_mb
    let usable_kbits = target_mb * 0.94 * 8.0 * 1024.0;
    let total_kbps = (usable_kbits / safe_dur) as u64;
    total_kbps.saturating_sub(audio_kbps).clamp(150, 12_000)
}

pub fn build_unique_output_path(input: &Path, output_dir: Option<&Path>, suffix: &str, ext: &str) -> PathBuf {
    let parent = output_dir
        .filter(|d| !d.as_os_str().is_empty())
        .or_else(|| input.parent())
        .unwrap_or_else(|| Path::new("."));
    let stem = input
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("converted");
    let clean_stem = if stem.len() > 80 {
        let mut end = 80;
        while end > 0 && !stem.is_char_boundary(end) {
            end -= 1;
        }
        &stem[..end]
    } else {
        stem
    };

    let base_name = format!("{} ({}).{}", clean_stem, suffix, ext);
    let candidate = parent.join(&base_name);
    if !candidate.exists() {
        return candidate;
    }
    for n in 2..=999 {
        let alt = parent.join(format!("{} ({} {}).{}", clean_stem, suffix, n, ext));
        if !alt.exists() {
            return alt;
        }
    }
    parent.join(format!("{} ({}-{}).{}", clean_stem, suffix, uuid::Uuid::new_v4(), ext))
}

#[tauri::command]
pub async fn probe_media_file(path: String) -> Result<MediaProbeInfo> {
    let p = PathBuf::from(&path);
    if !p.is_file() {
        return Err(GrabitError::NotFound(format!("File not found: {}", path)));
    }
    let size_bytes = std::fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
    let Some(ffmpeg) = find_ffmpeg_binary() else {
        return Ok(MediaProbeInfo {
            path,
            size_bytes,
            duration_seconds: None,
            resolution: None,
            video_codec: None,
            audio_codec: None,
            ffmpeg_available: false,
        });
    };

    let mut cmd = Command::new(&ffmpeg);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let output = cmd
        .arg("-hide_banner")
        .arg("-i")
        .arg(&p)
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .await
        .map_err(GrabitError::Io)?;

    let stderr = String::from_utf8_lossy(&output.stderr);
    let duration_seconds = parse_ffmpeg_duration(&stderr);
    let (video_codec, resolution, audio_codec) = parse_ffmpeg_probe_fields(&stderr);

    Ok(MediaProbeInfo {
        path,
        size_bytes,
        duration_seconds,
        resolution,
        video_codec,
        audio_codec,
        ffmpeg_available: true,
    })
}

#[tauri::command]
pub async fn convert_media_file(
    app: AppHandle,
    request: ConvertMediaRequest,
) -> Result<ConvertMediaResult> {
    let input = PathBuf::from(&request.input_path);
    if !input.is_file() {
        return Err(GrabitError::NotFound(format!(
            "Source media file not found: {}",
            request.input_path
        )));
    }

    let ffmpeg = find_ffmpeg_binary().ok_or_else(|| GrabitError::Custom {
        code: "ERR_FFMPEG_NOT_FOUND".into(),
        message: "FFmpeg is not installed yet. Install it in Settings → Media Engine.".into(),
    })?;

    // Probe source duration first for accurate progress & target-size compression math
    let probe = probe_media_file(request.input_path.clone()).await.ok();
    let source_duration = probe.as_ref().and_then(|p| p.duration_seconds);

    let trim_start_secs = request
        .trim_start
        .as_deref()
        .and_then(parse_timestamp_seconds);
    let trim_end_secs = request.trim_end.as_deref().and_then(parse_timestamp_seconds);

    let effective_duration = match (trim_start_secs, trim_end_secs, source_duration) {
        (Some(s), Some(e), _) if e > s => Some(e - s),
        (Some(s), None, Some(d)) if d > s => Some(d - s),
        (None, Some(e), Some(d)) => Some(e.min(d)),
        (_, _, d) => d,
    };

    let (suffix, ext) = match request.preset.as_str() {
        "mp4_universal" => ("MP4", "mp4"),
        "webm_vp9" => ("WebM", "webm"),
        "mkv_copy" => ("MKV", "mkv"),
        "mp3_320" => ("MP3 320k", "mp3"),
        "m4a_256" => ("M4A", "m4a"),
        "flac_lossless" => ("FLAC", "flac"),
        "wav_pcm" => ("WAV", "wav"),
        "compress_8mb" => ("8MB", "mp4"),
        "compress_25mb" => ("25MB", "mp4"),
        "compress_50mb" => ("50MB", "mp4"),
        other => {
            return Err(GrabitError::Custom {
                code: "ERR_INVALID_PRESET".into(),
                message: format!("Unknown conversion preset: {}", other),
            })
        }
    };

    let out_dir_buf = request
        .output_dir
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from);
    if let Some(ref d) = out_dir_buf {
        let _ = std::fs::create_dir_all(d);
    }
    let output_path = build_unique_output_path(&input, out_dir_buf.as_deref(), suffix, ext);

    let mut cmd = Command::new(&ffmpeg);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    cmd.arg("-y").arg("-hide_banner").arg("-loglevel").arg("error");

    if let Some(ref start) = request.trim_start {
        if !start.trim().is_empty() {
            cmd.arg("-ss").arg(start.trim());
        }
    }
    cmd.arg("-i").arg(&input);
    if let Some(ref end) = request.trim_end {
        if !end.trim().is_empty() {
            if let (Some(s), Some(e)) = (trim_start_secs, trim_end_secs) {
                if e > s {
                    cmd.arg("-t").arg(format!("{:.3}", e - s));
                }
            } else {
                cmd.arg("-to").arg(end.trim());
            }
        }
    }

    match request.preset.as_str() {
        "mp4_universal" => {
            cmd.args([
                "-c:v", "libx264", "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
            ]);
        }
        "webm_vp9" => {
            cmd.args([
                "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-deadline", "realtime",
                "-cpu-used", "4", "-c:a", "libopus", "-b:a", "128k",
            ]);
        }
        "mkv_copy" => {
            cmd.args(["-c", "copy"]);
        }
        "mp3_320" => {
            cmd.args(["-vn", "-c:a", "libmp3lame", "-b:a", "320k", "-map_metadata", "0"]);
        }
        "m4a_256" => {
            cmd.args(["-vn", "-c:a", "aac", "-b:a", "256k", "-map_metadata", "0"]);
        }
        "flac_lossless" => {
            cmd.args(["-vn", "-c:a", "flac", "-map_metadata", "0"]);
        }
        "wav_pcm" => {
            cmd.args(["-vn", "-c:a", "pcm_s16le"]);
        }
        "compress_8mb" | "compress_25mb" | "compress_50mb" => {
            let (target_mb, audio_kbps, max_height) = match request.preset.as_str() {
                "compress_8mb" => (7.8, 96u64, 720),
                "compress_25mb" => (24.2, 128u64, 720),
                _ => (48.5, 128u64, 1080),
            };
            let dur = effective_duration.unwrap_or(60.0);
            let v_kbps = compute_target_video_bitrate_kbps(target_mb, dur, audio_kbps);
            let buf_kbps = v_kbps * 2;
            let scale_filter = format!("scale=-2:'min({},ih)'", max_height);
            cmd.args([
                "-vf",
                &scale_filter,
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-pix_fmt",
                "yuv420p",
                "-b:v",
                &format!("{}k", v_kbps),
                "-maxrate",
                &format!("{}k", v_kbps),
                "-bufsize",
                &format!("{}k", buf_kbps),
                "-c:a",
                "aac",
                "-b:a",
                &format!("{}k", audio_kbps),
                "-movflags",
                "+faststart",
            ]);
        }
        _ => {}
    }

    cmd.arg("-progress")
        .arg("pipe:1")
        .arg("-nostats")
        .arg(&output_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| GrabitError::Custom {
        code: "ERR_FFMPEG_SPAWN".into(),
        message: format!("Failed to launch FFmpeg: {}", e),
    })?;

    let stderr_handle = child.stderr.take();
    let stderr_task = tokio::spawn(async move {
        let mut lines = Vec::new();
        if let Some(stderr) = stderr_handle {
            let mut reader = tokio::io::BufReader::new(stderr).lines();
            while let Ok(Some(l)) = reader.next_line().await {
                lines.push(l);
            }
        }
        lines.join("\n")
    });

    if let Some(stdout) = child.stdout.take() {
        let mut reader = tokio::io::BufReader::new(stdout).lines();
        let mut out_time_secs = 0.0_f64;
        let mut speed = String::new();
        while let Ok(Some(line)) = reader.next_line().await {
            if let Some(val) = line.strip_prefix("out_time_us=").or_else(|| line.strip_prefix("out_time_ms=")) {
                if let Ok(us) = val.trim().parse::<i64>() {
                    if us >= 0 {
                        out_time_secs = (us as f64) / 1_000_000.0;
                    }
                }
            } else if let Some(val) = line.strip_prefix("speed=") {
                speed = val.trim().to_string();
            } else if line.starts_with("progress=") {
                let status = line.trim_start_matches("progress=").trim().to_string();
                let percent = if status == "end" {
                    100.0
                } else if let Some(dur) = effective_duration.filter(|&d| d > 0.0) {
                    ((out_time_secs / dur) * 100.0).clamp(0.0, 99.5)
                } else {
                    0.0
                };
                let _ = app.emit(
                    "media-convert-progress",
                    ConvertMediaProgress {
                        job_id: request.job_id.clone(),
                        percent,
                        speed: speed.clone(),
                        out_time_seconds: out_time_secs,
                        status,
                    },
                );
            }
        }
    }

    let status = child.wait().await.map_err(GrabitError::Io)?;
    let stderr_text = stderr_task.await.unwrap_or_default();

    if !status.success() {
        let _ = std::fs::remove_file(&output_path);
        return Err(GrabitError::Custom {
            code: "ERR_FFMPEG_CONVERT".into(),
            message: if stderr_text.trim().is_empty() {
                format!("FFmpeg conversion exited with status {}", status)
            } else {
                format!("FFmpeg error: {}", stderr_text.trim())
            },
        });
    }

    let output_size_bytes = std::fs::metadata(&output_path).map(|m| m.len()).unwrap_or(0);
    let output_filename = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("converted")
        .to_string();

    Ok(ConvertMediaResult {
        output_path: output_path.to_string_lossy().to_string(),
        output_filename,
        output_size_bytes,
        duration_seconds: effective_duration,
    })
}

#[tauri::command]
pub async fn open_local_path(app: AppHandle, path: String, reveal_parent: Option<bool>) -> Result<()> {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return Err(GrabitError::NotFound(format!("Path does not exist: {}", path)));
    }
    let target = if reveal_parent.unwrap_or(false) && !p.is_dir() {
        p.parent().unwrap_or(&p).to_path_buf()
    } else {
        p
    };
    app.opener()
        .open_path(target.to_string_lossy(), None::<&str>)
        .map_err(|e| GrabitError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ffmpeg_duration_and_timestamps() {
        let sample = "  Duration: 00:03:45.50, start: 0.000000, bitrate: 1500 kb/s";
        let dur = parse_ffmpeg_duration(sample).unwrap();
        assert!((dur - 225.5).abs() < 0.01);
        assert!((parse_timestamp_seconds("01:30").unwrap() - 90.0).abs() < 0.01);
    }

    #[test]
    fn computes_bounded_target_bitrate() {
        // 8 MB for 60s video with 96k audio -> ~900 kbps video
        let kbps = compute_target_video_bitrate_kbps(7.8, 60.0, 96);
        assert!(kbps > 700 && kbps < 1100);
        // Extremely long video clamps cleanly at minimum 150 kbps
        assert_eq!(compute_target_video_bitrate_kbps(7.8, 36_000.0, 96), 150);
    }

    #[test]
    fn builds_clean_unique_output_path() {
        let tmp = std::env::temp_dir().join("grabit_test_sample.mkv");
        let out = build_unique_output_path(&tmp, None, "MP4", "mp4");
        assert_eq!(out.file_name().unwrap().to_str().unwrap(), "grabit_test_sample (MP4).mp4");
    }
}
