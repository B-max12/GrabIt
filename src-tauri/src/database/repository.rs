use super::models::{CategoryRecord, DownloadPartRecord, DownloadRecord, SettingsRecord, StatisticsRecord};
use crate::errors::{AurelisError, Result};
use sqlx::{Pool, Sqlite};

#[derive(Clone)]
pub struct Repository {
    pool: Pool<Sqlite>,
}

impl Repository {
    pub fn new(pool: Pool<Sqlite>) -> Self {
        Self { pool }
    }

    pub fn pool(&self) -> &Pool<Sqlite> {
        &self.pool
    }

    // ── Downloads ─────────────────────────────────────────────────────────────

    pub async fn insert_download(&self, record: &DownloadRecord) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO downloads (
                id, url, filename, destination, file_size, downloaded_bytes,
                status, category, mime_type, etag, last_modified,
                error_message, error_code, retries, max_retries,
                connections, speed, eta, checksum_algorithm,
                checksum_expected, checksum_verified, created_at, updated_at, completed_at
            ) VALUES (
                ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?
            )
            "#,
        )
        .bind(&record.id)
        .bind(&record.url)
        .bind(&record.filename)
        .bind(&record.destination)
        .bind(record.file_size)
        .bind(record.downloaded_bytes)
        .bind(&record.status)
        .bind(&record.category)
        .bind(&record.mime_type)
        .bind(&record.etag)
        .bind(&record.last_modified)
        .bind(&record.error_message)
        .bind(&record.error_code)
        .bind(record.retries)
        .bind(record.max_retries)
        .bind(record.connections)
        .bind(record.speed)
        .bind(record.eta)
        .bind(&record.checksum_algorithm)
        .bind(&record.checksum_expected)
        .bind(record.checksum_verified)
        .bind(record.created_at)
        .bind(record.updated_at)
        .bind(record.completed_at)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn get_download(&self, id: &str) -> Result<DownloadRecord> {
        let rec = sqlx::query_as::<_, DownloadRecord>("SELECT * FROM downloads WHERE id = ?")
            .bind(id)
            .fetch_optional(&self.pool)
            .await?
            .ok_or_else(|| AurelisError::NotFound(format!("Download {} not found", id)))?;

        Ok(rec)
    }

    pub async fn list_downloads(&self, status: Option<&str>) -> Result<Vec<DownloadRecord>> {
        let records = match status {
            Some(st) => {
                sqlx::query_as::<_, DownloadRecord>(
                    "SELECT * FROM downloads WHERE status = ? ORDER BY created_at DESC",
                )
                .bind(st)
                .fetch_all(&self.pool)
                .await?
            }
            None => {
                sqlx::query_as::<_, DownloadRecord>(
                    "SELECT * FROM downloads ORDER BY created_at DESC",
                )
                .fetch_all(&self.pool)
                .await?
            }
        };

        Ok(records)
    }

    pub async fn update_download_progress(
        &self,
        id: &str,
        downloaded: i64,
        speed: i64,
        eta: Option<i64>,
    ) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        sqlx::query(
            "UPDATE downloads SET downloaded_bytes = ?, speed = ?, eta = ?, updated_at = ? WHERE id = ?",
        )
        .bind(downloaded)
        .bind(speed)
        .bind(eta)
        .bind(now)
        .bind(id)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn update_download_status(&self, id: &str, status: &str) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        sqlx::query("UPDATE downloads SET status = ?, updated_at = ? WHERE id = ?")
            .bind(status)
            .bind(now)
            .bind(id)
            .execute(&self.pool)
            .await?;

        Ok(())
    }

    pub async fn update_download_error(
        &self,
        id: &str,
        code: &str,
        message: &str,
    ) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        sqlx::query(
            "UPDATE downloads SET status = 'failed', error_code = ?, error_message = ?, updated_at = ? WHERE id = ?",
        )
        .bind(code)
        .bind(message)
        .bind(now)
        .bind(id)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn complete_download(
        &self,
        id: &str,
        checksum_verified: bool,
    ) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        sqlx::query(
            r#"
            UPDATE downloads
            SET status = 'completed',
                speed = 0,
                eta = 0,
                checksum_verified = ?,
                updated_at = ?,
                completed_at = ?
            WHERE id = ?
            "#,
        )
        .bind(if checksum_verified { 1 } else { 0 })
        .bind(now)
        .bind(now)
        .bind(id)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn delete_download(&self, id: &str) -> Result<()> {
        sqlx::query("DELETE FROM downloads WHERE id = ?")
            .bind(id)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    // ── Parts ─────────────────────────────────────────────────────────────────

    pub async fn insert_parts(&self, parts: &[DownloadPartRecord]) -> Result<()> {
        for part in parts {
            sqlx::query(
                r#"
                INSERT OR REPLACE INTO download_parts (
                    id, download_id, part_index, start_byte, end_byte, current_byte, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                "#,
            )
            .bind(&part.id)
            .bind(&part.download_id)
            .bind(part.part_index)
            .bind(part.start_byte)
            .bind(part.end_byte)
            .bind(part.current_byte)
            .bind(&part.status)
            .execute(&self.pool)
            .await?;
        }
        Ok(())
    }

    pub async fn get_parts(&self, download_id: &str) -> Result<Vec<DownloadPartRecord>> {
        let parts = sqlx::query_as::<_, DownloadPartRecord>(
            "SELECT * FROM download_parts WHERE download_id = ? ORDER BY part_index ASC",
        )
        .bind(download_id)
        .fetch_all(&self.pool)
        .await?;

        Ok(parts)
    }

    // ── Settings ──────────────────────────────────────────────────────────────

    pub async fn get_setting(&self, key: &str) -> Result<Option<String>> {
        let rec = sqlx::query_as::<_, SettingsRecord>("SELECT * FROM settings WHERE key = ?")
            .bind(key)
            .fetch_optional(&self.pool)
            .await?;

        Ok(rec.map(|r| r.value))
    }

    pub async fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        sqlx::query(
            r#"
            INSERT INTO settings (key, value, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            "#,
        )
        .bind(key)
        .bind(value)
        .bind(now)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    // ── Statistics ────────────────────────────────────────────────────────────

    pub async fn record_daily_stats(
        &self,
        date: &str,
        bytes: i64,
        completed: i64,
        failed: i64,
    ) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO statistics (date, bytes_downloaded, files_completed, files_failed)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(date) DO UPDATE SET
                bytes_downloaded = bytes_downloaded + excluded.bytes_downloaded,
                files_completed = files_completed + excluded.files_completed,
                files_failed = files_failed + excluded.files_failed
            "#,
        )
        .bind(date)
        .bind(bytes)
        .bind(completed)
        .bind(failed)
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    pub async fn get_statistics(&self, limit: i64) -> Result<Vec<StatisticsRecord>> {
        let rows = sqlx::query_as::<_, StatisticsRecord>(
            "SELECT * FROM statistics ORDER BY date DESC LIMIT ?",
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows)
    }

    // ── Categories ────────────────────────────────────────────────────────────

    pub async fn list_categories(&self) -> Result<Vec<CategoryRecord>> {
        let cats = sqlx::query_as::<_, CategoryRecord>("SELECT * FROM categories ORDER BY name ASC")
            .fetch_all(&self.pool)
            .await?;
        Ok(cats)
    }
}
