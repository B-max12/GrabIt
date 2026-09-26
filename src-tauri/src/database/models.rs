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
    pub is_active: i64,
    pub max_concurrent: i64,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct QueueItemRecord {
    pub queue_id: String,
    pub download_id: String,
    pub position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct StatisticsRecord {
    pub date: String,
    pub bytes_downloaded: i64,
    pub files_completed: i64,
    pub files_failed: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct SettingsRecord {
    pub key: String,
    pub value: String,
    pub updated_at: i64,
}
