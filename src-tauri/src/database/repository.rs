use super::models::{
    CategoryRecord, DownloadPartRecord, DownloadRecord, QueueItemWithDownloadRecord, QueueRecord,
    SettingsRecord, StatisticRecord,
};
use crate::errors::{GrabitError, Result};
use sqlx::{Pool, Sqlite, SqlitePool};
use uuid::Uuid;

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

pub mod downloads_repo {
    use super::*;

    pub async fn get(pool: &SqlitePool, id: &str) -> Result<Option<DownloadRecord>> {
        let rec = sqlx::query_as::<_, DownloadRecord>("SELECT * FROM downloads WHERE id = ?1")
            .bind(id)
            .fetch_optional(pool)
            .await?;
        Ok(rec)
    }

    pub async fn insert(pool: &SqlitePool, record: &DownloadRecord) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO downloads (
                id, url, filename, destination, file_size, downloaded_bytes,
                status, category, mime_type, etag, last_modified,
                error_message, error_code, retries, max_retries,
                connections, speed, eta, checksum_algorithm,
                checksum_expected, checksum_verified, created_at, updated_at, completed_at,
                supports_ranges, total_connections, subtitle_path, thumbnail_path,
                torrent_info_hash, torrent_total_pieces, torrent_completed_pieces,
                speed_limit_bytes
            ) VALUES (
                ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?,
                ?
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
        .bind(record.supports_ranges.unwrap_or(0))
        .bind(record.total_connections.unwrap_or(record.connections))
        .bind(&record.subtitle_path)
        .bind(&record.thumbnail_path)
        .bind(&record.torrent_info_hash)
        .bind(record.torrent_total_pieces)
        .bind(record.torrent_completed_pieces.unwrap_or(0))
        .bind(record.speed_limit_bytes)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn update_speed_limit(pool: &SqlitePool, id: &str, limit: Option<i64>) -> Result<()> {
        sqlx::query("UPDATE downloads SET speed_limit_bytes = ?2, updated_at = ?3 WHERE id = ?1")
            .bind(id)
            .bind(limit)
            .bind(now())
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn list(pool: &SqlitePool, status: Option<&str>) -> Result<Vec<DownloadRecord>> {
        let records = match status {
            Some(st) => {
                sqlx::query_as::<_, DownloadRecord>(
                    "SELECT * FROM downloads WHERE status = ?1 ORDER BY created_at DESC",
                )
                .bind(st)
                .fetch_all(pool)
                .await?
            }
            None => {
                sqlx::query_as::<_, DownloadRecord>(
                    "SELECT * FROM downloads ORDER BY created_at DESC",
                )
                .fetch_all(pool)
                .await?
            }
        };
        Ok(records)
    }

    pub async fn search(
        pool: &SqlitePool,
        query: &str,
        status_filter: Option<&str>,
        category_filter: Option<&str>,
        date_from: Option<i64>,
        date_to: Option<i64>,
        limit: u32,
        offset: u32,
    ) -> Result<Vec<DownloadRecord>> {
        let q_trimmed = query.trim();
        let use_fts = !q_trimmed.is_empty();

        let mut sql = String::new();
        if use_fts {
            sql.push_str("SELECT d.* FROM downloads d JOIN downloads_fts f ON d.rowid = f.rowid WHERE downloads_fts MATCH ? ");
        } else {
            sql.push_str("SELECT d.* FROM downloads d WHERE 1=1 ");
        }

        if status_filter.is_some() {
            sql.push_str("AND d.status = ? ");
        }
        if category_filter.is_some() {
            sql.push_str("AND d.category = ? ");
        }
        if date_from.is_some() {
            sql.push_str("AND d.created_at >= ? ");
        }
        if date_to.is_some() {
            sql.push_str("AND d.created_at <= ? ");
        }

        if use_fts {
            sql.push_str("ORDER BY rank, d.created_at DESC LIMIT ? OFFSET ?");
        } else {
            sql.push_str("ORDER BY d.created_at DESC LIMIT ? OFFSET ?");
        }

        let mut query_builder = sqlx::query_as::<_, DownloadRecord>(&sql);

        if use_fts {
            let fts_query = q_trimmed
                .split_whitespace()
                .map(|w| format!("\"{}\"*", w.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(" AND ");
            query_builder = query_builder.bind(fts_query);
        }

        if let Some(st) = status_filter {
            query_builder = query_builder.bind(st.to_string());
        }
        if let Some(cat) = category_filter {
            query_builder = query_builder.bind(cat.to_string());
        }
        if let Some(df) = date_from {
            query_builder = query_builder.bind(df);
        }
        if let Some(dt) = date_to {
            query_builder = query_builder.bind(dt);
        }

        query_builder = query_builder.bind(limit as i64).bind(offset as i64);

        let records = match query_builder.fetch_all(pool).await {
            Ok(recs) => recs,
            Err(e) => {
                tracing::warn!("FTS search failed ({:?}), falling back to LIKE query", e);
                let fallback_sql = "SELECT * FROM downloads WHERE (filename LIKE ? OR url LIKE ?) ORDER BY created_at DESC LIMIT ? OFFSET ?";
                let wildcard = format!("%{}%", q_trimmed);
                sqlx::query_as::<_, DownloadRecord>(fallback_sql)
                    .bind(&wildcard)
                    .bind(&wildcard)
                    .bind(limit as i64)
                    .bind(offset as i64)
                    .fetch_all(pool)
                    .await?
            }
        };

        Ok(records)
    }

    /// Queued rows have no live engine task by definition — a cancelled or
    /// paused snapshot arriving for one is stale (the task was stopped before
    /// queueing) and must never clobber the queued state. All other updates
    /// flow normally.
    pub async fn apply_snapshot(
        pool: &SqlitePool,
        id: &str,
        status: &str,
        downloaded: i64,
        speed: i64,
        eta: Option<i64>,
    ) -> Result<u64> {
        let updated = sqlx::query(
            r#"
            UPDATE downloads SET
                status = ?2,
                downloaded_bytes = ?3,
                speed = ?4,
                eta = ?5,
                updated_at = ?6
            WHERE id = ?1
              AND NOT (downloads.status = 'queued' AND ?2 IN ('cancelled', 'paused'))
            "#,
        )
        .bind(id)
        .bind(status)
        .bind(downloaded)
        .bind(speed)
        .bind(eta)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(updated)
    }

    /// Queues a download: clears transient fields (speed, ETA, prior errors).
    pub async fn mark_queued(pool: &SqlitePool, id: &str) -> Result<u64> {
        let res = sqlx::query(
            "UPDATE downloads SET status = 'queued', speed = 0,
             eta = NULL, error_code = NULL, error_message = NULL, updated_at = ?2
             WHERE id = ?1",
        )
        .bind(id)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(res)
    }

    pub async fn mark_failed(
        pool: &SqlitePool,
        id: &str,
        code: &str,
        message: &str,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE downloads SET status = 'failed', error_code = ?2, error_message = ?3, updated_at = ?4 WHERE id = ?1",
        )
        .bind(id)
        .bind(code)
        .bind(message)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn begin_resume(pool: &SqlitePool, id: &str, bytes: i64) -> Result<()> {
        sqlx::query(
            "UPDATE downloads SET status = 'downloading', downloaded_bytes = ?2, updated_at = ?3 WHERE id = ?1",
        )
        .bind(id)
        .bind(bytes)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn reset_for_restart(pool: &SqlitePool, id: &str) -> Result<()> {
        sqlx::query(
            "UPDATE downloads SET status = 'queued', downloaded_bytes = 0, speed = 0, eta = NULL, updated_at = ?2 WHERE id = ?1",
        )
        .bind(id)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn update_status(pool: &SqlitePool, id: &str, status: &str) -> Result<()> {
        sqlx::query("UPDATE downloads SET status = ?2, updated_at = ?3 WHERE id = ?1")
            .bind(id)
            .bind(status)
            .bind(now())
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn update_media_paths(
        pool: &SqlitePool,
        id: &str,
        subtitle_path: Option<&str>,
        thumbnail_path: Option<&str>,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE downloads SET subtitle_path = ?2, thumbnail_path = ?3, updated_at = ?4 WHERE id = ?1",
        )
        .bind(id)
        .bind(subtitle_path)
        .bind(thumbnail_path)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn update_destination(pool: &SqlitePool, id: &str, destination: &str) -> Result<()> {
        sqlx::query("UPDATE downloads SET destination = ?2, updated_at = ?3 WHERE id = ?1")
            .bind(id)
            .bind(destination)
            .bind(now())
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn complete(pool: &SqlitePool, id: &str, final_bytes: u64, checksum_verified: bool) -> Result<()> {
        let t = now();
        sqlx::query(
            r#"
            UPDATE downloads
            SET status = 'completed',
                downloaded_bytes = ?2,
                file_size = CASE WHEN file_size IS NULL OR file_size <= 0 THEN ?2 ELSE file_size END,
                speed = 0,
                eta = 0,
                checksum_verified = ?3,
                updated_at = ?4,
                completed_at = ?4
            WHERE id = ?1
            "#,
        )
        .bind(id)
        .bind(final_bytes as i64)
        .bind(if checksum_verified { 1 } else { 0 })
        .bind(t)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn update_checksum(
        pool: &SqlitePool,
        id: &str,
        algorithm: &str,
        expected: &str,
        verified: bool,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE downloads SET checksum_algorithm = ?2, checksum_expected = ?3, checksum_verified = ?4, updated_at = ?5 WHERE id = ?1",
        )
        .bind(id)
        .bind(algorithm)
        .bind(expected)
        .bind(if verified { 1 } else { 0 })
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn delete(pool: &SqlitePool, id: &str) -> Result<()> {
        let _ = sqlx::query("DELETE FROM download_headers WHERE download_id = ?1")
            .bind(id)
            .execute(pool)
            .await;
        sqlx::query("DELETE FROM downloads WHERE id = ?1")
            .bind(id)
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn save_headers(
        pool: &SqlitePool,
        download_id: &str,
        headers: &std::collections::HashMap<String, String>,
    ) -> Result<()> {
        if headers.is_empty() {
            return Ok(());
        }
        let json = serde_json::to_string(headers)?;
        sqlx::query(
            "INSERT OR REPLACE INTO download_headers (download_id, headers_json) VALUES (?1, ?2)",
        )
        .bind(download_id)
        .bind(json)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn get_headers(
        pool: &SqlitePool,
        download_id: &str,
    ) -> std::collections::HashMap<String, String> {
        let row: std::result::Result<Option<(String,)>, _> =
            sqlx::query_as("SELECT headers_json FROM download_headers WHERE download_id = ?1")
                .bind(download_id)
                .fetch_optional(pool)
                .await;
        if let Ok(Some((json,))) = row {
            serde_json::from_str(&json).unwrap_or_default()
        } else {
            std::collections::HashMap::new()
        }
    }

    pub async fn count_by_status(pool: &SqlitePool) -> Result<Vec<(String, i64)>> {
        let rows: Vec<(String, i64)> =
            sqlx::query_as("SELECT status, COUNT(*) FROM downloads GROUP BY status")
                .fetch_all(pool)
                .await?;
        Ok(rows)
    }

    pub async fn update_range_support(
        pool: &SqlitePool,
        id: &str,
        supports_ranges: bool,
        total_connections: i64,
        file_size: Option<i64>,
    ) -> Result<()> {
        sqlx::query(
            r#"
            UPDATE downloads SET
                supports_ranges = ?2,
                total_connections = ?3,
                file_size = COALESCE(?4, file_size),
                updated_at = ?5
            WHERE id = ?1
            "#,
        )
        .bind(id)
        .bind(if supports_ranges { 1 } else { 0 })
        .bind(total_connections)
        .bind(file_size)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }
}

pub mod queues_repo {
    use super::*;

    pub async fn default_queue(pool: &SqlitePool) -> Result<Option<QueueRecord>> {
        let q = sqlx::query_as::<_, QueueRecord>(
            "SELECT * FROM queues WHERE id = 'main' LIMIT 1",
        )
        .fetch_optional(pool)
        .await?;

        if let Some(queue) = q {
            return Ok(Some(queue));
        }

        let first = sqlx::query_as::<_, QueueRecord>("SELECT * FROM queues LIMIT 1")
            .fetch_optional(pool)
            .await?;
        Ok(first)
    }

    pub async fn set_status(pool: &SqlitePool, id: &str, status: &str) -> Result<u64> {
        let affected = sqlx::query("UPDATE queues SET status = ?2, updated_at = ?3 WHERE id = ?1")
            .bind(id)
            .bind(status)
            .bind(now())
            .execute(pool)
            .await?
            .rows_affected();
        Ok(affected)
    }

    pub async fn set_max_concurrent(pool: &SqlitePool, id: &str, max: i64) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE queues SET max_concurrent_downloads = ?2, updated_at = ?3 WHERE id = ?1",
        )
        .bind(id)
        .bind(max)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(affected)
    }

    pub async fn set_schedule(
        pool: &SqlitePool,
        id: &str,
        start: Option<&str>,
        stop: Option<&str>,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE queues SET scheduled_start_at = ?2, scheduled_stop_at = ?3, updated_at = ?4 WHERE id = ?1",
        )
        .bind(id)
        .bind(start)
        .bind(stop)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(affected)
    }

    pub async fn set_schedule_grid(
        pool: &SqlitePool,
        id: &str,
        grid: Option<&str>,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE queues SET schedule_grid = ?2, updated_at = ?3 WHERE id = ?1",
        )
        .bind(id)
        .bind(grid)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(affected)
    }

    pub async fn set_alt_speed_limit(
        pool: &SqlitePool,
        id: &str,
        limit_bytes: i64,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE queues SET alt_speed_limit_bytes = ?2, updated_at = ?3 WHERE id = ?1",
        )
        .bind(id)
        .bind(limit_bytes)
        .bind(now())
        .execute(pool)
        .await?
        .rows_affected();
        Ok(affected)
    }

    pub async fn list_items(
        pool: &SqlitePool,
        queue_id: &str,
    ) -> Result<Vec<QueueItemWithDownloadRecord>> {
        let rows = sqlx::query_as::<_, QueueItemWithDownloadRecord>(
            r#"
            SELECT qi.id, qi.queue_id, qi.download_id, qi.position, qi.priority,
                   d.filename, d.file_size as total_bytes, d.status
            FROM queue_items qi
            JOIN downloads d ON d.id = qi.download_id
            WHERE qi.queue_id = ?1
            ORDER BY CASE qi.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
                     qi.position ASC
            "#,
        )
        .bind(queue_id)
        .fetch_all(pool)
        .await?;
        Ok(rows)
    }

    pub async fn dequeue_by_download(pool: &SqlitePool, download_id: &str) -> Result<u64> {
        let affected = sqlx::query("DELETE FROM queue_items WHERE download_id = ?1")
            .bind(download_id)
            .execute(pool)
            .await?
            .rows_affected();
        Ok(affected)
    }

    /// Queued downloads in launch order: priority (high → normal → low), then position.
    pub async fn list_queued_ids(pool: &SqlitePool, queue_id: &str) -> Result<Vec<String>> {
        let rows: Vec<(String,)> = sqlx::query_as(
            r#"
            SELECT qi.download_id
            FROM queue_items qi
            JOIN downloads d ON d.id = qi.download_id
            WHERE qi.queue_id = ?1 AND d.status = 'queued'
            ORDER BY CASE qi.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
                     qi.position ASC
            "#,
        )
        .bind(queue_id)
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(|r| r.0).collect())
    }

    /// Downloads currently occupying a concurrency slot.
    pub async fn count_active(pool: &SqlitePool) -> Result<i64> {
        let count: (i64,) = sqlx::query_as(
            "SELECT COUNT(*) FROM downloads
             WHERE status IN ('analyzing','waiting','downloading','retrying','verifying','merging')",
        )
        .fetch_one(pool)
        .await?;
        Ok(count.0)
    }

    pub async fn set_item_priority_by_download(
        pool: &SqlitePool,
        queue_id: &str,
        download_id: &str,
        priority: &str,
    ) -> Result<u64> {
        let affected = sqlx::query(
            "UPDATE queue_items SET priority = ?3 WHERE queue_id = ?1 AND download_id = ?2",
        )
        .bind(queue_id)
        .bind(download_id)
        .bind(priority)
        .execute(pool)
        .await?
        .rows_affected();
        Ok(affected)
    }

    pub async fn enqueue(
        pool: &SqlitePool,
        queue_id: &str,
        download_id: &str,
        priority: &str,
    ) -> Result<()> {
        let max_pos: (Option<i64>,) = sqlx::query_as(
            "SELECT MAX(position) FROM queue_items WHERE queue_id = ?1",
        )
        .bind(queue_id)
        .fetch_one(pool)
        .await?;

        let next_pos = max_pos.0.unwrap_or(0) + 1;
        let id = Uuid::new_v4().to_string();

        sqlx::query(
            r#"
            INSERT INTO queue_items (id, queue_id, download_id, position, priority, created_at)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6)
            ON CONFLICT(queue_id, download_id) DO UPDATE SET
                priority = excluded.priority,
                position = excluded.position
            "#,
        )
        .bind(id)
        .bind(queue_id)
        .bind(download_id)
        .bind(next_pos)
        .bind(priority)
        .bind(now())
        .execute(pool)
        .await?;

        Ok(())
    }

    pub async fn reorder(
        pool: &SqlitePool,
        queue_id: &str,
        ordered_download_ids: &[String],
    ) -> Result<()> {
        for (idx, download_id) in ordered_download_ids.iter().enumerate() {
            let pos = (idx + 1) as i64;
            sqlx::query(
                "UPDATE queue_items SET position = ?3 WHERE queue_id = ?1 AND download_id = ?2",
            )
            .bind(queue_id)
            .bind(download_id)
            .bind(pos)
            .execute(pool)
            .await?;
        }
        Ok(())
    }
}

pub mod parts_repo {
    use super::*;

    pub async fn list_parts(
        pool: &SqlitePool,
        download_id: &str,
    ) -> Result<Vec<DownloadPartRecord>> {
        let parts = sqlx::query_as::<_, DownloadPartRecord>(
            "SELECT * FROM download_parts WHERE download_id = ?1 ORDER BY part_index ASC",
        )
        .bind(download_id)
        .fetch_all(pool)
        .await?;
        Ok(parts)
    }

    pub async fn insert_parts(pool: &SqlitePool, parts: &[DownloadPartRecord]) -> Result<()> {
        for part in parts {
            sqlx::query(
                r#"
                INSERT OR REPLACE INTO download_parts (
                    id, download_id, part_index, start_byte, end_byte, current_byte, status, speed, worker_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                "#,
            )
            .bind(&part.id)
            .bind(&part.download_id)
            .bind(part.part_index)
            .bind(part.start_byte)
            .bind(part.end_byte)
            .bind(part.current_byte)
            .bind(&part.status)
            .bind(part.speed.unwrap_or(0))
            .bind(part.worker_id.unwrap_or(0))
            .execute(pool)
            .await?;
        }
        Ok(())
    }

    pub async fn update_part_progress(
        pool: &SqlitePool,
        part_id: &str,
        current_byte: i64,
        speed: i64,
        status: &str,
    ) -> Result<()> {
        sqlx::query(
            "UPDATE download_parts SET current_byte = ?2, speed = ?3, status = ?4 WHERE id = ?1",
        )
        .bind(part_id)
        .bind(current_byte)
        .bind(speed)
        .bind(status)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn delete_parts_for_download(pool: &SqlitePool, download_id: &str) -> Result<()> {
        sqlx::query("DELETE FROM download_parts WHERE download_id = ?1")
            .bind(download_id)
            .execute(pool)
            .await?;
        Ok(())
    }
}

pub mod stats_repo {
    use super::*;

    pub async fn bump(
        pool: &SqlitePool,
        date: &str,
        bytes: i64,
        completed: i64,
        failed: i64,
        speed: i64,
    ) -> Result<()> {
        let id = Uuid::new_v4().to_string();
        sqlx::query(
            r#"
            INSERT INTO statistics (id, date, downloaded_bytes, completed_downloads, failed_downloads, average_speed, peak_speed)
            VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
            ON CONFLICT(date) DO UPDATE SET
                downloaded_bytes = statistics.downloaded_bytes + excluded.downloaded_bytes,
                completed_downloads = statistics.completed_downloads + excluded.completed_downloads,
                failed_downloads = statistics.failed_downloads + excluded.failed_downloads,
                peak_speed = MAX(statistics.peak_speed, excluded.peak_speed)
            "#,
        )
        .bind(id)
        .bind(date)
        .bind(bytes)
        .bind(completed)
        .bind(failed)
        .bind(speed)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn record_peak(pool: &SqlitePool, date: &str, peak_bps: i64) -> Result<()> {
        let id = Uuid::new_v4().to_string();
        sqlx::query(
            r#"
            INSERT INTO statistics
                (id, date, downloaded_bytes, completed_downloads, failed_downloads, average_speed, peak_speed)
            VALUES (?1, ?2, 0, 0, 0, 0, ?3)
            ON CONFLICT(date) DO UPDATE SET
                peak_speed = MAX(statistics.peak_speed, excluded.peak_speed)
            "#,
        )
        .bind(id)
        .bind(date)
        .bind(peak_bps)
        .execute(pool)
        .await?;
        Ok(())
    }

    pub async fn get_day(pool: &SqlitePool, date: &str) -> Result<Option<StatisticRecord>> {
        let row = sqlx::query_as::<_, StatisticRecord>(
            "SELECT * FROM statistics WHERE date = ?1",
        )
        .bind(date)
        .fetch_optional(pool)
        .await?;
        Ok(row)
    }

    pub async fn get_range(
        pool: &SqlitePool,
        start_date: &str,
        end_date: &str,
    ) -> Result<Vec<StatisticRecord>> {
        let rows = sqlx::query_as::<_, StatisticRecord>(
            "SELECT * FROM statistics WHERE date >= ?1 AND date <= ?2 ORDER BY date ASC",
        )
        .bind(start_date)
        .bind(end_date)
        .fetch_all(pool)
        .await?;
        Ok(rows)
    }
}

pub mod settings_repo {
    use super::*;

    pub async fn get(pool: &SqlitePool, key: &str) -> Result<Option<String>> {
        let rec = sqlx::query_as::<_, SettingsRecord>("SELECT * FROM settings WHERE key = ?1")
            .bind(key)
            .fetch_optional(pool)
            .await?;
        Ok(rec.map(|r| r.value))
    }

    pub async fn set(pool: &SqlitePool, key: &str, value: &str) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO settings (key, value, updated_at)
            VALUES (?1, ?2, ?3)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
            "#,
        )
        .bind(key)
        .bind(value)
        .bind(now())
        .execute(pool)
        .await?;
        Ok(())
    }
}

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

    pub async fn insert_download(&self, record: &DownloadRecord) -> Result<()> {
        downloads_repo::insert(&self.pool, record).await
    }

    pub async fn get_download(&self, id: &str) -> Result<DownloadRecord> {
        downloads_repo::get(&self.pool, id)
            .await?
            .ok_or_else(|| GrabitError::NotFound(format!("Download {} not found", id)))
    }

    pub async fn list_downloads(&self, status: Option<&str>) -> Result<Vec<DownloadRecord>> {
        downloads_repo::list(&self.pool, status).await
    }

    pub async fn search_downloads(
        &self,
        query: &str,
        status_filter: Option<&str>,
        category_filter: Option<&str>,
        date_from: Option<i64>,
        date_to: Option<i64>,
        limit: u32,
        offset: u32,
    ) -> Result<Vec<DownloadRecord>> {
        downloads_repo::search(
            &self.pool,
            query,
            status_filter,
            category_filter,
            date_from,
            date_to,
            limit,
            offset,
        )
        .await
    }

    pub async fn update_download_progress(
        &self,
        id: &str,
        downloaded: i64,
        speed: i64,
        eta: Option<i64>,
    ) -> Result<()> {
        downloads_repo::apply_snapshot(&self.pool, id, "downloading", downloaded, speed, eta)
            .await?;
        Ok(())
    }

    pub async fn update_download_status(&self, id: &str, status: &str) -> Result<()> {
        downloads_repo::update_status(&self.pool, id, status).await
    }

    pub async fn update_download_error(&self, id: &str, code: &str, message: &str) -> Result<()> {
        downloads_repo::mark_failed(&self.pool, id, code, message).await
    }

    pub async fn complete_download(&self, id: &str, final_bytes: u64, checksum_verified: bool) -> Result<()> {
        downloads_repo::complete(&self.pool, id, final_bytes, checksum_verified).await
    }

    pub async fn update_download_checksum(
        &self,
        id: &str,
        algorithm: &str,
        expected: &str,
        verified: bool,
    ) -> Result<()> {
        downloads_repo::update_checksum(&self.pool, id, algorithm, expected, verified).await
    }

    pub async fn update_download_speed_limit(&self, id: &str, limit: Option<i64>) -> Result<()> {
        downloads_repo::update_speed_limit(&self.pool, id, limit).await
    }

    pub async fn delete_download(&self, id: &str) -> Result<()> {
        downloads_repo::delete(&self.pool, id).await
    }

    pub async fn save_download_headers(
        &self,
        id: &str,
        headers: &std::collections::HashMap<String, String>,
    ) -> Result<()> {
        downloads_repo::save_headers(&self.pool, id, headers).await
    }

    pub async fn get_download_headers(
        &self,
        id: &str,
    ) -> std::collections::HashMap<String, String> {
        downloads_repo::get_headers(&self.pool, id).await
    }

    pub async fn update_media_paths(
        &self,
        id: &str,
        subtitle_path: Option<&str>,
        thumbnail_path: Option<&str>,
    ) -> Result<()> {
        downloads_repo::update_media_paths(&self.pool, id, subtitle_path, thumbnail_path).await
    }

    pub async fn update_download_destination(&self, id: &str, destination: &str) -> Result<()> {
        downloads_repo::update_destination(&self.pool, id, destination).await
    }

    pub async fn insert_parts(&self, parts: &[DownloadPartRecord]) -> Result<()> {
        parts_repo::insert_parts(&self.pool, parts).await
    }

    pub async fn get_parts(&self, download_id: &str) -> Result<Vec<DownloadPartRecord>> {
        parts_repo::list_parts(&self.pool, download_id).await
    }

    pub async fn update_part_progress(
        &self,
        part_id: &str,
        current_byte: i64,
        speed: i64,
        status: &str,
    ) -> Result<()> {
        parts_repo::update_part_progress(&self.pool, part_id, current_byte, speed, status).await
    }

    pub async fn delete_parts(&self, download_id: &str) -> Result<()> {
        parts_repo::delete_parts_for_download(&self.pool, download_id).await
    }

    pub async fn update_range_support(
        &self,
        id: &str,
        supports_ranges: bool,
        total_connections: i64,
        file_size: Option<i64>,
    ) -> Result<()> {
        downloads_repo::update_range_support(&self.pool, id, supports_ranges, total_connections, file_size).await
    }

    pub async fn get_setting(&self, key: &str) -> Result<Option<String>> {
        settings_repo::get(&self.pool, key).await
    }

    pub async fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        settings_repo::set(&self.pool, key, value).await
    }

    pub async fn record_daily_stats(
        &self,
        date: &str,
        bytes: i64,
        completed: i64,
        failed: i64,
    ) -> Result<()> {
        stats_repo::bump(&self.pool, date, bytes, completed, failed, 0).await
    }

    pub async fn get_statistics(&self, limit: i64) -> Result<Vec<StatisticRecord>> {
        let end_date = chrono::Utc::now().format("%Y-%m-%d").to_string();
        let start_date = (chrono::Utc::now() - chrono::Duration::days(limit))
            .format("%Y-%m-%d")
            .to_string();
        stats_repo::get_range(&self.pool, &start_date, &end_date).await
    }

    pub async fn list_categories(&self) -> Result<Vec<CategoryRecord>> {
        let cats =
            sqlx::query_as::<_, CategoryRecord>("SELECT * FROM categories ORDER BY name ASC")
                .fetch_all(&self.pool)
                .await?;
        Ok(cats)
    }
}

pub type Database = Repository;
