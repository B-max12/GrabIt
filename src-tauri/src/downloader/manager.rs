use super::engine::execute_download;
use super::retry::{calculate_backoff_delay, is_retriable_error};
use super::task::ActiveTask;
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use crate::filesystem::part_file_path;
use crate::network::build_client;
use crate::settings::SettingsManager;
use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::sync::{RwLock, Semaphore};

#[derive(Clone)]
pub struct DownloadManager {
    app: Option<AppHandle>,
    repo: Repository,
    settings_mgr: SettingsManager,
    tasks: Arc<RwLock<HashMap<String, ActiveTask>>>,
    semaphore: Arc<Semaphore>,
    logical_max: Arc<AtomicUsize>,
    global_rate_bps: Arc<AtomicU64>,
}

impl DownloadManager {
    pub fn new(
        app: Option<AppHandle>,
        repo: Repository,
        settings_mgr: SettingsManager,
        max_concurrent: usize,
    ) -> Self {
        let max = max_concurrent.max(1);
        Self {
            app,
            repo,
            settings_mgr,
            tasks: Arc::new(RwLock::new(HashMap::new())),
            semaphore: Arc::new(Semaphore::new(max)),
            logical_max: Arc::new(AtomicUsize::new(max)),
            global_rate_bps: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn set_global_rate(&self, rate_bps: u64) {
        self.global_rate_bps.store(rate_bps, Ordering::SeqCst);
    }

    pub fn set_max_concurrent(&self, new_max: usize) {
        let new_max = new_max.max(1);
        let old = self.logical_max.swap(new_max, Ordering::SeqCst);
        if new_max > old {
            self.semaphore.add_permits(new_max - old);
        } else if new_max < old {
            let delta = old - new_max;
            let slots = self.semaphore.clone();
            tokio::spawn(async move {
                if let Ok(permit) = slots.acquire_many(delta as u32).await {
                    std::mem::forget(permit);
                }
            });
        }
    }

    pub async fn wait_stopped(&self, id: &str, timeout: Duration) -> bool {
        let deadline = tokio::time::Instant::now() + timeout;
        loop {
            let stopped = {
                let tasks_lock = self.tasks.read().await;
                !tasks_lock.contains_key(id)
            };
            if stopped {
                return true;
            }
            if tokio::time::Instant::now() >= deadline {
                return false;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }

    pub async fn aggregate(&self) -> (usize, u64) {
        let tasks_lock = self.tasks.read().await;
        let count = tasks_lock.len();
        // Sum current active download speeds
        let active_downloads = self.repo.list_downloads(Some("downloading")).await.unwrap_or_default();
        let total_speed: u64 = active_downloads.iter().map(|d| d.speed.max(0) as u64).sum();
        (count, total_speed)
    }

    pub async fn pause_all(&self) {
        let ids: Vec<String> = {
            let tasks_lock = self.tasks.read().await;
            tasks_lock.keys().cloned().collect()
        };
        for id in ids {
            let _ = self.pause_download(&id).await;
        }
    }

    pub async fn resume_all(&self) {
        let paused = self.repo.list_downloads(Some("paused")).await.unwrap_or_default();
        for d in paused {
            let _ = self.start_download(&d.id).await;
        }
    }

    pub async fn start_download(&self, id: &str) -> Result<()> {
        let record = self.repo.get_download(id).await?;
        let settings = self.settings_mgr.get().await;

        let initial_limit = record.speed_limit_bytes.unwrap_or(0).max(0) as u64;
        let task = ActiveTask::new(id.to_string(), initial_limit);
        {
            let mut tasks_lock = self.tasks.write().await;
            tasks_lock.insert(id.to_string(), task.clone());
        }

        self.repo.update_download_status(id, "downloading").await?;

        let mgr = self.clone();
        let download_id = id.to_string();

        tokio::spawn(async move {
            let mut current_retries = record.retries;

            loop {
                if task.cancel_token.is_cancelled() {
                    break;
                }

                let permit = match mgr.semaphore.acquire().await {
                    Ok(p) => p,
                    Err(_) => break,
                };

                let _ = mgr.repo.update_download_status(&download_id, "downloading").await;

                let lower_url = record.url.to_lowercase();
                let is_scribd = record.url.starts_with("scribd://")
                    || (record.url.contains("scribd.com/")
                        && (record.url.contains("/document/")
                            || record.url.contains("/doc/")
                            || record.url.contains("/presentation/")
                            || record.url.contains("/read/")));
                let is_hls = record.url.starts_with("hls://")
                    || lower_url
                        .split('?')
                        .next()
                        .map(|p| p.ends_with(".m3u8"))
                        .unwrap_or(false);
                let is_media = !is_hls
                    && (record.url.starts_with("ytdlp://")
                        || crate::resolver::media::is_supported_url(&record.url));

                let is_aria2 = settings.aria2_enabled && !is_scribd && !is_hls && !is_media;
                let aria2_bin = if is_aria2 {
                    super::aria2c::find_aria2c(None)
                } else {
                    None
                };

                let res = if is_scribd {
                    super::scribd::execute_scribd_download(
                        mgr.app.clone(),
                        mgr.repo.clone(),
                        record.clone(),
                        task.cancel_token.clone(),
                    )
                    .await
                } else if is_hls {
                    super::hls::execute_hls_download(
                        mgr.app.clone(),
                        mgr.repo.clone(),
                        record.clone(),
                        settings.clone(),
                        task.cancel_token.clone(),
                    )
                    .await
                } else if is_media {
                    super::ytdlp::execute_ytdlp_download(
                        mgr.app.clone(),
                        mgr.repo.clone(),
                        record.clone(),
                        task.cancel_token.clone(),
                    )
                    .await
                } else if let Some(bin) = aria2_bin {
                    super::aria2c::execute_aria2c_download(
                        mgr.app.clone(),
                        mgr.repo.clone(),
                        record.clone(),
                        settings.clone(),
                        task.cancel_token.clone(),
                        bin,
                    )
                    .await
                } else {
                    let extra_headers = mgr.repo.get_download_headers(&download_id).await;
                    let client = match crate::network::build_client_with_headers(&settings, &extra_headers) {
                        Ok(c) => c,
                        Err(_) => match build_client(&settings) {
                            Ok(c) => c,
                            Err(err) => {
                                let _ = mgr
                                    .repo
                                    .update_download_error(&download_id, err.code(), &err.to_string())
                                    .await;
                                drop(permit);
                                break;
                            }
                        },
                    };

                    execute_download(
                        mgr.app.clone(),
                        client,
                        mgr.repo.clone(),
                        record.clone(),
                        settings.clone(),
                        task.cancel_token.clone(),
                        task.speed_limit_bps.clone(),
                    )
                    .await
                };

                match res {
                    Ok(()) => {
                        drop(permit);
                        break;
                    }
                    Err(err) => {
                        if matches!(err, GrabitError::Cancelled) || task.cancel_token.is_cancelled() {
                            drop(permit);
                            break;
                        }

                        let can_retry = is_retriable_error(&err) && (current_retries < record.max_retries);
                        if can_retry {
                            current_retries += 1;
                            let delay_sec = calculate_backoff_delay(current_retries as u32, settings.retry_delay_sec);
                            tracing::warn!(
                                "Download {} transient error ({:?}), retrying in {}s (attempt {}/{})",
                                download_id,
                                err,
                                delay_sec,
                                current_retries,
                                record.max_retries
                            );

                            let _ = mgr.repo.update_download_status(&download_id, "retrying").await;
                            let _ = sqlx::query("UPDATE downloads SET retries = ?2 WHERE id = ?1")
                                .bind(&download_id)
                                .bind(current_retries)
                                .execute(mgr.repo.pool())
                                .await;

                            if let Some(ref app_handle) = mgr.app {
                                use tauri::Emitter;
                                let _ = app_handle.emit(
                                    "download-status-change",
                                    serde_json::json!({
                                        "id": download_id,
                                        "status": "retrying",
                                        "retryInSec": delay_sec,
                                        "attempt": current_retries,
                                        "maxRetries": record.max_retries,
                                    }),
                                );
                            }

                            drop(permit);

                            tokio::select! {
                                _ = task.cancel_token.cancelled() => {
                                    break;
                                }
                                _ = tokio::time::sleep(Duration::from_secs(delay_sec)) => {
                                    if task.cancel_token.is_cancelled() {
                                        break;
                                    }
                                }
                            }
                        } else {
                            tracing::error!("Download error {}: {:?}", download_id, err);
                            let _ = mgr
                                .repo
                                .update_download_error(&download_id, err.code(), &err.to_string())
                                .await;
                            drop(permit);
                            break;
                        }
                    }
                }
            }

            {
                let mut tasks_lock = mgr.tasks.write().await;
                tasks_lock.remove(&download_id);
            }
        });

        Ok(())
    }

    pub async fn set_download_speed_limit(&self, id: &str, limit_bytes: Option<u64>) -> Result<()> {
        {
            let tasks_lock = self.tasks.read().await;
            if let Some(task) = tasks_lock.get(id) {
                task.set_speed_limit(limit_bytes.unwrap_or(0));
            }
        }
        self.repo.update_download_speed_limit(id, limit_bytes.map(|b| b as i64)).await?;
        Ok(())
    }

    pub async fn pause_download(&self, id: &str) -> Result<()> {
        let task_opt = {
            let tasks_lock = self.tasks.read().await;
            tasks_lock.get(id).cloned()
        };

        if let Some(task) = task_opt {
            task.cancel();
        }

        self.repo.update_download_status(id, "paused").await?;
        Ok(())
    }

    pub async fn resume_download(&self, id: &str) -> Result<()> {
        self.start_download(id).await
    }

    pub async fn cancel_download(&self, id: &str) -> Result<()> {
        self.pause_download(id).await?;
        self.repo.update_download_status(id, "cancelled").await?;
        Ok(())
    }

    pub async fn remove_download(&self, id: &str, delete_file: bool) -> Result<()> {
        let record = self.repo.get_download(id).await?;
        let _ = self.cancel_download(id).await;

        if delete_file {
            let dest = Path::new(&record.destination);
            let part = part_file_path(dest);
            let _ = tokio::fs::remove_file(dest).await;
            let _ = tokio::fs::remove_file(part).await;
        }

        self.repo.delete_download(id).await?;
        Ok(())
    }
}
