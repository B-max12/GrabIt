use super::prealloc::preallocate_file;
use super::progress::{ChunkProgress, ProgressPayload, SpeedTracker};
use crate::database::models::{DownloadPartRecord, DownloadRecord};
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use crate::filesystem::{
    ensure_sufficient_space, finalize_part_file, part_file_path,
};
use crate::network::create_range_header;
use crate::settings::AppSettings;
use futures_util::StreamExt;
use md5::Md5;
use reqwest::header::{ACCEPT_RANGES, CONTENT_LENGTH, CONTENT_RANGE, ETAG, LAST_MODIFIED};
use reqwest::Client;
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::io::SeekFrom;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

pub const MIN_CHUNK_SIZE_FOR_PARALLEL: u64 = 256 * 1024; // 256 KB — split into parallel chunks early like IDM
pub const MIN_STEAL_SIZE: u64 = 512 * 1024; // 512 KB — split stragglers down to the last 512 KB
const WORKER_WRITE_BUFFER_BYTES: usize = 256 * 1024; // 256 KB write coalescing buffer
const MAX_CHUNK_RETRIES: u32 = 5;

#[derive(Debug, Clone)]
pub struct ProbeResult {
    pub supports_ranges: bool,
    pub content_length: Option<u64>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

pub async fn probe_url(client: &Client, url: &str) -> Result<ProbeResult> {
    // 1. First probe with a HEAD request
    if let Ok(res) = client.head(url).send().await {
        let status = res.status();
        if status.is_success() {
            let accept_ranges = res
                .headers()
                .get(ACCEPT_RANGES)
                .and_then(|v| v.to_str().ok())
                .map(|v| v.to_lowercase())
                .unwrap_or_default();

            let content_len = res
                .headers()
                .get(CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.parse::<u64>().ok());

            let etag = res
                .headers()
                .get(ETAG)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());

            let last_modified = res
                .headers()
                .get(LAST_MODIFIED)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());

            if accept_ranges.contains("bytes") {
                return Ok(ProbeResult {
                    supports_ranges: true,
                    content_length: content_len,
                    etag,
                    last_modified,
                });
            }
        }
    }

    // 2. Fallback: probe with a 1-byte GET Range request (bytes=0-0)
    let range_res = client
        .get(url)
        .header(reqwest::header::RANGE, "bytes=0-0")
        .send()
        .await;

    if let Ok(res) = range_res {
        let status = res.status();
        if status.as_u16() == 206 {
            let total_len = res
                .headers()
                .get(CONTENT_RANGE)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.split('/').last())
                .and_then(|v| v.parse::<u64>().ok())
                .or_else(|| {
                    res.headers()
                        .get(CONTENT_LENGTH)
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.parse::<u64>().ok())
                });

            let etag = res
                .headers()
                .get(ETAG)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());

            let last_modified = res
                .headers()
                .get(LAST_MODIFIED)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());

            return Ok(ProbeResult {
                supports_ranges: true,
                content_length: total_len,
                etag,
                last_modified,
            });
        }
    }

    Ok(ProbeResult {
        supports_ranges: false,
        content_length: None,
        etag: None,
        last_modified: None,
    })
}

#[derive(Debug, Clone)]
pub struct ChunkRange {
    pub id: String,
    pub index: usize,
    pub start_byte: u64,
    pub end_byte: u64,
    pub current_byte: u64,
    pub speed: u64,
    pub status: String,
    pub worker_id: Option<usize>,
}

impl ChunkRange {
    pub fn is_completed(&self) -> bool {
        self.current_byte > self.end_byte || self.status == "completed"
    }

    pub fn remaining_bytes(&self) -> u64 {
        if self.is_completed() {
            0
        } else {
            (self.end_byte + 1).saturating_sub(self.current_byte)
        }
    }
}

pub fn split_initial_ranges(total_size: u64, num_chunks: usize) -> Vec<(u64, u64)> {
    if total_size == 0 || num_chunks == 0 {
        return Vec::new();
    }
    let n = num_chunks.min(total_size as usize).max(1);
    let chunk_size = total_size / n as u64;
    let mut ranges = Vec::with_capacity(n);
    for i in 0..n {
        let start = i as u64 * chunk_size;
        let end = if i == n - 1 {
            total_size - 1
        } else {
            (i as u64 + 1) * chunk_size - 1
        };
        ranges.push((start, end));
    }
    ranges
}

pub struct SharedState {
    pub chunks: Vec<ChunkRange>,
    pub total_downloaded: u64,
}

