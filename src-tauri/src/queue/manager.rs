use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use chrono::{Local, Timelike};
use sqlx::SqlitePool;
use tokio::sync::Notify;

use crate::database::repository::{downloads_repo, queues_repo};
use crate::database::Database;
use crate::downloader::DownloadManager;
use crate::errors::{GrabitError, Result};
use super::priority::QueuePriority;

/// Notifies the webview that queue state changed ("queue:update").
pub type QueueEmitter = Arc<dyn Fn() + Send + Sync>;

/// Fires the queue-completed notification.
pub type QueueNotifier = Arc<dyn Fn() + Send + Sync>;

pub(crate) struct QueueInner {
    pub(crate) pool: SqlitePool,
    pub(crate) engine: DownloadManager,
    pub(crate) emit: QueueEmitter,
    pub(crate) on_queue_completed: QueueNotifier,
    pub(crate) wake: Arc<Notify>,
    pub(crate) launch_lock: tokio::sync::Mutex<()>,
    pub(crate) had_active: AtomicBool,
}

#[derive(Clone)]
pub struct QueueManager {
    inner: Arc<QueueInner>,
}

pub fn parse_hhmm(s: &str) -> Option<(u32, u32)> {
    let parts: Vec<&str> = s.split(':').collect();
    if parts.len() != 2 {
        return None;
    }
    let h: u32 = parts[0].parse().ok()?;
    let m: u32 = parts[1].parse().ok()?;
    if h < 24 && m < 60 {
        Some((h, m))
    } else {
        None
    }
}

pub fn in_window(current: (u32, u32), start: (u32, u32), stop: (u32, u32)) -> bool {
    let c = current.0 * 60 + current.1;
    let s = start.0 * 60 + start.1;
    let e = stop.0 * 60 + stop.1;

    if s < e {
        // Normal window: e.g. 02:00 to 08:00
        c >= s && c < e
    } else if s > e {
        // Midnight-crossing window: e.g. 22:00 to 06:00
        c >= s || c < e
    } else {
        false
    }
}

impl QueueManager {
    pub fn new(
        db: &Database,
        engine: DownloadManager,
        wake: Arc<Notify>,
        emit: QueueEmitter,
        on_queue_completed: QueueNotifier,
    ) -> Self {
        let inner = Arc::new(QueueInner {
            pool: db.pool().clone(),
            engine,
            emit,
            on_queue_completed,
            wake,
            launch_lock: tokio::sync::Mutex::new(()),
            had_active: AtomicBool::new(false),
        });

        super::scheduler::spawn(inner.clone());

        Self { inner }
    }

    pub fn shared(&self) -> Self {
        self.clone()
    }

    pub async fn enqueue(&self, download_id: &str, priority: QueuePriority) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::enqueue(
            &self.inner.pool,
            &queue.id,
            download_id,
            priority.as_str(),
        )
        .await?;

        downloads_repo::mark_queued(&self.inner.pool, download_id).await?;

        (self.inner.emit)();
        self.inner.wake.notify_one();
        Ok(())
    }

    pub async fn reorder(&self, ordered_download_ids: &[String]) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::reorder(&self.inner.pool, &queue.id, ordered_download_ids).await?;
        (self.inner.emit)();
        Ok(())
    }

    pub async fn set_item_priority(
        &self,
        download_id: &str,
        priority: QueuePriority,
    ) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::set_item_priority_by_download(
            &self.inner.pool,
            &queue.id,
            download_id,
            priority.as_str(),
        )
        .await?;

        (self.inner.emit)();
        self.inner.wake.notify_one();
        Ok(())
    }

    pub async fn remove(&self, download_id: &str) -> Result<()> {
        queues_repo::dequeue_by_download(&self.inner.pool, download_id).await?;
        (self.inner.emit)();
        Ok(())
    }

    pub async fn move_to_queue(&self, download_id: &str) -> Result<()> {
        let _ = self.inner.engine.pause_download(download_id).await;
        self.enqueue(download_id, QueuePriority::Normal).await?;
        Ok(())
    }

    pub async fn pause(&self) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::set_status(&self.inner.pool, &queue.id, "paused").await?;
        (self.inner.emit)();
        Ok(())
    }

    pub async fn start(&self) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::set_status(&self.inner.pool, &queue.id, "running").await?;
        (self.inner.emit)();
        self.inner.wake.notify_one();
        Ok(())
    }

    pub async fn set_schedule(
        &self,
        start: Option<String>,
        stop: Option<String>,
    ) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        if let (Some(ref s), Some(ref e)) = (&start, &stop) {
            let start_ok = parse_hhmm(s).is_some();
            let stop_ok = parse_hhmm(e).is_some();
            if !start_ok || !stop_ok || s == e {
                return Err(GrabitError::SettingsInvalid(
                    "Invalid schedule window. Provide valid distinct HH:MM times.".into(),
                ));
            }
        } else if start.is_some() || stop.is_some() {
            return Err(GrabitError::SettingsInvalid(
                "Both start and stop times must be provided, or both cleared.".into(),
            ));
        }

        queues_repo::set_schedule(
            &self.inner.pool,
            &queue.id,
            start.as_deref(),
            stop.as_deref(),
        )
        .await?;

        (self.inner.emit)();
        self.inner.wake.notify_one();
        Ok(())
    }

    pub async fn set_schedule_grid(&self, grid: Option<super::timetable::ScheduleGrid>) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        let grid_json = match grid {
            Some(ref g) => Some(serde_json::to_string(g)?),
            None => None,
        };

        queues_repo::set_schedule_grid(
            &self.inner.pool,
            &queue.id,
            grid_json.as_deref(),
        )
        .await?;

        (self.inner.emit)();
        self.inner.wake.notify_one();
        Ok(())
    }

    pub async fn get_schedule_grid(&self) -> Result<Option<super::timetable::ScheduleGrid>> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        match queue.schedule_grid {
            Some(raw) => Ok(serde_json::from_str(&raw).ok()),
            None => Ok(None),
        }
    }

    pub async fn set_alt_speed_limit(&self, limit_bytes: u64) -> Result<()> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        queues_repo::set_alt_speed_limit(&self.inner.pool, &queue.id, limit_bytes as i64).await?;
        (self.inner.emit)();
        Ok(())
    }

    pub async fn get_alt_speed_limit(&self) -> Result<u64> {
        let queue = queues_repo::default_queue(&self.inner.pool)
            .await?
            .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;

        Ok(queue.alt_speed_limit_bytes.unwrap_or(0).max(0) as u64)
    }

    pub async fn apply_concurrency(&self, max_concurrent: u32) {
        let max = (max_concurrent as i64).max(1);
        if let Ok(Some(queue)) = queues_repo::default_queue(&self.inner.pool).await {
            let _ = queues_repo::set_max_concurrent(&self.inner.pool, &queue.id, max).await;
        }
        self.inner.engine.set_max_concurrent(max_concurrent as usize);
        self.inner.wake.notify_one();
    }

    pub async fn launch(&self, download_id: &str, _speed_limit_kb_s: Option<u64>) -> Result<()> {
        launch_internal(&self.inner, download_id).await
    }
}

