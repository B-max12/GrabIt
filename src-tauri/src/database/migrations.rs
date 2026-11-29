use crate::errors::Result;
use sqlx::{Pool, Sqlite};

pub const MIGRATION_001: &str = include_str!("../../migrations/001_initial.sql");
pub const MIGRATION_002: &str = include_str!("../../migrations/002_indexes.sql");
pub const MIGRATION_003: &str = include_str!("../../migrations/003_settings.sql");
pub const MIGRATION_004: &str = include_str!("../../migrations/004_chunk_engine.sql");
pub const MIGRATION_005: &str = include_str!("../../migrations/005_media_options.sql");
pub const MIGRATION_006: &str = include_str!("../../migrations/006_schedule_grid.sql");
pub const MIGRATION_007: &str = include_str!("../../migrations/007_torrent.sql");
pub const MIGRATION_008: &str = include_str!("../../migrations/008_search_index.sql");
pub const MIGRATION_009: &str = include_str!("../../migrations/009_per_download_limits.sql");
pub const MIGRATION_010: &str = include_str!("../../migrations/010_download_headers.sql");

pub async fn run_migrations(pool: &Pool<Sqlite>) -> Result<()> {
    // Migration tracking table
    sqlx::query(
        "CREATE TABLE IF NOT EXISTS _migrations (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            applied_at INTEGER NOT NULL
        );"
    )
    .execute(pool)
    .await?;

    let migrations = [
        ("001_initial.sql", MIGRATION_001),
        ("002_indexes.sql", MIGRATION_002),
        ("003_settings.sql", MIGRATION_003),
        ("004_chunk_engine.sql", MIGRATION_004),
        ("005_media_options.sql", MIGRATION_005),
        ("006_schedule_grid.sql", MIGRATION_006),
        ("007_torrent.sql", MIGRATION_007),
        ("008_search_index.sql", MIGRATION_008),
        ("009_per_download_limits.sql", MIGRATION_009),
        ("010_download_headers.sql", MIGRATION_010),
    ];

    for (name, sql) in migrations {
        let applied: Option<(i64,)> = sqlx::query_as("SELECT id FROM _migrations WHERE name = ?")
            .bind(name)
            .fetch_optional(pool)
            .await?;

        if applied.is_none() {
            tracing::info!("Applying migration: {}", name);
            sqlx::raw_sql(sql).execute(pool).await?;

            let now = chrono::Utc::now().timestamp();
            sqlx::query("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)")
                .bind(name)
                .bind(now)
                .execute(pool)
                .await?;
        }
    }

    Ok(())
}
