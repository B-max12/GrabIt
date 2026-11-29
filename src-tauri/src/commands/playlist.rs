use serde::Deserialize;
use std::path::PathBuf;
use tauri::State;
use uuid::Uuid;

use crate::database::models::DownloadRecord;
use crate::database::repository::downloads_repo;
use crate::database::Database;
use crate::errors::GrabitError;
use crate::filesystem::{resolve_download_directory, resolve_unique_path, sanitize_filename};
use crate::queue::priority::QueuePriority;
use crate::queue::QueueManager;
use crate::resolver::playlist::{
    analyze_playlist as run_analyze_playlist, is_playlist_url as check_is_playlist, PlaylistInfo,
};
use crate::security::{validate_destination_dir, validate_download_url};
use crate::settings::SettingsManager;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchDownloadItemPayload {
    pub url: String,
    pub title: String,
    pub format_spec: Option<String>,
    pub convert_to_audio: bool,
    pub audio_format: Option<String>,
    pub extract_subtitles: bool,
    pub subtitle_languages: Option<String>,
    pub embed_thumbnail: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchQueuePlaylistPayload {
    pub items: Vec<BatchDownloadItemPayload>,
    pub destination_dir: Option<String>,
}

#[tauri::command]
pub async fn check_playlist_url(url: String) -> Result<bool, GrabitError> {
    Ok(check_is_playlist(&url))
}

#[tauri::command]
pub async fn analyze_playlist(url: String) -> Result<PlaylistInfo, GrabitError> {
    let _ = validate_download_url(&url)?;
    run_analyze_playlist(&url).await
}

#[tauri::command]
pub async fn batch_queue_downloads(
    db: State<'_, Database>,
    settings_manager: State<'_, SettingsManager>,
    queue: State<'_, QueueManager>,
    payload: BatchQueuePlaylistPayload,
) -> Result<Vec<String>, GrabitError> {
    let settings = settings_manager.get().await;

    let target_dir = match payload.destination_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };
    validate_destination_dir(&target_dir)?;
    let _ = std::fs::create_dir_all(&target_dir);

    let mut queued_ids = Vec::new();

    for item in payload.items {
        let default_category = if item.convert_to_audio { "audio" } else { "videos" };
        let ext = if item.convert_to_audio {
            item.audio_format.as_deref().unwrap_or("mp3")
        } else {
            "mp4"
        };

        let raw_title = if item.title.trim().is_empty() {
            "media".to_string()
        } else {
            item.title.trim().to_string()
        };

        let filename_with_ext = format!("{}.{}", raw_title, ext);
        let clean_name = sanitize_filename(&filename_with_ext);
        let final_dest = resolve_unique_path(&target_dir, &clean_name);
        let final_filename = final_dest
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&clean_name)
            .to_string();

        let fmt = item.format_spec.unwrap_or_else(|| {
            if item.convert_to_audio {
                "ba/b".to_string()
            } else {
                "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b".to_string()
            }
        });

        let enc_url = percent_encoding::percent_encode(item.url.as_bytes(), percent_encoding::NON_ALPHANUMERIC).to_string();
        let enc_fmt = percent_encoding::percent_encode(fmt.as_bytes(), percent_encoding::NON_ALPHANUMERIC).to_string();
        let afmt = item.audio_format.as_deref().unwrap_or("mp3");
        let sub_langs = item.subtitle_languages.as_deref().unwrap_or(&settings.subtitle_languages);

        let ytdlp_uri = format!(
            "ytdlp://extract?url={}&fmt={}&audio={}&afmt={}&subs={}&sub_langs={}&thumb={}",
            enc_url,
            enc_fmt,
            item.convert_to_audio,
            afmt,
            item.extract_subtitles,
            sub_langs,
            item.embed_thumbnail
        );

        let id = Uuid::new_v4().to_string();
        let now = chrono::Utc::now().timestamp();
        let conns = settings.aria2_connections.clamp(8, 32) as i64;

        let record = DownloadRecord {
            id: id.clone(),
            url: ytdlp_uri,
            filename: final_filename,
            destination: final_dest.to_string_lossy().to_string(),
            file_size: None,
            downloaded_bytes: 0,
            status: "queued".to_string(),
            category: default_category.to_string(),
            mime_type: None,
            etag: None,
            last_modified: None,
            error_message: None,
            error_code: None,
            retries: 0,
            max_retries: settings.max_retries as i64,
            connections: conns,
            speed: 0,
            eta: None,
            checksum_algorithm: None,
            checksum_expected: None,
            checksum_verified: 0,
            created_at: now,
            updated_at: now,
            completed_at: None,
            supports_ranges: None,
            total_connections: Some(conns),
            subtitle_path: None,
            thumbnail_path: None,
            torrent_info_hash: None,
            torrent_total_pieces: None,
            torrent_completed_pieces: None,
            speed_limit_bytes: None,
        };

        downloads_repo::insert(db.pool(), &record).await?;
        queue.enqueue(&id, QueuePriority::Normal).await?;
        queued_ids.push(id);
    }

    Ok(queued_ids)
}
