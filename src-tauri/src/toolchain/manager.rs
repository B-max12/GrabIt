use super::platforms::{binary_filename, ffmpeg_download_url, find_in_path, ytdlp_download_url};
use super::versions::{
    fetch_latest_github_release, get_local_ffmpeg_version, get_local_ytdlp_version,
    is_version_newer,
};
use crate::errors::{GrabitError, Result};
use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub name: String,
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub latest_version: Option<String>,
    pub update_available: bool,
    pub is_managed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainStatus {
    pub ytdlp: ToolStatus,
    pub ffmpeg: ToolStatus,
    pub bin_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainProgress {
    pub tool: String,
    pub percent: f64,
    pub status: String, // "downloading", "extracting", "verifying", "completed", "error"
    pub message: String,
}

#[derive(Clone)]
pub struct ToolchainManager {
    bin_dir: PathBuf,
}

impl ToolchainManager {
    pub fn new(bin_dir: PathBuf) -> Self {
        Self { bin_dir }
    }

    pub fn bin_dir(&self) -> &Path {
        &self.bin_dir
    }

    pub fn find_ytdlp(&self) -> Option<PathBuf> {
        let name = binary_filename("yt-dlp");
        // 1. Check Grabit managed bin_dir
        let managed = self.bin_dir.join(&name);
        if managed.is_file() {
            return Some(managed);
        }

        // 2. Check candidate app data directories
        for dir in super::platforms::candidate_app_data_dirs() {
            let p = dir.join("bin").join(&name);
            if p.is_file() {
                return Some(p);
            }
        }

        // 3. Check ~/.local/bin
        if let Ok(home) = std::env::var("HOME") {
            let local_p = PathBuf::from(home).join(".local/bin").join(&name);
            if local_p.is_file() {
                return Some(local_p);
            }
        }

        // 4. Check system PATH
        find_in_path(&name)
    }

    pub fn find_ffmpeg(&self) -> Option<PathBuf> {
        let name = binary_filename("ffmpeg");
        // 1. Check Grabit managed bin_dir
        let managed = self.bin_dir.join(&name);
        if managed.is_file() {
            return Some(managed);
        }

        // 2. Check candidate app data directories
        for dir in super::platforms::candidate_app_data_dirs() {
            let p = dir.join("bin").join(&name);
            if p.is_file() {
                return Some(p);
            }
        }

        // 3. Check ~/.local/bin
        if let Ok(home) = std::env::var("HOME") {
            let local_p = PathBuf::from(home).join(".local/bin").join(&name);
            if local_p.is_file() {
                return Some(local_p);
            }
        }

        // 4. Check system PATH
        find_in_path(&name)
    }

    pub async fn check_status(&self, client: &Client, check_updates: bool) -> ToolchainStatus {
        let ytdlp_path = self.find_ytdlp();
        let ffmpeg_path = self.find_ffmpeg();

        let ytdlp_version = match &ytdlp_path {
            Some(p) => get_local_ytdlp_version(p).await,
            None => None,
        };

        let ffmpeg_version = match &ffmpeg_path {
            Some(p) => get_local_ffmpeg_version(p).await,
            None => None,
        };

        let (ytdlp_latest, ffmpeg_latest) = if check_updates {
            let y_latest = fetch_latest_github_release(client, "yt-dlp/yt-dlp").await;
            let f_latest = fetch_latest_github_release(client, "yt-dlp/FFmpeg-Builds").await;
            (y_latest, f_latest)
        } else {
            (None, None)
        };

        let ytdlp_is_managed = ytdlp_path
            .as_ref()
            .map(|p| p.starts_with(&self.bin_dir))
            .unwrap_or(false);

        let ffmpeg_is_managed = ffmpeg_path
            .as_ref()
            .map(|p| p.starts_with(&self.bin_dir))
            .unwrap_or(false);

        let ytdlp_update_avail = match (&ytdlp_latest, &ytdlp_version) {
            (Some(latest), Some(curr)) => is_version_newer(latest, curr),
            _ => false,
        };

        let ffmpeg_update_avail = match (&ffmpeg_latest, &ffmpeg_version) {
            (Some(latest), Some(curr)) => is_version_newer(latest, curr),
            _ => false,
        };

        ToolchainStatus {
            ytdlp: ToolStatus {
                name: "yt-dlp".to_string(),
                installed: ytdlp_path.is_some() && ytdlp_version.is_some(),
                path: ytdlp_path.map(|p| p.to_string_lossy().to_string()),
                version: ytdlp_version,
                latest_version: ytdlp_latest,
                update_available: ytdlp_update_avail,
                is_managed: ytdlp_is_managed,
            },
            ffmpeg: ToolStatus {
                name: "ffmpeg".to_string(),
                installed: ffmpeg_path.is_some() && ffmpeg_version.is_some(),
                path: ffmpeg_path.map(|p| p.to_string_lossy().to_string()),
                version: ffmpeg_version,
                latest_version: ffmpeg_latest,
                update_available: ffmpeg_update_avail,
                is_managed: ffmpeg_is_managed,
            },
            bin_dir: self.bin_dir.to_string_lossy().to_string(),
        }
    }

    pub async fn install_tool(
        &self,
        tool: &str,
        client: &Client,
        app: Option<&AppHandle>,
    ) -> Result<()> {
        tokio::fs::create_dir_all(&self.bin_dir).await?;

        match tool {
            "yt-dlp" => self.install_ytdlp(client, app).await,
            "ffmpeg" => self.install_ffmpeg(client, app).await,
            _ => Err(GrabitError::Custom {
                code: "ERR_UNKNOWN_TOOL".to_string(),
                message: format!("Unknown tool: {}", tool),
            }),
        }
    }

    async fn install_ytdlp(&self, client: &Client, app: Option<&AppHandle>) -> Result<()> {
        let url = ytdlp_download_url().ok_or_else(|| GrabitError::Custom {
            code: "ERR_UNSUPPORTED_PLATFORM".to_string(),
            message: "Unsupported OS/architecture for yt-dlp".to_string(),
        })?;

        let dest_filename = binary_filename("yt-dlp");
        let dest_path = self.bin_dir.join(&dest_filename);
        let temp_path = self.bin_dir.join(format!("{}.download", dest_filename));

        emit_progress(app, "yt-dlp", 0.0, "downloading", "Starting download...");

        // Stream download
        let res = client.get(url).send().await?;
        if !res.status().is_success() {
            emit_progress(app, "yt-dlp", 0.0, "error", "Download request failed");
            return Err(GrabitError::Custom {
                code: "ERR_DOWNLOAD_FAILED".to_string(),
                message: format!("Failed to download yt-dlp: HTTP {}", res.status()),
            });
        }

        let total_size = res.content_length().unwrap_or(0);
        let mut stream = res.bytes_stream();
        let mut downloaded: u64 = 0;

        let mut file = tokio::fs::File::create(&temp_path).await?;
        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res?;
            file.write_all(&chunk).await?;
            downloaded += chunk.len() as u64;

            let pct = if total_size > 0 {
                (downloaded as f64 / total_size as f64) * 100.0
            } else {
                50.0
            };
            emit_progress(
                app,
                "yt-dlp",
                pct,
                "downloading",
                format!("Downloaded {:.1} MB", downloaded as f64 / 1_048_576.0),
            );
        }
        file.flush().await?;
        drop(file);

        // Make executable on Unix
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let perms = std::fs::Permissions::from_mode(0o755);
            std::fs::set_permissions(&temp_path, perms)?;
        }

        emit_progress(app, "yt-dlp", 95.0, "verifying", "Verifying installation...");

        // Atomic rename
        if dest_path.exists() {
            let _ = tokio::fs::remove_file(&dest_path).await;
        }
        tokio::fs::rename(&temp_path, &dest_path).await?;

        // Verify version
        let ver = get_local_ytdlp_version(&dest_path).await;
        if ver.is_none() {
            return Err(GrabitError::Custom {
                code: "ERR_VERIFY_FAILED".to_string(),
                message: "yt-dlp binary was installed but failed validation check".to_string(),
            });
        }

        emit_progress(
            app,
            "yt-dlp",
            100.0,
            "completed",
            format!("yt-dlp {} ready", ver.unwrap_or_default()),
        );
        Ok(())
    }

    async fn install_ffmpeg(&self, client: &Client, app: Option<&AppHandle>) -> Result<()> {
        let url = ffmpeg_download_url().ok_or_else(|| GrabitError::Custom {
            code: "ERR_UNSUPPORTED_PLATFORM".to_string(),
            message: "Unsupported OS/architecture for ffmpeg".to_string(),
        })?;

        let dest_filename = binary_filename("ffmpeg");
        let dest_path = self.bin_dir.join(&dest_filename);
        let archive_ext = if url.ends_with(".zip") { "zip" } else { "tar.xz" };
        let temp_archive = self.bin_dir.join(format!("ffmpeg_download.{}", archive_ext));

        emit_progress(app, "ffmpeg", 0.0, "downloading", "Starting FFmpeg download...");

        // Stream download archive
        let res = client.get(url).send().await?;
        if !res.status().is_success() {
            emit_progress(app, "ffmpeg", 0.0, "error", "FFmpeg download failed");
            return Err(GrabitError::Custom {
                code: "ERR_DOWNLOAD_FAILED".to_string(),
                message: format!("Failed to download ffmpeg: HTTP {}", res.status()),
            });
        }

        let total_size = res.content_length().unwrap_or(0);
        let mut stream = res.bytes_stream();
        let mut downloaded: u64 = 0;

        let mut file = tokio::fs::File::create(&temp_archive).await?;
        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res?;
            file.write_all(&chunk).await?;
            downloaded += chunk.len() as u64;

            let pct = if total_size > 0 {
                (downloaded as f64 / total_size as f64) * 90.0
            } else {
                45.0
            };
            emit_progress(
                app,
                "ffmpeg",
                pct,
                "downloading",
                format!("Downloaded {:.1} MB", downloaded as f64 / 1_048_576.0),
            );
        }
        file.flush().await?;
        drop(file);

        emit_progress(app, "ffmpeg", 90.0, "extracting", "Extracting binary...");

        // Extraction
        let extract_res = if archive_ext == "zip" {
            extract_ffmpeg_from_zip(&temp_archive, &self.bin_dir)
        } else {
            // For tar.xz on Linux / macOS, invoke system tar with xf
            extract_ffmpeg_from_tar(&temp_archive, &self.bin_dir).await
        };

        // Always clean up downloaded archive file
        let _ = tokio::fs::remove_file(&temp_archive).await;
        extract_res?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let perms = std::fs::Permissions::from_mode(0o755);
            let _ = std::fs::set_permissions(&dest_path, perms.clone());
            let probe_p = self.bin_dir.join(binary_filename("ffprobe"));
            if probe_p.exists() {
                let _ = std::fs::set_permissions(&probe_p, perms);
            }
        }

        emit_progress(app, "ffmpeg", 95.0, "verifying", "Verifying installation...");

        let ver = get_local_ffmpeg_version(&dest_path).await;
        emit_progress(
            app,
            "ffmpeg",
            100.0,
            "completed",
            format!("FFmpeg {} ready", ver.unwrap_or_else(|| "installed".to_string())),
        );
        Ok(())
    }
}

