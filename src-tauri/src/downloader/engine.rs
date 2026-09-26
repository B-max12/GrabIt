use super::progress::{ProgressPayload, SpeedTracker};
use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::errors::{AurelisError, Result};
use crate::filesystem::{
    ensure_sufficient_space, finalize_part_file, open_part_file_for_write, part_file_path,
};
use crate::network::create_range_header;
use crate::settings::AppSettings;
use futures_util::StreamExt;
use md5::Md5;
use reqwest::header::CONTENT_LENGTH;
use reqwest::Client;
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::io::SeekFrom;
use std::path::Path;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncSeekExt, AsyncWriteExt};
use tokio_util::sync::CancellationToken;

pub async fn execute_download(
    app: Option<AppHandle>,
    client: Client,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
) -> Result<()> {
    let dest_path = Path::new(&record.destination);
    let part_path = part_file_path(dest_path);

    // Initial check for free space
    if let Some(total_size) = record.file_size {
        if total_size > 0 {
            ensure_sufficient_space(
                dest_path,
                total_size as u64,
                settings.disk_min_free_bytes,
            )?;
        }
    }

    // Determine starting byte (for resuming)
    let mut current_bytes = record.downloaded_bytes as u64;
    let mut file = open_part_file_for_write(&part_path).await?;
    let part_len = file.metadata().await?.len();
    if part_len < current_bytes {
        current_bytes = part_len;
    }
    file.seek(SeekFrom::Start(current_bytes)).await?;

    // Prepare HTTP request
    let mut req = client.get(&record.url);
    if current_bytes > 0 {
        let headers = create_range_header(current_bytes, None);
        req = req.headers(headers);
    }

    let res = req.send().await?;
    let status = res.status();
    if !status.is_success() && status.as_u16() != 206 {
        return Err(AurelisError::Custom {
            code: format!("ERR_HTTP_{}", status.as_u16()),
            message: format!("HTTP status: {}", status),
        });
    }

    // If total file size was unknown, read Content-Length
    let total_bytes: Option<u64> = if let Some(size) = record.file_size {
        if size > 0 {
            Some(size as u64)
        } else {
            None
        }
    } else {
        res.headers()
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok())
            .map(|len| current_bytes + len)
    };

    let mut stream = res.bytes_stream();
    let mut tracker = SpeedTracker::new(current_bytes);
    let mut last_progress_emit = std::time::Instant::now();
    let mut last_db_update = std::time::Instant::now();

    // Checksum hasher setup
    let mut sha256_hasher = Sha256::new();
    let mut sha1_hasher = Sha1::new();
    let mut md5_hasher = Md5::new();

    while let Some(chunk_result) = stream.next().await {
        if cancel_token.is_cancelled() {
            repo.update_download_status(&record.id, "paused").await?;
            return Err(AurelisError::Cancelled);
        }

        let chunk = chunk_result?;
        file.write_all(&chunk).await?;

        // Hash feeding (only if single stream from byte 0)
        if current_bytes == 0 {
            sha256_hasher.update(&chunk);
            sha1_hasher.update(&chunk);
            md5_hasher.update(&chunk);
        }

        current_bytes += chunk.len() as u64;
        let speed = tracker.update(current_bytes);
        let eta = tracker.calculate_eta(current_bytes, total_bytes);

        // Speed limiting
        if settings.speed_limit_enabled && settings.speed_limit_bytes_per_sec > 0 {
            if speed > settings.speed_limit_bytes_per_sec {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        }

        // Periodic event emission (every 100ms)
        if last_progress_emit.elapsed() >= Duration::from_millis(100) {
            let percent = if let Some(tot) = total_bytes {
                if tot > 0 {
                    (current_bytes as f64 / tot as f64) * 100.0
                } else {
                    0.0
                }
            } else {
                0.0
            };

            let payload = ProgressPayload {
                id: record.id.clone(),
                downloaded_bytes: current_bytes,
                total_bytes,
                speed,
                eta,
                percent,
            };

            if let Some(ref handle) = app {
                let _ = handle.emit("download-progress", &payload);
            }
            last_progress_emit = std::time::Instant::now();
        }

        // Periodic DB persistence (every 1.5s)
        if last_db_update.elapsed() >= Duration::from_millis(1500) {
            let _ = repo
                .update_download_progress(
                    &record.id,
                    current_bytes as i64,
                    speed as i64,
                    eta.map(|v| v as i64),
                )
                .await;
            last_db_update = std::time::Instant::now();
        }
    }

    file.flush().await?;
    drop(file);

    // Finalize file: atomic rename from .aurelis.part to final path
    finalize_part_file(&part_path, dest_path).await?;

    // Checksum verification
    let mut verified = false;
    if let (Some(algo), Some(expected)) = (
        record.checksum_algorithm.as_deref(),
        record.checksum_expected.as_deref(),
    ) {
        let expected_clean = expected.trim().to_lowercase();
        let actual = match algo.to_lowercase().as_str() {
            "sha256" => format!("{:x}", sha256_hasher.finalize()),
            "sha1" => format!("{:x}", sha1_hasher.finalize()),
            "md5" => format!("{:x}", md5_hasher.finalize()),
            _ => String::new(),
        };

        if !actual.is_empty() {
            if actual == expected_clean {
                verified = true;
            } else {
                return Err(AurelisError::ChecksumMismatch {
                    expected: expected_clean,
                    actual,
                });
            }
        }
    }

    // Mark complete in database
    repo.complete_download(&record.id, verified).await?;

    // Record stats
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let _ = repo
        .record_daily_stats(&today, current_bytes as i64, 1, 0)
        .await;

    // Emit final progress payload
    if let Some(ref handle) = app {
        let final_payload = ProgressPayload {
            id: record.id.clone(),
            downloaded_bytes: current_bytes,
            total_bytes: Some(current_bytes),
            speed: 0,
            eta: Some(0),
            percent: 100.0,
        };
        let _ = handle.emit("download-progress", &final_payload);
        let _ = handle.emit("download-complete", &record.id);
    }

    Ok(())
}
