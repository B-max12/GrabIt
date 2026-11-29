use std::collections::HashMap;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::browser::protocol::{Envelope, Response, ERR_PAYLOAD};
use crate::commands::downloads::category_for_file;
use crate::database::models::DownloadRecord;
use crate::database::repository::{downloads_repo, queues_repo};
use crate::database::Database;
use crate::filesystem::{resolve_download_directory, resolve_unique_path, sanitize_filename};
use crate::network::validate_download_url;
use crate::settings::SettingsManager;

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClientInfo {
    pub browser: String,
    #[serde(default)]
    pub extension_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadPayload {
    pub url: String,
    #[serde(default)]
    pub filename: Option<String>,
    #[serde(default)]
    pub format_source: Option<crate::resolver::FormatSource>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzePayload {
    pub url: String,
}

pub fn hello_payload(env: &Envelope) -> Result<ClientInfo, Response> {
    serde_json::from_value::<ClientInfo>(env.payload.clone())
        .map_err(|_| Response::error(&env.id, ERR_PAYLOAD, "The hello payload is not valid."))
}

pub fn analyze_payload(env: &Envelope) -> Result<AnalyzePayload, Response> {
    let payload: AnalyzePayload = serde_json::from_value(env.payload.clone())
        .map_err(|_| Response::error(&env.id, ERR_PAYLOAD, "The analyze request payload is not valid."))?;
    if payload.url.trim().is_empty() {
        return Err(Response::error(&env.id, ERR_PAYLOAD, "The URL is required."));
    }
    Ok(payload)
}

pub fn download_payload(env: &Envelope) -> Result<DownloadPayload, Response> {
    let payload: DownloadPayload = serde_json::from_value(env.payload.clone())
        .map_err(|_| Response::error(&env.id, ERR_PAYLOAD, "The download request payload is not valid."))?;
    if payload.url.trim().is_empty() {
        return Err(Response::error(&env.id, ERR_PAYLOAD, "The URL is required."));
    }
    Ok(payload)
}

pub async fn queue_browser_download(
    db: &Database,
    url: &str,
    filename: Option<&str>,
    format_source: Option<crate::resolver::FormatSource>,
) -> Result<String, (String, String)> {
    queue_browser_download_with_headers(db, url, filename, format_source, None).await
}

pub async fn queue_browser_download_with_headers(
    db: &Database,
    url: &str,
    filename: Option<&str>,
    format_source: Option<crate::resolver::FormatSource>,
    headers: Option<HashMap<String, String>>,
) -> Result<String, (String, String)> {
    let cleaned_input = crate::resolver::extract_url_from_input(url);
    let effective_url_input = crate::resolver::cloud::transform_cloud_url(
        &validate_download_url(&cleaned_input).map_err(|e| (e.code().to_string(), e.to_string()))?,
    )
    .unwrap_or_else(|| {
        reqwest::Url::parse(&cleaned_input).expect("validated url")
    });
    let valid_url = validate_download_url(effective_url_input.as_str())
        .map_err(|e| (e.code().to_string(), e.to_string()))?;

    let settings_mgr = SettingsManager::load(db.clone())
        .await
        .map_err(|e| (e.code().to_string(), e.to_string()))?;
    let settings = settings_mgr.get().await;

    let is_media = crate::resolver::media::is_supported_url(valid_url.as_str());
    let (effective_url, default_cat, ext_suffix) = match format_source {
        Some(crate::resolver::FormatSource::MediaExtractor {
            url: raw_url,
            format_spec,
            convert_to_audio,
            audio_format,
            clip_start,
            clip_end,
        }) => {
            let enc_url = percent_encoding::percent_encode(
                raw_url.as_bytes(),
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
            let ext = if convert_to_audio { ".mp3" } else { ".mp4" };
            (ytdlp_uri, if convert_to_audio { "audio" } else { "videos" }, ext)
        }
        Some(crate::resolver::FormatSource::Hls { playlist_url }) => {
            let enc = percent_encoding::percent_encode(
                playlist_url.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            (format!("hls://stream?url={}", enc), "videos", ".mp4")
        }
        Some(crate::resolver::FormatSource::Dash { mpd_url, .. }) => (mpd_url, "videos", ".mp4"),
        Some(crate::resolver::FormatSource::Direct { url: direct_url }) => (direct_url, "other", ""),
        Some(crate::resolver::FormatSource::Scribd { url: scribd_url, doc_id, format: fmt }) => {
            let enc_url = percent_encoding::percent_encode(
                scribd_url.as_bytes(),
                percent_encoding::NON_ALPHANUMERIC,
            )
            .to_string();
            (format!("scribd://download?doc_id={}&format={}&url={}", doc_id, fmt, enc_url), "documents", "")
        }
        None => {
            if valid_url.path().to_lowercase().ends_with(".m3u8") {
                let enc = percent_encoding::percent_encode(
                    valid_url.as_str().as_bytes(),
                    percent_encoding::NON_ALPHANUMERIC,
                )
                .to_string();
                (format!("hls://stream?url={}", enc), "videos", ".mp4")
            } else if is_media {
                let enc_url = percent_encoding::percent_encode(
                    valid_url.as_str().as_bytes(),
                    percent_encoding::NON_ALPHANUMERIC,
                )
                .to_string();
                let ytdlp_uri = format!(
                    "ytdlp://extract?url={}&fmt=bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b&audio=false&afmt=mp3",
                    enc_url
                );
                (ytdlp_uri, "videos", ".mp4")
            } else {
                (valid_url.to_string(), "other", "")
            }
        }
    };

    let target_dir = resolve_download_directory(&settings.default_download_dir);
    let _ = std::fs::create_dir_all(&target_dir);

    let raw_name = match filename {
        Some(f) if !f.trim().is_empty() => f.to_string(),
        _ => valid_url
            .path_segments()
            .and_then(|mut s| s.next_back())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("download")
            .to_string(),
    };

    let mut clean_name = sanitize_filename(&raw_name);
    if !ext_suffix.is_empty() {
        if clean_name.ends_with(".html") || clean_name.ends_with(".htm") || clean_name.ends_with(".m3u8") {
            clean_name = clean_name
                .trim_end_matches(".html")
                .trim_end_matches(".htm")
                .trim_end_matches(".m3u8")
                .to_string();
        }
        if !clean_name.ends_with(".mp4")
            && !clean_name.ends_with(".mkv")
            && !clean_name.ends_with(".webm")
            && !clean_name.ends_with(".mp3")
        {
            clean_name = format!("{}{}", clean_name, ext_suffix);
        }
    }

    let final_dest = resolve_unique_path(&target_dir, &clean_name);
    let final_filename = final_dest
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(&clean_name)
        .to_string();

    let id = Uuid::new_v4().to_string();
    let now = chrono::Utc::now().timestamp();
    let conns = settings.aria2_connections.clamp(8, 32) as i64;
    let category = category_for_file(&final_filename, default_cat);

    let record = DownloadRecord {
        id: id.clone(),
        url: effective_url,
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

    downloads_repo::insert(db.pool(), &record)
        .await
        .map_err(|e| (e.code().to_string(), e.to_string()))?;

    if let Some(h) = headers {
        if !h.is_empty() {
            let _ = downloads_repo::save_headers(db.pool(), &id, &h).await;
        }
    }

    if let Ok(Some(q)) = queues_repo::default_queue(db.pool()).await {
        let _ = queues_repo::enqueue(db.pool(), &q.id, &id, "normal").await;
    }

    Ok(id)
}
