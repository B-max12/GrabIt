use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::database::models::DownloadRecord;
use crate::database::repository::downloads_repo;
use crate::database::Database;
use crate::downloader::DownloadManager;
use crate::errors::GrabitError;
use crate::filesystem::{resolve_download_directory, resolve_unique_path, sanitize_filename};
use crate::queue::priority::QueuePriority;
use crate::queue::QueueManager;
use crate::resolver::FormatSource;
use crate::security::{validate_destination_dir, validate_download_url, validate_id};
use crate::settings::SettingsManager;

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
    pub source: Option<FormatSource>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChecksumDto {
    pub algorithm: String,
    pub expected: String,
}

pub fn category_for_file(filename: &str, fallback: &str) -> String {
    let ext = std::path::Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    match ext.as_str() {
        "mp4" | "mkv" | "webm" | "mov" | "avi" | "wmv" | "flv" => "videos".to_string(),
        "mp3" | "m4a" | "wav" | "flac" | "opus" | "aac" | "ogg" => "audio".to_string(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" => "images".to_string(),
        "pdf" | "doc" | "docx" | "txt" | "epub" | "xlsx" | "csv" => "documents".to_string(),
        "zip" | "7z" | "rar" | "tar" | "gz" | "xz" => "archives".to_string(),
        "exe" | "msi" | "deb" | "rpm" | "appimage" | "dmg" | "iso" => "software".to_string(),
        _ => fallback.to_string(),
    }
}

fn prepare_source_target(
    url: &str,
    source: &Option<FormatSource>,
) -> (String, &'static str, String) {
    match source {
        Some(FormatSource::MediaExtractor {
            url: media_url,
            format_spec,
            convert_to_audio,
            audio_format,
            clip_start,
            clip_end,
        }) => {
            let cat = if *convert_to_audio { "audio" } else { "videos" };
            let enc_url = percent_encoding::percent_encode(
                media_url.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            let enc_fmt = percent_encoding::percent_encode(
                format_spec.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            let afmt = audio_format.as_deref().unwrap_or("mp3");
            let mut ytdlp_uri = format!(
                "ytdlp://extract?url={}&fmt={}&audio={}&afmt={}",
                enc_url, enc_fmt, convert_to_audio, afmt
            );
            if let Some(ref s) = clip_start {
                if !s.trim().is_empty() {
                    let enc = percent_encoding::percent_encode(
                        s.trim().as_bytes(),
                        percent_encoding::NON_ALPHANUMERIC,
                    );
                    ytdlp_uri.push_str(&format!("&start={}", enc));
                }
            }
            if let Some(ref e) = clip_end {
                if !e.trim().is_empty() {
                    let enc = percent_encoding::percent_encode(
                        e.trim().as_bytes(),
                        percent_encoding::NON_ALPHANUMERIC,
                    );
                    ytdlp_uri.push_str(&format!("&end={}", enc));
                }
            }
            (ytdlp_uri, cat, media_url.clone())
        }
        Some(FormatSource::Hls { playlist_url }) => {
            let enc = percent_encoding::percent_encode(
                playlist_url.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            (format!("hls://stream?url={}", enc), "videos", playlist_url.clone())
        }
        Some(FormatSource::Scribd {
            url: scribd_url,
            doc_id,
            format,
        }) => {
            let enc_url = percent_encoding::percent_encode(
                scribd_url.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            let scribd_uri = format!("scribd://download?doc_id={}&format={}&url={}", doc_id, format, enc_url);
            (scribd_uri, "documents", scribd_url.clone())
        }
        Some(s) => (s.primary_url().to_string(), "other", s.primary_url().to_string()),
        None => {
            let lower_path = url.split('?').next().unwrap_or(url).to_lowercase();
            if lower_path.ends_with(".m3u8") {
                let enc = percent_encoding::percent_encode(
                    url.as_bytes(),
                    percent_encoding::NON_ALPHANUMERIC,
                )
                .to_string();
                (format!("hls://stream?url={}", enc), "videos", url.to_string())
            } else {
                (url.to_string(), "other", url.to_string())
            }
        }
    }
}

#[tauri::command]
pub async fn start_download(
    _app: AppHandle,
    db: State<'_, Database>,
    settings_manager: State<'_, SettingsManager>,
    manager: State<'_, DownloadManager>,
    url: String,
    destination_dir: Option<String>,
    filename: Option<String>,
    checksum: Option<ChecksumDto>,
    _speed_limit_kb_s: Option<u64>,
    source: Option<FormatSource>,
) -> Result<String, GrabitError> {
    let (effective_url, default_category, parse_target) = prepare_source_target(&url, &source);

    let parsed_url = validate_download_url(&parse_target)?;
    let settings = settings_manager.get().await;

    let target_dir = match destination_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };
    validate_destination_dir(&target_dir)?;
    let _ = std::fs::create_dir_all(&target_dir);

    let raw_name = match filename {
        Some(name) if !name.trim().is_empty() => name,
        _ => parsed_url
            .path_segments()
            .and_then(|mut segs| segs.next_back())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("download")
            .to_string(),
    };
    let clean_name = sanitize_filename(&raw_name);
    let final_dest = resolve_unique_path(&target_dir, &clean_name);
    let final_filename = final_dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean_name)
        .to_string();

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp();
    let category = category_for_file(&final_filename, default_category);
    let conns = settings.aria2_connections.clamp(8, 32) as i64;

    let record = DownloadRecord {
        id: id.clone(),
        url: effective_url.to_string(),
        filename: final_filename,
        destination: final_dest.to_string_lossy().to_string(),
        file_size: None,
        downloaded_bytes: 0,
        status: "downloading".to_string(),
        category,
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
        checksum_algorithm: checksum.as_ref().map(|c| c.algorithm.clone()),
        checksum_expected: checksum.map(|c| c.expected),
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
    manager.start_download(&id).await?;

    Ok(id)
}

#[tauri::command]
pub async fn create_queued_download(
    _app: AppHandle,
    db: State<'_, Database>,
    settings_manager: State<'_, SettingsManager>,
    queue: State<'_, QueueManager>,
    url: String,
    destination_dir: Option<String>,
    filename: Option<String>,
    source: Option<FormatSource>,
) -> Result<String, GrabitError> {
    let (effective_url, default_category, parse_target) = prepare_source_target(&url, &source);

    let parsed_url = validate_download_url(&parse_target)?;
    let settings = settings_manager.get().await;

    let target_dir = match destination_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };
    validate_destination_dir(&target_dir)?;
    let _ = std::fs::create_dir_all(&target_dir);

    let raw_name = match filename {
        Some(name) if !name.trim().is_empty() => name,
        _ => parsed_url
            .path_segments()
            .and_then(|mut segs| segs.next_back())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("download")
            .to_string(),
    };
    let clean_name = sanitize_filename(&raw_name);
    let final_dest = resolve_unique_path(&target_dir, &clean_name);
    let final_filename = final_dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean_name)
        .to_string();

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp();
    let category = category_for_file(&final_filename, default_category);
    let conns = settings.aria2_connections.clamp(8, 32) as i64;

    let record = DownloadRecord {
        id: id.clone(),
        url: effective_url.to_string(),
        filename: final_filename,
        destination: final_dest.to_string_lossy().to_string(),
        file_size: None,
        downloaded_bytes: 0,
        status: "queued".to_string(),
        category,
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

    Ok(id)
}

#[tauri::command]
pub async fn restart_download(
    db: State<'_, Database>,
    queue: State<'_, QueueManager>,
    id: String,
    speed_limit_kb_s: Option<u64>,
) -> Result<DownloadRecord, GrabitError> {
    validate_id(&id)?;
    queue.launch(&id, speed_limit_kb_s).await?;
    let fresh = downloads_repo::get(db.pool(), &id)
        .await?
        .ok_or_else(|| GrabitError::NotFound(format!("Download {}", id)))?;
    Ok(fresh)
}

#[tauri::command]
pub async fn delete_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    let _ = manager.pause_download(&id).await;
    let _ = manager.wait_stopped(&id, std::time::Duration::from_secs(3)).await;
    manager.remove_download(&id, true).await
}

#[tauri::command]
pub async fn list_downloads(
    status: Option<String>,
    db: State<'_, Database>,
) -> Result<Vec<DownloadRecord>, GrabitError> {
    downloads_repo::list(db.pool(), status.as_deref()).await
}

#[tauri::command]
pub async fn search_downloads(
    query: String,
    status_filter: Option<String>,
    category_filter: Option<String>,
    date_from: Option<i64>,
    date_to: Option<i64>,
    limit: Option<u32>,
    offset: Option<u32>,
    db: State<'_, Database>,
) -> Result<Vec<DownloadRecord>, GrabitError> {
    db.search_downloads(
        &query,
        status_filter.as_deref(),
        category_filter.as_deref(),
        date_from,
        date_to,
        limit.unwrap_or(50),
        offset.unwrap_or(0),
    )
    .await
}

#[tauri::command]
pub async fn get_download(
    id: String,
    db: State<'_, Database>,
) -> Result<DownloadRecord, GrabitError> {
    validate_id(&id)?;
    downloads_repo::get(db.pool(), &id)
        .await?
        .ok_or_else(|| GrabitError::NotFound(format!("Download {}", id)))
}

#[tauri::command]
pub async fn pause_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    manager.pause_download(&id).await
}

#[tauri::command]
pub async fn resume_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    manager.resume_download(&id).await
}