impl SharedState {
    pub fn new(chunks: Vec<ChunkRange>) -> Self {
        let total = chunks
            .iter()
            .map(|c| c.current_byte.saturating_sub(c.start_byte))
            .sum();
        Self {
            chunks,
            total_downloaded: total,
        }
    }

    /// Finds a pending chunk or attempts to steal work from an active chunk
    pub fn acquire_or_steal_chunk(&mut self, worker_id: usize) -> Option<usize> {
        // First look for any pending chunk
        for (idx, chunk) in self.chunks.iter_mut().enumerate() {
            if chunk.status == "pending" && !chunk.is_completed() {
                chunk.status = "downloading".to_string();
                chunk.worker_id = Some(worker_id);
                return Some(idx);
            }
        }

        // Work stealing: find the active chunk with the most remaining bytes
        let mut best_idx = None;
        let mut max_remaining = 0u64;

        for (idx, chunk) in self.chunks.iter().enumerate() {
            if chunk.status == "downloading" {
                let rem = chunk.remaining_bytes();
                if rem > max_remaining {
                    max_remaining = rem;
                    best_idx = Some(idx);
                }
            }
        }

        if let Some(target_idx) = best_idx {
            if max_remaining >= MIN_STEAL_SIZE {
                let steal_amount = max_remaining / 2;
                let target = &mut self.chunks[target_idx];
                let old_end = target.end_byte;
                let new_start = old_end - steal_amount + 1;

                // Shrink target chunk's end boundary
                target.end_byte = new_start - 1;

                // Create new chunk for the stolen range
                let new_idx = self.chunks.len();
                let new_chunk = ChunkRange {
                    id: Uuid::new_v4().to_string(),
                    index: new_idx,
                    start_byte: new_start,
                    end_byte: old_end,
                    current_byte: new_start,
                    speed: 0,
                    status: "downloading".to_string(),
                    worker_id: Some(worker_id),
                };

                self.chunks.push(new_chunk);
                tracing::info!(
                    "Worker {} stole {} MB (bytes {}-{}) from chunk {}",
                    worker_id,
                    steal_amount / (1024 * 1024),
                    new_start,
                    old_end,
                    target_idx
                );
                return Some(new_idx);
            }
        }

        None
    }

    pub fn to_progress(&self) -> Vec<ChunkProgress> {
        self.chunks
            .iter()
            .map(|c| ChunkProgress {
                index: c.index,
                start_byte: c.start_byte,
                end_byte: c.end_byte,
                current_byte: c.current_byte,
                speed: c.speed,
                status: c.status.clone(),
            })
            .collect()
    }

    pub fn all_completed(&self) -> bool {
        self.chunks.iter().all(|c| c.is_completed())
    }
}

pub struct ChunkEngine {
    app: Option<AppHandle>,
    client: Client,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
    total_size: u64,
    workers: usize,
    rate_limiter: super::throttle::TokenBucketLimiter,
}

impl ChunkEngine {
    pub fn new(
        app: Option<AppHandle>,
        client: Client,
        repo: Repository,
        record: DownloadRecord,
        settings: AppSettings,
        cancel_token: CancellationToken,
        total_size: u64,
        workers: usize,
        rate_limiter: super::throttle::TokenBucketLimiter,
    ) -> Self {
        Self {
            app,
            client,
            repo,
            record,
            settings,
            cancel_token,
            total_size,
            workers: workers.clamp(1, 32),
            rate_limiter,
        }
    }

