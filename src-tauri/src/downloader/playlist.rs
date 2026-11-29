use std::path::Path;
use std::time::Duration;
use futures_util::StreamExt;
use reqwest::Client;
use tauri::{AppHandle, Emitter};
use tokio::fs::{self, File, OpenOptions};
use tokio::io::AsyncWriteExt;
use tokio_util::sync::CancellationToken;

use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::downloader::progress::{ProgressPayload, SpeedTracker};
use crate::errors::{GrabitError, Result};
use crate::settings::AppSettings;

#[derive(Debug, Clone)]
pub struct PlanSegment {
    pub url: String,
    pub byte_range: Option<(u64, u64)>,
}

#[derive(Debug, Clone)]
pub struct SegmentPlan {
    pub init_url: Option<String>,
    pub segments: Vec<PlanSegment>,
}

pub async fn execute_playlist_download(
    app: Option<AppHandle>,
    client: Client,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
    plan: SegmentPlan,
) -> Result<()> {
    let dest_path = Path::new(&record.destination);
    let parts_dir = dest_path.with_extension("grabit.parts");
    fs::create_dir_all(&parts_dir).await?;

    let total_segments = plan.segments.len();
    let mut downloaded_bytes: u64 = 0;
    let mut tracker = SpeedTracker::new(0);
    let mut last_progress_emit = std::time::Instant::now();

    // 1. Download init segment if present
    if let Some(ref init_url) = plan.init_url {
        let init_part = parts_dir.join("init.part");
        if !init_part.exists() {
            download_single_segment(&client, init_url, &init_part, None, &cancel_token).await?;
        }
        if let Ok(meta) = fs::metadata(&init_part).await {
            downloaded_bytes += meta.len();
        }
    }

    // 2. Download segments sequentially or resumable
    for (idx, seg) in plan.segments.iter().enumerate() {
        if cancel_token.is_cancelled() {
            repo.update_download_status(&record.id, "paused").await?;
            return Err(GrabitError::Cancelled);
        }

        let seg_filename = format!("part-{:05}", idx);
        let final_part = parts_dir.join(&seg_filename);

        if final_part.exists() {
            if let Ok(meta) = fs::metadata(&final_part).await {
                downloaded_bytes += meta.len();
            }
            continue;
        }

        let tmp_part = parts_dir.join(format!("{}.tmp", seg_filename));
        let seg_bytes = download_single_segment(
            &client,
            &seg.url,
            &tmp_part,
            seg.byte_range,
            &cancel_token,
        )
        .await?;

        fs::rename(&tmp_part, &final_part).await?;
        downloaded_bytes += seg_bytes;

        let speed = tracker.update(downloaded_bytes);
        let percent = if total_segments > 0 {
            ((idx + 1) as f64 / total_segments as f64) * 100.0
        } else {
            0.0
        };

        if last_progress_emit.elapsed() >= Duration::from_millis(150) {
            if let Some(ref handle) = app {
                let payload = ProgressPayload {
                    id: record.id.clone(),
                    downloaded_bytes,
                    total_bytes: None,
                    speed,
                    eta: None,
                    percent,
                    active_connections: 1,
                    chunks: Vec::new(),
                };
                let _ = handle.emit("download-progress", &payload);
            }
            let _ = repo
                .update_download_progress(&record.id, downloaded_bytes as i64, speed as i64, None)
                .await;
            last_progress_emit = std::time::Instant::now();
        }

        // Apply speed limit throttling if configured
        if settings.speed_limit_enabled && settings.speed_limit_bytes_per_sec > 0 {
            if speed > settings.speed_limit_bytes_per_sec {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        }
    }

    // 3. Merge all parts into final destination
    repo.update_download_status(&record.id, "merging").await?;
    if let Some(ref handle) = app {
        let _ = handle.emit("download-status-change", serde_json::json!({ "id": &record.id, "status": "merging" }));
    }

    merge_playlist_parts(&parts_dir, dest_path, plan.init_url.is_some(), total_segments).await?;

    // 4. Cleanup parts directory
    let _ = fs::remove_dir_all(&parts_dir).await;

    // 5. Finalize in repository
    repo.complete_download(&record.id, downloaded_bytes, false).await?;

    // Record stats
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let _ = repo
        .record_daily_stats(&today, downloaded_bytes as i64, 1, 0)
        .await;

    if let Some(ref handle) = app {
        let final_payload = ProgressPayload {
            id: record.id.clone(),
            downloaded_bytes,
            total_bytes: Some(downloaded_bytes),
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

async fn download_single_segment(
    client: &Client,
    url: &str,
    target_path: &Path,
    range: Option<(u64, u64)>,
    cancel_token: &CancellationToken,
) -> Result<u64> {
    let mut req = client.get(url);
    if let Some((start, end)) = range {
        req = req.header("range", format!("bytes={}-{}", start, end));
    }

    let res = req.send().await?;
    let mut stream = res.bytes_stream();

    let mut file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(target_path)
        .await?;

    let mut written = 0u64;
    while let Some(chunk_res) = stream.next().await {
        if cancel_token.is_cancelled() {
            return Err(GrabitError::Cancelled);
        }
        let chunk = chunk_res?;
        file.write_all(&chunk).await?;
        written += chunk.len() as u64;
    }
    file.flush().await?;
    Ok(written)
}

async fn merge_playlist_parts(
    parts_dir: &Path,
    dest_path: &Path,
    has_init: bool,
    total_segments: usize,
) -> Result<()> {
    if let Some(parent) = dest_path.parent() {
        fs::create_dir_all(parent).await?;
    }

    let mut out_file = File::create(dest_path).await?;

    if has_init {
        let init_part = parts_dir.join("init.part");
        if init_part.exists() {
            let data = fs::read(&init_part).await?;
            out_file.write_all(&data).await?;
        }
    }

    for idx in 0..total_segments {
        let seg_path = parts_dir.join(format!("part-{:05}", idx));
        if seg_path.exists() {
            let data = fs::read(&seg_path).await?;
            out_file.write_all(&data).await?;
        }
    }

    out_file.flush().await?;
    Ok(())
}