#[tauri::command]
pub async fn cancel_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    manager.cancel_download(&id).await
}

#[tauri::command]
pub async fn retry_download(
    id: String,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    manager.resume_download(&id).await
}

#[tauri::command]
pub async fn remove_download(
    id: String,
    delete_file: Option<bool>,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    manager.remove_download(&id, delete_file.unwrap_or(false)).await
}

#[tauri::command]
pub async fn update_download_category(
    id: String,
    category: String,
    db: State<'_, Database>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    sqlx::query("UPDATE downloads SET category = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(id)
        .bind(category)
        .bind(chrono::Utc::now().timestamp())
        .execute(db.pool())
        .await?;
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateCheckResult {
    pub is_duplicate: bool,
    pub existing_id: Option<String>,
    pub existing_filename: Option<String>,
    pub existing_status: Option<String>,
    pub match_type: Option<String>, // "url", "file_db", "file_disk"
    pub existing_path: Option<String>,
    pub suggested_filename: Option<String>,
}

fn suggest_unique_name(filename: &str) -> String {
    let path = std::path::Path::new(filename);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or(filename);
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");

    if let Some(open_idx) = stem.rfind('(') {
        if stem.ends_with(')') && open_idx < stem.len() - 1 {
            let inner = &stem[open_idx + 1..stem.len() - 1];
            if let Ok(num) = inner.parse::<u32>() {
                let base = stem[..open_idx].trim_end();
                if ext.is_empty() {
                    return format!("{} ({})", base, num + 1);
                } else {
                    return format!("{} ({}).{}", base, num + 1, ext);
                }
            }
        }
    }

    if ext.is_empty() {
        format!("{} (1)", stem)
    } else {
        format!("{} (1).{}", stem, ext)
    }
}

#[tauri::command]
pub async fn check_duplicate(
    url: String,
    filename: Option<String>,
    destination_dir: Option<String>,
    db: State<'_, Database>,
    settings_manager: State<'_, SettingsManager>,
) -> Result<DuplicateCheckResult, GrabitError> {
    // 1. Check if URL matches existing record
    if let Some(existing) = sqlx::query_as::<_, DownloadRecord>(
        "SELECT * FROM downloads WHERE url = ?1 ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&url)
    .fetch_optional(db.pool())
    .await?
    {
        let suggested = if let Some(ref fname) = filename {
            suggest_unique_name(fname)
        } else {
            suggest_unique_name(&existing.filename)
        };

        return Ok(DuplicateCheckResult {
            is_duplicate: true,
            existing_id: Some(existing.id),
            existing_filename: Some(existing.filename),
            existing_status: Some(existing.status),
            match_type: Some("url".to_string()),
            existing_path: Some(existing.destination),
            suggested_filename: Some(suggested),
        });
    }

    // 2. Check if target filename in destination_dir exists in DB or on disk
    let settings = settings_manager.get().await;
    let target_dir = match destination_dir {
        Some(d) if !d.trim().is_empty() => PathBuf::from(d),
        _ => resolve_download_directory(&settings.default_download_dir),
    };

    if let Some(ref fname) = filename {
        if !fname.trim().is_empty() {
            let full_path = target_dir.join(fname);
            let full_path_str = full_path.to_string_lossy().to_string();

            if let Some(existing) = sqlx::query_as::<_, DownloadRecord>(
                "SELECT * FROM downloads WHERE destination = ?1 ORDER BY created_at DESC LIMIT 1",
            )
            .bind(&full_path_str)
            .fetch_optional(db.pool())
            .await?
            {
                return Ok(DuplicateCheckResult {
                    is_duplicate: true,
                    existing_id: Some(existing.id),
                    existing_filename: Some(existing.filename),
                    existing_status: Some(existing.status),
                    match_type: Some("file_db".to_string()),
                    existing_path: Some(existing.destination),
                    suggested_filename: Some(suggest_unique_name(fname)),
                });
            }

            if full_path.exists() {
                return Ok(DuplicateCheckResult {
                    is_duplicate: true,
                    existing_id: None,
                    existing_filename: Some(fname.clone()),
                    existing_status: Some("file_exists".to_string()),
                    match_type: Some("file_disk".to_string()),
                    existing_path: Some(full_path_str),
                    suggested_filename: Some(suggest_unique_name(fname)),
                });
            }
        }
    }

    Ok(DuplicateCheckResult {
        is_duplicate: false,
        existing_id: None,
        existing_filename: None,
        existing_status: None,
        match_type: None,
        existing_path: None,
        suggested_filename: None,
    })
}

#[tauri::command]
pub async fn verify_download_hash(
    id: String,
    algorithm: Option<String>,
    expected: Option<String>,
    db: State<'_, Database>,
) -> Result<crate::downloader::verify::VerificationResult, GrabitError> {
    validate_id(&id)?;
    let record = db.get_download(&id).await?;
    let path = std::path::Path::new(&record.destination);
    if !path.exists() {
        return Err(GrabitError::NotFound(format!(
            "File does not exist at {}",
            record.destination
        )));
    }

    let algo_str = algorithm
        .or(record.checksum_algorithm)
        .unwrap_or_else(|| "sha256".to_string());

    let algo = crate::downloader::verify::HashAlgorithm::from_str_loose(&algo_str)
        .ok_or_else(|| GrabitError::UnsupportedResource(format!("Unsupported algorithm: {}", algo_str)))?;

    let expected_str = expected
        .or(record.checksum_expected)
        .unwrap_or_default();

    let result = crate::downloader::verify::verify_file_hash(path, algo, &expected_str, None)?;

    if !expected_str.trim().is_empty() {
        let _ = db
            .update_download_checksum(&id, algo.as_str(), &expected_str, result.matches)
            .await;
    }

    Ok(result)
}

#[tauri::command]
pub async fn set_download_speed_limit(
    id: String,
    speed_limit_kb_s: Option<u64>,
    manager: State<'_, DownloadManager>,
) -> Result<(), GrabitError> {
    validate_id(&id)?;
    let limit_bytes = speed_limit_kb_s.map(|k| k * 1024);
    manager.set_download_speed_limit(&id, limit_bytes).await
}

