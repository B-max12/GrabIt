use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct DownloadRecord {
    pub id: String,
    pub url: String,
    pub filename: String,
    pub destination: String,
    pub file_size: Option<i64>,
    pub downloaded_bytes: i64,
    pub status: String,
    pub category: String,
    pub mime_type: Option<String>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub error_message: Option<String>,
    pub error_code: Option<String>,
    pub retries: i64,
    pub max_retries: i64,
    pub connections: i64,
    pub speed: i64,
    pub eta: Option<i64>,
    pub checksum_algorithm: Option<String>,
    pub checksum_expected: Option<String>,
    pub checksum_verified: i64,
    pub created_at: i64,
    pub updated_at: i64,
    pub completed_at: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub supports_ranges: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub total_connections: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub subtitle_path: Option<String>,
    #[serde(default)]
    #[sqlx(default)]
    pub thumbnail_path: Option<String>,
    #[serde(default)]
    #[sqlx(default)]
    pub torrent_info_hash: Option<String>,
    #[serde(default)]
    #[sqlx(default)]
    pub torrent_total_pieces: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub torrent_completed_pieces: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub speed_limit_bytes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct TorrentFileRecord {
    pub id: String,
    pub download_id: String,
    pub file_index: i64,
    pub path: String,
    pub size_bytes: i64,
    pub selected: i64,
    pub progress_bytes: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct DownloadPartRecord {
    pub id: String,
    pub download_id: String,
    pub part_index: i64,
    pub start_byte: i64,
    pub end_byte: i64,
    pub current_byte: i64,
    pub status: String,
    #[serde(default)]
    #[sqlx(default)]
    pub speed: Option<i64>,
    #[serde(default)]
    #[sqlx(default)]
    pub worker_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct CategoryRecord {
    pub id: String,
    pub name: String,
    pub icon: String,
    pub path: String,
    pub extensions: String,
    pub is_default: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct QueueRecord {
    pub id: String,
    pub name: String,
    pub status: String,
    pub max_concurrent_downloads: i64,
    pub scheduled_start_at: Option<String>,
    pub scheduled_stop_at: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
    pub schedule_grid: Option<String>,
    pub alt_speed_limit_bytes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct QueueItemRecord {
    pub id: String,
    pub queue_id: String,
    pub download_id: String,
    pub position: i64,
    pub priority: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct QueueItemWithDownloadRecord {
    pub id: String,
    pub queue_id: String,
    pub download_id: String,
    pub position: i64,
    pub priority: String,
    pub filename: String,
    pub total_bytes: Option<i64>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct StatisticRecord {
    pub id: String,
    pub date: String,
    pub downloaded_bytes: i64,
    pub completed_downloads: i64,
    pub failed_downloads: i64,
    pub average_speed: i64,
    pub peak_speed: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct SettingsRecord {
    pub key: String,
    pub value: String,
    pub updated_at: i64,
}
