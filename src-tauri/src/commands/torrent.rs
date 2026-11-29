use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::database::models::DownloadRecord;
use crate::database::repository::downloads_repo;
use crate::database::Database;
use crate::errors::GrabitError;
use crate::filesystem::{resolve_download_directory, resolve_unique_path, sanitize_filename};
use crate::settings::SettingsManager;
use crate::torrent::{parse_magnet, PeerInfo, TorrentEngine, TorrentInfo};

#[tauri::command]
pub async fn parse_torrent(input: String) -> Result<TorrentInfo, GrabitError> {
    let trimmed = input.trim();
    if trimmed.starts_with("magnet:?") {
        parse_magnet(trimmed)
    } else {
        Err(GrabitError::Custom {
            code: "ERR_UNSUPPORTED_TORRENT".into(),
            message: "Only magnet URIs (magnet:?xt=urn:btih:...) are supported currently".into(),
        })
    }
}

#[tauri::command]
pub async fn get_torrent_peers(
    download_id: String,
    engine: State<'_, Arc<TorrentEngine>>,
) -> Result<Vec<PeerInfo>, GrabitError> {
    Ok(engine.get_peers(&download_id).await)
}

#[tauri::command]
pub async fn start_torrent_download(
    app: AppHandle,
    db: State<'_, Database>,
    settings_manager: State<'_, SettingsManager>,
    engine: State<'_, Arc<TorrentEngine>>,
    info: TorrentInfo,
    destination_dir: Option<String>,
) -> Result<String, GrabitError> {
    let settings = settings_manager.get().await;
    let target_dir = match destination_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };
    let _ = std::fs::create_dir_all(&target_dir);

    let clean_name = sanitize_filename(&info.name);
    let final_dest = resolve_unique_path(&target_dir, &clean_name);
    let final_filename = final_dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean_name)
        .to_string();

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp();

    let encoded_dn = percent_encoding::percent_encode(
        info.name.as_bytes(),
        percent_encoding::NON_ALPHANUMERIC,
    );

    let record = DownloadRecord {
        id: id.clone(),
        url: format!("magnet:?xt=urn:btih:{}&dn={}", info.info_hash, encoded_dn),
        filename: final_filename,
        destination: final_dest.to_string_lossy().to_string(),
        file_size: if info.total_size > 0 { Some(info.total_size as i64) } else { None },
        downloaded_bytes: 0,
        status: "downloading".to_string(),
        category: "other".to_string(),
        mime_type: Some("application/x-bittorrent".to_string()),
        etag: None,
        last_modified: None,
        error_message: None,
        error_code: None,
        retries: 0,
        max_retries: settings.max_retries as i64,
        connections: 1,
        speed: 0,
        eta: None,
        checksum_algorithm: None,
        checksum_expected: None,
        checksum_verified: 0,
        created_at: now,
        updated_at: now,
        completed_at: None,
        supports_ranges: None,
        total_connections: Some(1),
        subtitle_path: None,
        thumbnail_path: None,
        torrent_info_hash: Some(info.info_hash.clone()),
        torrent_total_pieces: Some(info.piece_count as i64),
        torrent_completed_pieces: Some(0),
        speed_limit_bytes: None,
    };

    downloads_repo::insert(db.pool(), &record).await?;

    let engine_clone = (*engine).clone();
    let dest_str = final_dest.to_string_lossy().to_string();
    let app_handle = app.clone();
    let download_id = id.clone();
    let pool = db.pool().clone();

    tokio::spawn(async move {
        let cancel_token = tokio_util::sync::CancellationToken::new();
        match engine_clone.download_torrent(Some(app_handle), download_id.clone(), info, dest_str, cancel_token).await {
            Ok(()) => {
                let _ = downloads_repo::update_status(&pool, &download_id, "completed").await;
            }
            Err(e) => {
                let _ = downloads_repo::update_status(&pool, &download_id, "failed").await;
                tracing::error!("Torrent download failed: {e}");
            }
        }
    });

    Ok(id)
}
