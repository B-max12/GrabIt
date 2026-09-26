use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::downloader::DownloadManager;
use crate::errors::Result;
use crate::filesystem::{ensure_directory_exists, resolve_download_directory, resolve_unique_path, sanitize_filename};
use crate::network::validate_download_url;
use crate::settings::SettingsManager;
use serde::Deserialize;
use std::path::PathBuf;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddDownloadPayload {
    pub url: String,
    pub filename: Option<String>,
    pub destination: Option<String>,
    pub category: Option<String>,
    pub checksum_algorithm: Option<String>,
    pub checksum_expected: Option<String>,
    pub auto_start: Option<bool>,
}

#[tauri::command]
pub async fn list_downloads(
    status: Option<String>,
    repo: State<'_, Repository>,
) -> Result<Vec<DownloadRecord>> {
    repo.list_downloads(status.as_deref()).await
}

#[tauri::command]
pub async fn get_download(
    id: String,
    repo: State<'_, Repository>,
) -> Result<DownloadRecord> {
    repo.get_download(&id).await
}

#[tauri::command]
pub async fn add_download(
    payload: AddDownloadPayload,
    repo: State<'_, Repository>,
    settings_mgr: State<'_, SettingsManager>,
    manager: State<'_, DownloadManager>,
) -> Result<DownloadRecord> {
    let parsed_url = validate_download_url(&payload.url)?;
    let settings = settings_mgr.get().await;

    // Determine filename
    let raw_name = match payload.filename {
        Some(name) if !name.trim().is_empty() => name,
        _ => parsed_url
            .path_segments()
            .and_then(|mut segs| segs.next_back())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("download")
            .to_string(),
    };
    let clean_name = sanitize_filename(&raw_name);

    // Determine target directory
    let target_dir = match payload.destination {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };
    ensure_directory_exists(&target_dir)?;

    let final_dest = resolve_unique_path(&target_dir, &clean_name);
    let final_filename = final_dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean_name)
        .to_string();

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp();
    let should_auto_start = payload.auto_start.unwrap_or(true);
    let initial_status = if should_auto_start { "queued" } else { "paused" };

    let record = DownloadRecord {
        id: id.clone(),
        url: payload.url,
        filename: final_filename,
        destination: final_dest.to_string_lossy().to_string(),
        file_size: None,
        downloaded_bytes: 0,
        status: initial_status.to_string(),
        category: payload.category.unwrap_or_else(|| "other".to_string()),
        mime_type: None,
        etag: None,
        last_modified: None,
        error_message: None,
        error_code: None,
        retries: 0,
        max_retries: settings.max_retries as i64,
        connections: 4,
        speed: 0,
        eta: None,
        checksum_algorithm: payload.checksum_algorithm,
        checksum_expected: payload.checksum_expected,
        checksum_verified: 0,
        created_at: now,
        updated_at: now,
        completed_at: None,
    };

    repo.insert_download(&record).await?;

    if should_auto_start {
        let _ = manager.start_download(&id).await;
    }

    Ok(record)
}

#[tauri::command]
pub async fn pause_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<()> {
    manager.pause_download(&id).await
}

#[tauri::command]
pub async fn resume_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<()> {
    manager.resume_download(&id).await
}

#[tauri::command]
pub async fn cancel_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<()> {
    manager.cancel_download(&id).await
}

#[tauri::command]
pub async fn retry_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<()> {
    manager.resume_download(&id).await
}

#[tauri::command]
pub async fn remove_download(
    id: String,
    delete_file: Option<bool>,
    manager: State<'_, DownloadManager>,
) -> Result<()> {
    manager.remove_download(&id, delete_file.unwrap_or(false)).await
}