    pub async fn run(self) -> Result<()> {
        let dest_path = Path::new(&self.record.destination);
        let part_path = part_file_path(dest_path);

        // 1. Ensure sufficient disk space
        ensure_sufficient_space(
            dest_path,
            self.total_size,
            self.settings.disk_min_free_bytes,
        )?;

        // 2. Preallocate the .part file on disk
        preallocate_file(&part_path, self.total_size)?;

        // 3. Load or initialize chunk ranges
        let existing_parts = self.repo.get_parts(&self.record.id).await.unwrap_or_default();
        let chunks: Vec<ChunkRange> = if !existing_parts.is_empty() {
            tracing::info!(
                "Resuming download {} with {} existing parts",
                self.record.id,
                existing_parts.len()
            );
            existing_parts
                .into_iter()
                .map(|p| ChunkRange {
                    id: p.id,
                    index: p.part_index as usize,
                    start_byte: p.start_byte as u64,
                    end_byte: p.end_byte as u64,
                    current_byte: p.current_byte as u64,
                    speed: p.speed.unwrap_or(0) as u64,
                    status: if p.current_byte as u64 > p.end_byte as u64 {
                        "completed".to_string()
                    } else {
                        "pending".to_string()
                    },
                    worker_id: None,
                })
                .collect()
        } else {
            let split_ranges = split_initial_ranges(self.total_size, self.workers);
            let initial_chunks: Vec<ChunkRange> = split_ranges
                .into_iter()
                .enumerate()
                .map(|(i, (start, end))| ChunkRange {
                    id: Uuid::new_v4().to_string(),
                    index: i,
                    start_byte: start,
                    end_byte: end,
                    current_byte: start,
                    speed: 0,
                    status: "pending".to_string(),
                    worker_id: None,
                })
                .collect();

            // Persist initial parts into DB
            let part_records: Vec<DownloadPartRecord> = initial_chunks
                .iter()
                .map(|c| DownloadPartRecord {
                    id: c.id.clone(),
                    download_id: self.record.id.clone(),
                    part_index: c.index as i64,
                    start_byte: c.start_byte as i64,
                    end_byte: c.end_byte as i64,
                    current_byte: c.current_byte as i64,
                    status: c.status.clone(),
                    speed: Some(0),
                    worker_id: None,
                })
                .collect();
            let _ = self.repo.insert_parts(&part_records).await;
            initial_chunks
        };

        let shared_state = Arc::new(Mutex::new(SharedState::new(chunks)));
        let global_downloaded = Arc::new(AtomicU64::new(
            shared_state.lock().await.total_downloaded,
        ));
        let is_running = Arc::new(AtomicBool::new(true));

        // 4. Spawn background progress & DB persistence task
        let progress_state = Arc::clone(&shared_state);
        let progress_downloaded = Arc::clone(&global_downloaded);
        let progress_app = self.app.clone();
        let progress_repo = self.repo.clone();
        let progress_record_id = self.record.id.clone();
        let progress_cancel = self.cancel_token.clone();
        let progress_total_size = self.total_size;
        let _progress_workers = self.workers;
        let is_running_clone = Arc::clone(&is_running);

        let progress_handle = tokio::spawn(async move {
            let mut tracker = SpeedTracker::new(progress_downloaded.load(Ordering::Relaxed));
            let mut last_db_sync = std::time::Instant::now();

            while is_running_clone.load(Ordering::Relaxed) && !progress_cancel.is_cancelled() {
                tokio::time::sleep(Duration::from_millis(150)).await;

                let cur_bytes = progress_downloaded.load(Ordering::Relaxed);
                let speed = tracker.update(cur_bytes);
                let eta = tracker.calculate_eta(cur_bytes, Some(progress_total_size));
                let percent = if progress_total_size > 0 {
                    (cur_bytes as f64 / progress_total_size as f64) * 100.0
                } else {
                    0.0
                };

                let (chunk_payloads, active_workers) = {
                    let lock = progress_state.lock().await;
                    let active = lock
                        .chunks
                        .iter()
                        .filter(|c| c.status == "downloading")
                        .count() as u8;
                    (lock.to_progress(), active)
                };

                let payload = ProgressPayload {
                    id: progress_record_id.clone(),
                    downloaded_bytes: cur_bytes,
                    total_bytes: Some(progress_total_size),
                    speed,
                    eta,
                    percent,
                    active_connections: active_workers.max(1),
                    chunks: chunk_payloads,
                };

                if let Some(ref handle) = progress_app {
                    let _ = handle.emit("download-progress", &payload);
                }

                if last_db_sync.elapsed() >= Duration::from_millis(1500) {
                    let _ = progress_repo
                        .update_download_progress(
                            &progress_record_id,
                            cur_bytes as i64,
                            speed as i64,
                            eta.map(|v| v as i64),
                        )
                        .await;

                    // Sync parts to DB
                    let parts_to_sync: Vec<DownloadPartRecord> = {
                        let lock = progress_state.lock().await;
                        lock.chunks
                            .iter()
                            .map(|c| DownloadPartRecord {
                                id: c.id.clone(),
                                download_id: progress_record_id.clone(),
                                part_index: c.index as i64,
                                start_byte: c.start_byte as i64,
                                end_byte: c.end_byte as i64,
                                current_byte: c.current_byte as i64,
                                status: c.status.clone(),
                                speed: Some(c.speed as i64),
                                worker_id: c.worker_id.map(|w| w as i64),
                            })
                            .collect()
                    };
                    let _ = progress_repo.insert_parts(&parts_to_sync).await;
                    last_db_sync = std::time::Instant::now();
                }
            }
        });

        // 5. Spawn worker tasks
        let mut worker_handles = Vec::with_capacity(self.workers);
        for worker_id in 0..self.workers {
            let worker_state = Arc::clone(&shared_state);
            let worker_downloaded = Arc::clone(&global_downloaded);
            let worker_client = self.client.clone();
            let worker_url = self.record.url.clone();
            let worker_part_path = part_path.clone();
            let worker_cancel = self.cancel_token.clone();
            let worker_limiter = self.rate_limiter.clone();

            let handle = tokio::spawn(async move {
                Self::run_worker(
                    worker_id,
                    worker_state,
                    worker_downloaded,
                    worker_client,
                    worker_url,
                    worker_part_path,
                    worker_cancel,
                    worker_limiter,
                )
                .await
            });
            worker_handles.push(handle);
        }

        // Wait for all workers
        let mut any_error = None;
        for handle in worker_handles {
            match handle.await {
                Ok(Ok(())) => {}
                Ok(Err(e)) => {
                    tracing::error!("Worker error: {:?}", e);
                    any_error = Some(e);
                }
                Err(e) => {
                    tracing::error!("Worker join error: {:?}", e);
                    any_error = Some(GrabitError::Custom {
                        code: "ERR_WORKER_PANIC".to_string(),
                        message: e.to_string(),
                    });
                }
            }
        }

        // Stop progress monitor
        is_running.store(false, Ordering::Relaxed);
        let _ = progress_handle.await;

        // Persist final chunk states into DB
        {
            let lock = shared_state.lock().await;
            let final_parts: Vec<DownloadPartRecord> = lock
                .chunks
                .iter()
                .map(|c| DownloadPartRecord {
                    id: c.id.clone(),
                    download_id: self.record.id.clone(),
                    part_index: c.index as i64,
                    start_byte: c.start_byte as i64,
                    end_byte: c.end_byte as i64,
                    current_byte: c.current_byte as i64,
                    status: c.status.clone(),
                    speed: Some(0),
                    worker_id: c.worker_id.map(|w| w as i64),
                })
                .collect();
            let _ = self.repo.insert_parts(&final_parts).await;
        }

        if self.cancel_token.is_cancelled() {
            let _ = self.repo.update_download_status(&self.record.id, "paused").await;
            return Err(GrabitError::Cancelled);
        }

        if let Some(err) = any_error {
            return Err(err);
        }

        // Verify all chunks completed
        let all_done = shared_state.lock().await.all_completed();
        if !all_done {
            return Err(GrabitError::Custom {
                code: "ERR_INCOMPLETE".to_string(),
                message: "Download stopped before all chunks completed".to_string(),
            });
        }

        // 6. Finalize file: atomic rename .grabit.part -> destination
        finalize_part_file(&part_path, dest_path).await?;

        // 7. Checksum verification if requested
        let mut verified = false;
        if let (Some(algo), Some(expected)) = (
            self.record.checksum_algorithm.as_deref(),
            self.record.checksum_expected.as_deref(),
        ) {
            let expected_clean = expected.trim().to_lowercase();
            let actual = compute_file_checksum(dest_path, algo).await?;
            if actual == expected_clean {
                verified = true;
            } else {
                return Err(GrabitError::ChecksumMismatch {
                    expected: expected_clean,
                    actual,
                });
            }
        }

        // 8. Mark download complete in DB & record stats
        self.repo
            .complete_download(&self.record.id, self.total_size, verified)
            .await?;

        let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let _ = self
            .repo
            .record_daily_stats(&today, self.total_size as i64, 1, 0)
            .await;

        // Clean up parts table upon successful completion
        let _ = self.repo.delete_parts(&self.record.id).await;

        // 9. Emit final completion events
        if let Some(ref handle) = self.app {
            let final_payload = ProgressPayload {
                id: self.record.id.clone(),
                downloaded_bytes: self.total_size,
                total_bytes: Some(self.total_size),
                speed: 0,
                eta: Some(0),
                percent: 100.0,
                active_connections: 0,
                chunks: Vec::new(),
            };
            let _ = handle.emit("download-progress", &final_payload);
            let _ = handle.emit("download-complete", &self.record.id);
        }

        Ok(())
    }

