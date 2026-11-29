use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use crate::settings::AppSettings;
use crate::toolchain::platforms::{binary_filename, find_in_path};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

pub fn find_aria2c(bin_dir: Option<&Path>) -> Option<PathBuf> {
    let name = binary_filename("aria2c");
    if let Some(b) = bin_dir {
        let managed = b.join(&name);
        if managed.is_file() {
            return Some(managed);
        }
    }
    find_in_path("aria2c")
}

pub async fn execute_aria2c_download(
    app: Option<AppHandle>,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
    bin_path: PathBuf,
) -> Result<()> {
    let dest_path = Path::new(&record.destination);
    let dest_dir = dest_path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| ".".to_string());
    let filename = dest_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&record.filename);

    let max_conn = settings.aria2_connections.clamp(1, 32);
    let split_mb = settings.aria2_split_size_mb.clamp(1, 50);

    let mut cmd = Command::new(&bin_path);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    cmd.arg("-d")
        .arg(&dest_dir)
        .arg("-o")
        .arg(filename)
        .arg(format!("-s{}", max_conn))
        .arg(format!("-x{}", max_conn))
        .arg(format!("-k{}M", split_mb))
        .arg("--file-allocation=none")
        .arg("--summary-interval=1")
        .arg("--auto-file-renaming=false")
        .arg("--allow-overwrite=true")
        .arg(&record.url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(GrabitError::Io)?;
    let stdout = child.stdout.take();

    let download_id = record.id.clone();
    let app_handle = app.clone();

    if let Some(stdout_stream) = stdout {
        let mut reader = BufReader::new(stdout_stream).lines();
        tokio::spawn(async move {
            while let Ok(Some(line)) = reader.next_line().await {
                if line.contains("ETA:") || line.contains("DL:") {
                    if let Some(ref h) = app_handle {
                        let _ = h.emit(
                            "download:aria2_log",
                            serde_json::json!({
                                "id": download_id,
                                "line": line,
                            }),
                        );
                    }
                }
            }
        });
    }

    tokio::select! {
        _ = cancel_token.cancelled() => {
            let _ = child.kill().await;
            Err(GrabitError::Cancelled)
        }
        status = child.wait() => {
            let exit_status = status.map_err(GrabitError::Io)?;
            if exit_status.success() {
                let file_size = std::fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
                repo.complete_download(&record.id, file_size, false).await?;
                Ok(())
            } else {
                Err(GrabitError::Custom {
                    code: "ARIA2_FAILED".to_string(),
                    message: format!("Aria2c process exited with status {}", exit_status),
                })
            }
        }
    }
}
