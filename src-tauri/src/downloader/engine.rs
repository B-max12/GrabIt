use super::chunk::{compute_file_checksum, probe_url, ChunkEngine, MIN_CHUNK_SIZE_FOR_PARALLEL};
use super::progress::{ProgressPayload, SpeedTracker};
use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use crate::filesystem::{
    ensure_sufficient_space, finalize_part_file, open_part_file_for_write, part_file_path,
};
use crate::network::create_range_header;
use crate::settings::AppSettings;
use futures_util::StreamExt;
use reqwest::header::CONTENT_LENGTH;
use reqwest::Client;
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
    per_download_rate: std::sync::Arc<std::sync::atomic::AtomicU64>,
) -> Result<()> {
    let limiter = super::throttle::TokenBucketLimiter::new({
        let dl_rate = per_download_rate.load(std::sync::atomic::Ordering::Relaxed);
        let eff = if dl_rate > 0 {
            dl_rate
        } else if settings.speed_limit_enabled {
            settings.speed_limit_bytes_per_sec
        } else {
            0
        };
        std::sync::Arc::new(std::sync::atomic::AtomicU64::new(eff))
    });
    // 0. Apply per-download browser headers (Cookie, Referer, User-Agent) if stored
    let extra_headers = repo.get_download_headers(&record.id).await;
    let client = if extra_headers.is_empty() {
        client
    } else {
        crate::network::build_client_with_headers(&settings, &extra_headers).unwrap_or(client)
    };

    // 1. Probe URL to check for Accept-Ranges support and Content-Length
    let probe = probe_url(&client, &record.url).await.unwrap_or(
        super::chunk::ProbeResult {
            supports_ranges: false,
            content_length: None,
            etag: None,
            last_modified: None,
        },
    );

    let effective_total_size = record
        .file_size
        .filter(|&s| s > 0)
        .map(|s| s as u64)
        .or(probe.content_length);

    let num_connections = record.connections.clamp(1, 32) as usize;

    // 2. If range requests are supported and size >= 2 MB, use parallel chunk engine
    if probe.supports_ranges {
        if let Some(total_size) = effective_total_size {
            if total_size >= MIN_CHUNK_SIZE_FOR_PARALLEL && num_connections > 1 {
                tracing::info!(
                    "Download {} starting parallel chunk engine (size: {} MB, connections: {})",
                    record.id,
                    total_size / (1024 * 1024),
                    num_connections
                );

                let _ = repo
                    .update_range_support(
                        &record.id,
                        true,
                        num_connections as i64,
                        Some(total_size as i64),
                    )
                    .await;

                let engine = ChunkEngine::new(
                    app.clone(),
                    client.clone(),
                    repo.clone(),
                    record.clone(),
                    settings.clone(),
                    cancel_token.clone(),
                    total_size,
                    num_connections,
                    limiter.clone(),
                );
                match engine.run().await {
                    Ok(()) => return Ok(()),
                    Err(GrabitError::Custom { ref code, .. })
                        if matches!(
                            code.as_str(),
                            "ERR_RANGE_IGNORED" | "ERR_HTTP_416" | "ERR_HTTP_429" | "ERR_HTTP_503"
                        ) =>
                    {
                        tracing::warn!(
                            "Download {} parallel range rejected ({}), falling back to single-stream",
                            record.id,
                            code
                        );
                        let _ = repo.delete_parts(&record.id).await;
                    }
                    Err(e) => return Err(e),
                }
            }
        }
    }

    // 3. Fall back to single-stream sequential download
    let _ = repo
        .update_range_support(
            &record.id,
            probe.supports_ranges,
            1,
            effective_total_size.map(|s| s as i64),
        )
        .await;

    execute_single_stream_download(
        app,
        client,
        repo,
        record,
        settings,
        cancel_token,
        effective_total_size,
        limiter,
    )
    .await
}

async fn execute_single_stream_download(
    app: Option<AppHandle>,
    client: Client,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
    known_total_size: Option<u64>,
    limiter: super::throttle::TokenBucketLimiter,
) -> Result<()> {
    let dest_path = Path::new(&record.destination);
    let part_path = part_file_path(dest_path);

    // Initial check for free space
    if let Some(total_size) = known_total_size {
        if total_size > 0 {
            ensure_sufficient_space(
                dest_path,
                total_size,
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
        return Err(GrabitError::Custom {
            code: format!("ERR_HTTP_{}", status.as_u16()),
            message: format!("HTTP status: {}", status),
        });
    }

    // If total file size was unknown, read Content-Length
    let total_bytes: Option<u64> = known_total_size.or_else(|| {
        res.headers()
            .get(CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok())
            .map(|len| current_bytes + len)
    });

    let mut stream = res.bytes_stream();
    let mut tracker = SpeedTracker::new(current_bytes);
    let mut last_progress_emit = std::time::Instant::now();
    let mut last_db_update = std::time::Instant::now();
    let mut write_buf: Vec<u8> = Vec::with_capacity(256 * 1024);

    while let Some(chunk_result) = stream.next().await {
        if cancel_token.is_cancelled() {
            if !write_buf.is_empty() {
                let _ = file.write_all(&write_buf).await;
                write_buf.clear();
            }
            let _ = file.flush().await;
            repo.update_download_status(&record.id, "paused").await?;
            return Err(GrabitError::Cancelled);
        }

        let chunk = chunk_result?;
        write_buf.extend_from_slice(&chunk);
        if write_buf.len() >= 256 * 1024 {
            file.write_all(&write_buf).await?;
            write_buf.clear();
        }

        current_bytes += chunk.len() as u64;
        let speed = tracker.update(current_bytes);
        let eta = tracker.calculate_eta(current_bytes, total_bytes);

        // Token bucket speed limiting
        limiter.throttle(chunk.len()).await;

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
                active_connections: 1,
                chunks: Vec::new(),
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

    if !write_buf.is_empty() {
        file.write_all(&write_buf).await?;
        write_buf.clear();
    }
    file.flush().await?;
    drop(file);

    // Finalize file: atomic rename from .grabit.part to final path
    finalize_part_file(&part_path, dest_path).await?;

    // Checksum verification
    let mut verified = false;
    if let (Some(algo), Some(expected)) = (
        record.checksum_algorithm.as_deref(),
        record.checksum_expected.as_deref(),
    ) {
        let expected_clean = expected.trim().to_lowercase();
        let actual = compute_file_checksum(dest_path, algo).await?;

        if !actual.is_empty() {
            if actual == expected_clean {
                verified = true;
            } else {
                return Err(GrabitError::ChecksumMismatch {
                    expected: expected_clean,
                    actual,
                });
            }
        }
    }

    // Mark complete in database
    repo.complete_download(&record.id, current_bytes, verified).await?;

    // Run post-download automation hooks (smart routing, auto-extract, scripts)
    crate::automation::executor::run_post_download_hooks(&app, &repo, &record, &settings).await;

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
            active_connections: 0,
            chunks: Vec::new(),
        };
        let _ = handle.emit("download-progress", &final_payload);
        let _ = handle.emit("download-complete", &record.id);
    }

    Ok(())
}