fn emit_progress(
    app: Option<&AppHandle>,
    tool: &str,
    percent: f64,
    status: &str,
    message: impl Into<String>,
) {
    if let Some(handle) = app {
        let payload = ToolchainProgress {
            tool: tool.to_string(),
            percent,
            status: status.to_string(),
            message: message.into(),
        };
        let _ = handle.emit("toolchain-install-progress", &payload);
    }
}

fn extract_ffmpeg_from_zip(archive_path: &Path, bin_dir: &Path) -> Result<()> {
    let file = std::fs::File::open(archive_path)?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| GrabitError::Custom {
        code: "ERR_ZIP_EXTRACTION".to_string(),
        message: e.to_string(),
    })?;

    let mut found_ffmpeg = false;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| GrabitError::Custom {
            code: "ERR_ZIP_ENTRY".to_string(),
            message: e.to_string(),
        })?;

        let name = entry.name().to_string();
        let is_ffmpeg = name.ends_with("/ffmpeg.exe") || name.ends_with("/ffmpeg") || name == "ffmpeg.exe" || name == "ffmpeg";
        let is_ffprobe = name.ends_with("/ffprobe.exe") || name.ends_with("/ffprobe") || name == "ffprobe.exe" || name == "ffprobe";

        if is_ffmpeg {
            let out_p = bin_dir.join(binary_filename("ffmpeg"));
            let mut out = std::fs::File::create(out_p)?;
            std::io::copy(&mut entry, &mut out)?;
            found_ffmpeg = true;
        } else if is_ffprobe {
            let out_p = bin_dir.join(binary_filename("ffprobe"));
            let mut out = std::fs::File::create(out_p)?;
            std::io::copy(&mut entry, &mut out)?;
        }
    }

    if found_ffmpeg {
        Ok(())
    } else {
        Err(GrabitError::Custom {
            code: "ERR_FFMPEG_NOT_FOUND_IN_ZIP".to_string(),
            message: "ffmpeg executable not found in archive".to_string(),
        })
    }
}