async fn launch_internal(inner: &QueueInner, download_id: &str) -> Result<()> {
    let _guard = inner.launch_lock.lock().await;

    // Stop live task if exists & wait stopped
    let _ = inner.engine.pause_download(download_id).await;
    let _ = inner.engine.wait_stopped(download_id, Duration::from_secs(3)).await;

    // Dequeue
    queues_repo::dequeue_by_download(&inner.pool, download_id).await?;

    let row = downloads_repo::get(&inner.pool, download_id)
        .await?
        .ok_or_else(|| GrabitError::NotFound(format!("Download {}", download_id)))?;

    let dir = PathBuf::from(&row.destination);
    if dir.as_os_str().is_empty() {
        return Err(GrabitError::InvalidFilename(
            "The stored destination folder is not valid.".into(),
        ));
    }

    // Start download via engine
    inner.engine.start_download(download_id).await?;
    (inner.emit)();
    Ok(())
}

pub(crate) async fn tick(inner: &QueueInner) -> Result<()> {
    let queue = match queues_repo::default_queue(&inner.pool).await? {
        Some(q) => q,
        None => return Ok(()),
    };

    if queue.status != "running" {
        return Ok(());
    }

    // Check 24/7 visual schedule grid if configured
    if let Some(ref grid_str) = queue.schedule_grid {
        if let Ok(grid) = serde_json::from_str::<super::timetable::ScheduleGrid>(grid_str) {
            match grid.current_mode() {
                super::timetable::ScheduleMode::Paused => {
                    return Ok(());
                }
                super::timetable::ScheduleMode::Limited | super::timetable::ScheduleMode::Full => {}
            }
        }
    }

    // Check time-window schedule if configured
    if let (Some(ref start_str), Some(ref stop_str)) = (
        &queue.scheduled_start_at,
        &queue.scheduled_stop_at,
    ) {
        if let (Some(start_time), Some(stop_time)) = (
            parse_hhmm(start_str),
            parse_hhmm(stop_str),
        ) {
            let now = Local::now();
            let current = (now.hour(), now.minute());
            if !in_window(current, start_time, stop_time) {
                return Ok(());
            }
        }
    }

    let active_count = queues_repo::count_active(&inner.pool).await?;
    if active_count > 0 {
        inner.had_active.store(true, Ordering::SeqCst);
    }

    let max_concurrent = queue.max_concurrent_downloads.max(1);
    let slots_available = max_concurrent.saturating_sub(active_count) as usize;

    let queued_ids = queues_repo::list_queued_ids(&inner.pool, &queue.id).await?;

    if queued_ids.is_empty() && active_count == 0 {
        if inner.had_active.swap(false, Ordering::SeqCst) {
            (inner.on_queue_completed)();
        }
        return Ok(());
    }

    if slots_available == 0 {
        return Ok(());
    }

    for id in queued_ids.into_iter().take(slots_available) {
        if let Err(err) = launch_internal(inner, &id).await {
            tracing::warn!(target: "grabit::queue", %err, id = %id, "failed to launch queued download");
        }
    }

    Ok(())
}
