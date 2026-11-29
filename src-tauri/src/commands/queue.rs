use serde::Serialize;
use tauri::State;

use crate::database::repository::queues_repo;
use crate::database::Database;
use crate::errors::GrabitError;
use crate::queue::manager::QueueManager;
use crate::queue::priority::QueuePriority;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueItemDto {
    pub item_id: String,
    pub download_id: String,
    pub position: i64,
    pub priority: String,
    pub filename: String,
    pub total_bytes: Option<i64>,
    pub status: String,
}

use crate::queue::timetable::ScheduleGrid;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueStateDto {
    pub status: String,
    pub max_concurrent: i64,
    pub scheduled_start_at: Option<String>,
    pub scheduled_stop_at: Option<String>,
    pub schedule_grid: Option<ScheduleGrid>,
    pub alt_speed_limit_bytes: u64,
    pub items: Vec<QueueItemDto>,
}

#[tauri::command]
pub async fn list_queue(db: State<'_, Database>) -> Result<QueueStateDto, GrabitError> {
    let queue = queues_repo::default_queue(db.pool())
        .await?
        .ok_or_else(|| GrabitError::NotFound("Main queue".into()))?;
    let items = queues_repo::list_items(db.pool(), &queue.id).await?;
    let schedule_grid = queue
        .schedule_grid
        .as_deref()
        .and_then(|raw| serde_json::from_str::<ScheduleGrid>(raw).ok());

    Ok(QueueStateDto {
        status: queue.status,
        max_concurrent: queue.max_concurrent_downloads,
        scheduled_start_at: queue.scheduled_start_at,
        scheduled_stop_at: queue.scheduled_stop_at,
        schedule_grid,
        alt_speed_limit_bytes: queue.alt_speed_limit_bytes.unwrap_or(0).max(0) as u64,
        items: items
            .into_iter()
            .map(|i| QueueItemDto {
                item_id: i.id,
                download_id: i.download_id,
                position: i.position,
                priority: i.priority,
                filename: i.filename,
                total_bytes: i.total_bytes,
                status: i.status,
            })
            .collect(),
    })
}

#[tauri::command]
pub async fn reorder_queue(
    queue: State<'_, QueueManager>,
    ordered_download_ids: Vec<String>,
) -> Result<(), GrabitError> {
    queue.reorder(&ordered_download_ids).await
}

#[tauri::command]
pub async fn set_queue_item_priority(
    queue: State<'_, QueueManager>,
    download_id: String,
    priority: String,
) -> Result<(), GrabitError> {
    let p = QueuePriority::parse(&priority).ok_or_else(|| {
        GrabitError::SettingsInvalid(format!("Invalid priority '{}'", priority))
    })?;
    queue.set_item_priority(&download_id, p).await
}

#[tauri::command]
pub async fn remove_from_queue(
    queue: State<'_, QueueManager>,
    download_id: String,
) -> Result<(), GrabitError> {
    queue.remove(&download_id).await
}

#[tauri::command]
pub async fn move_to_queue(
    queue: State<'_, QueueManager>,
    download_id: String,
) -> Result<(), GrabitError> {
    queue.move_to_queue(&download_id).await
}

#[tauri::command]
pub async fn pause_queue(queue: State<'_, QueueManager>) -> Result<(), GrabitError> {
    queue.pause().await
}

#[tauri::command]
pub async fn start_queue(queue: State<'_, QueueManager>) -> Result<(), GrabitError> {
    queue.start().await
}

#[tauri::command]
pub async fn set_queue_schedule(
    queue: State<'_, QueueManager>,
    start: Option<String>,
    stop: Option<String>,
) -> Result<(), GrabitError> {
    queue.set_schedule(start, stop).await
}

#[tauri::command]
pub async fn set_schedule_grid(
    queue: State<'_, QueueManager>,
    grid: Option<ScheduleGrid>,
) -> Result<(), GrabitError> {
    queue.set_schedule_grid(grid).await
}

#[tauri::command]
pub async fn get_schedule_grid(
    queue: State<'_, QueueManager>,
) -> Result<Option<ScheduleGrid>, GrabitError> {
    queue.get_schedule_grid().await
}

#[tauri::command]
pub async fn set_alt_speed_limit(
    queue: State<'_, QueueManager>,
    limit_bytes: u64,
) -> Result<(), GrabitError> {
    queue.set_alt_speed_limit(limit_bytes).await
}

#[tauri::command]
pub async fn get_alt_speed_limit(
    queue: State<'_, QueueManager>,
) -> Result<u64, GrabitError> {
    queue.get_alt_speed_limit().await
}