    async fn run_worker(
        worker_id: usize,
        shared_state: Arc<Mutex<SharedState>>,
        global_downloaded: Arc<AtomicU64>,
        client: Client,
        url: String,
        part_path: PathBuf,
        cancel_token: CancellationToken,
        limiter: super::throttle::TokenBucketLimiter,
    ) -> Result<()> {
        let mut file = tokio::fs::OpenOptions::new()
            .write(true)
            .open(&part_path)
            .await?;

        loop {
            if cancel_token.is_cancelled() {
                break;
            }

            // Acquire or steal a chunk
            let chunk_idx = {
                let mut state = shared_state.lock().await;
                state.acquire_or_steal_chunk(worker_id)
            };

            let chunk_idx = match chunk_idx {
                Some(idx) => idx,
                None => {
                    // No more work available
                    break;
                }
            };

            let (_start_byte, mut end_byte, mut cur_pos) = {
                let state = shared_state.lock().await;
                let c = &state.chunks[chunk_idx];
                (c.start_byte, c.end_byte, c.current_byte)
            };

            if cur_pos > end_byte {
                let mut state = shared_state.lock().await;
                state.chunks[chunk_idx].status = "completed".to_string();
                continue;
            }

            let mut write_buf: Vec<u8> = Vec::with_capacity(WORKER_WRITE_BUFFER_BYTES);
            let mut buf_start_pos = cur_pos;
            let mut worker_tracker = SpeedTracker::new(cur_pos);
            let mut attempt: u32 = 0;

            loop {
                if cancel_token.is_cancelled() {
                    return Err(GrabitError::Cancelled);
                }

                // Refresh end_byte in case work-stealing shortened this chunk
                {
                    let state = shared_state.lock().await;
                    end_byte = state.chunks[chunk_idx].end_byte;
                }
                if cur_pos > end_byte {
                    break;
                }

                let headers = create_range_header(cur_pos, Some(end_byte));
                let res = match client.get(&url).headers(headers).send().await {
                    Ok(r) => r,
                    Err(e) => {
                        attempt += 1;
                        if attempt <= MAX_CHUNK_RETRIES && !cancel_token.is_cancelled() {
                            let wait_ms = (500u64 * (1u64 << (attempt - 1).min(4))).min(6000);
                            tracing::warn!(
                                "Worker {} chunk {} connect error ({}), retrying {}/{} in {}ms",
                                worker_id,
                                chunk_idx,
                                e,
                                attempt,
                                MAX_CHUNK_RETRIES,
                                wait_ms
                            );
                            tokio::time::sleep(Duration::from_millis(wait_ms)).await;
                            continue;
                        }
                        return Err(GrabitError::Network(e));
                    }
                };

                let status = res.status();
                let code = status.as_u16();
                if !status.is_success() && code != 206 {
                    let retriable = matches!(code, 408 | 429 | 500 | 502 | 503 | 504);
                    attempt += 1;
                    if retriable && attempt <= MAX_CHUNK_RETRIES && !cancel_token.is_cancelled() {
                        let wait_ms = (750u64 * (1u64 << (attempt - 1).min(4))).min(8000);
                        tracing::warn!(
                            "Worker {} chunk {} HTTP {}, retrying {}/{} in {}ms",
                            worker_id,
                            chunk_idx,
                            status,
                            attempt,
                            MAX_CHUNK_RETRIES,
                            wait_ms
                        );
                        tokio::time::sleep(Duration::from_millis(wait_ms)).await;
                        continue;
                    }
                    return Err(GrabitError::Custom {
                        code: format!("ERR_HTTP_{}", code),
                        message: format!("Worker {} HTTP status: {}", worker_id, status),
                    });
                }

                // If server ignored Range and returned 200 OK for a non-zero offset, fail so single-stream fallback handles it
                if code == 200 && cur_pos > 0 {
                    return Err(GrabitError::Custom {
                        code: "ERR_RANGE_IGNORED".to_string(),
                        message: "Server ignored Range header and returned full 200 response".to_string(),
                    });
                }

                let mut stream = res.bytes_stream();
                let mut stream_err: Option<reqwest::Error> = None;
                let mut last_steal_check = std::time::Instant::now();

                while let Some(chunk_res) = stream.next().await {
                    if cancel_token.is_cancelled() {
                        return Err(GrabitError::Cancelled);
                    }

                    let bytes = match chunk_res {
                        Ok(b) => b,
                        Err(e) => {
                            stream_err = Some(e);
                            break;
                        }
                    };
                    if bytes.is_empty() {
                        continue;
                    }

                    // Periodically check if end_byte was shortened dynamically via work stealing
                    if last_steal_check.elapsed() >= Duration::from_millis(80)
                        || cur_pos + bytes.len() as u64 > end_byte + 1
                    {
                        let state = shared_state.lock().await;
                        end_byte = state.chunks[chunk_idx].end_byte;
                        last_steal_check = std::time::Instant::now();
                    }

                    let bytes_to_write = if cur_pos + bytes.len() as u64 > end_byte + 1 {
                        let allowed = (end_byte + 1).saturating_sub(cur_pos) as usize;
                        &bytes[..allowed]
                    } else {
                        &bytes[..]
                    };

                    if !bytes_to_write.is_empty() {
                        if write_buf.is_empty() {
                            buf_start_pos = cur_pos;
                        }
                        write_buf.extend_from_slice(bytes_to_write);
                        let written_len = bytes_to_write.len() as u64;
                        cur_pos += written_len;
                        global_downloaded.fetch_add(written_len, Ordering::Relaxed);

                        // Coalesce disk writes into 256 KB bursts for IDM-grade throughput
                        if write_buf.len() >= WORKER_WRITE_BUFFER_BYTES || cur_pos > end_byte {
                            file.seek(SeekFrom::Start(buf_start_pos)).await?;
                            file.write_all(&write_buf).await?;
                            write_buf.clear();

                            let w_speed = worker_tracker.update(cur_pos);
                            let mut state = shared_state.lock().await;
                            state.chunks[chunk_idx].current_byte = cur_pos;
                            state.chunks[chunk_idx].speed = w_speed;
                            end_byte = state.chunks[chunk_idx].end_byte;
                        }

                        // Token bucket speed limit throttle
                        limiter.throttle(bytes_to_write.len()).await;
                    }

                    if cur_pos > end_byte {
                        break;
                    }
                }

                // Flush any remaining buffered bytes for this stream segment
                if !write_buf.is_empty() {
                    file.seek(SeekFrom::Start(buf_start_pos)).await?;
                    file.write_all(&write_buf).await?;
                    write_buf.clear();
                    let w_speed = worker_tracker.update(cur_pos);
                    let mut state = shared_state.lock().await;
                    state.chunks[chunk_idx].current_byte = cur_pos;
                    state.chunks[chunk_idx].speed = w_speed;
                    end_byte = state.chunks[chunk_idx].end_byte;
                }

                if cur_pos > end_byte {
                    break;
                }

                // Stream ended early or dropped: retry from exact cur_pos
                attempt += 1;
                if attempt <= MAX_CHUNK_RETRIES && !cancel_token.is_cancelled() {
                    let wait_ms = (500u64 * (1u64 << (attempt - 1).min(4))).min(6000);
                    tracing::warn!(
                        "Worker {} chunk {} interrupted at byte {} ({:?}), resuming {}/{} in {}ms",
                        worker_id,
                        chunk_idx,
                        cur_pos,
                        stream_err,
                        attempt,
                        MAX_CHUNK_RETRIES,
                        wait_ms
                    );
                    tokio::time::sleep(Duration::from_millis(wait_ms)).await;
                    continue;
                }

                if let Some(e) = stream_err {
                    return Err(GrabitError::Network(e));
                }
                break;
            }

            // Mark chunk completed
            {
                let mut state = shared_state.lock().await;
                if cur_pos > state.chunks[chunk_idx].end_byte {
                    state.chunks[chunk_idx].status = "completed".to_string();
                    state.chunks[chunk_idx].speed = 0;
                }
            }
        }

        file.flush().await?;
        Ok(())
    }
}

pub async fn compute_file_checksum(path: &Path, algo: &str) -> Result<String> {
    let mut file = tokio::fs::File::open(path).await?;
    let mut buffer = vec![0u8; 64 * 1024];

    match algo.to_lowercase().as_str() {
        "sha256" => {
            let mut hasher = Sha256::new();
            loop {
                let n = file.read(&mut buffer).await?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
            }
            Ok(format!("{:x}", hasher.finalize()))
        }
        "sha1" => {
            let mut hasher = Sha1::new();
            loop {
                let n = file.read(&mut buffer).await?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
            }
            Ok(format!("{:x}", hasher.finalize()))
        }
        "md5" => {
            let mut hasher = Md5::new();
            loop {
                let n = file.read(&mut buffer).await?;
                if n == 0 {
                    break;
                }
                hasher.update(&buffer[..n]);
            }
            Ok(format!("{:x}", hasher.finalize()))
        }
        _ => Ok(String::new()),
    }
}