async fn extract_ffmpeg_from_tar(archive_path: &Path, bin_dir: &Path) -> Result<()> {
    let temp_extract_dir = archive_path.parent().unwrap_or(Path::new(".")).join("ffmpeg_extract");
    let _ = tokio::fs::create_dir_all(&temp_extract_dir).await;

    // Use system tar -xf
    let status_res = tokio::process::Command::new("tar")
        .arg("-xf")
        .arg(archive_path)
        .arg("-C")
        .arg(&temp_extract_dir)
        .status()
        .await;

    let status = match status_res {
        Ok(s) => s,
        Err(e) => {
            let _ = tokio::fs::remove_dir_all(&temp_extract_dir).await;
            return Err(GrabitError::Custom {
                code: "ERR_TAR_FAILED".to_string(),
                message: format!("Failed to run tar command: {}", e),
            });
        }
    };

    if !status.success() {
        let _ = tokio::fs::remove_dir_all(&temp_extract_dir).await;
        return Err(GrabitError::Custom {
            code: "ERR_TAR_EXIT_ERROR".to_string(),
            message: "tar command failed to extract ffmpeg archive".to_string(),
        });
    }

    // Search for ffmpeg and ffprobe in extracted directory
    let mut ffmpeg_src = None;
    let mut ffprobe_src = None;
    let mut stack = vec![temp_extract_dir.clone()];

    while let Some(dir) = stack.pop() {
        if let Ok(mut entries) = tokio::fs::read_dir(dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let path = entry.path();
                if path.is_dir() {
                    stack.push(path);
                } else if let Some(file_name) = path.file_name() {
                    if file_name == "ffmpeg" || file_name == "ffmpeg.exe" {
                        ffmpeg_src = Some(path);
                    } else if file_name == "ffprobe" || file_name == "ffprobe.exe" {
                        ffprobe_src = Some(path);
                    }
                }
            }
        }
    }

    let result = if let Some(src) = ffmpeg_src {
        let dest_ffmpeg = bin_dir.join(binary_filename("ffmpeg"));
        if dest_ffmpeg.exists() {
            let _ = tokio::fs::remove_file(&dest_ffmpeg).await;
        }
        let copy_res = tokio::fs::copy(&src, &dest_ffmpeg).await;

        if let Some(probe_src) = ffprobe_src {
            let dest_probe = bin_dir.join(binary_filename("ffprobe"));
            if dest_probe.exists() {
                let _ = tokio::fs::remove_file(&dest_probe).await;
            }
            let _ = tokio::fs::copy(&probe_src, &dest_probe).await;
        }

        match copy_res {
            Ok(_) => Ok(()),
            Err(e) => Err(GrabitError::from(e)),
        }
    } else {
        Err(GrabitError::Custom {
            code: "ERR_FFMPEG_NOT_FOUND".to_string(),
            message: "ffmpeg binary not found in extracted tar archive".to_string(),
        })
    };

    let _ = tokio::fs::remove_dir_all(&temp_extract_dir).await;
    result
}
