use crate::errors::Result;
use sqlx::{Pool, Sqlite};

pub const MIGRATION_001: &str = include_str!("../../migrations/001_initial.sql");
pub const MIGRATION_002: &str = include_str!("../../migrations/002_indexes.sql");
pub const MIGRATION_003: &str = include_str!("../../migrations/003_settings.sql");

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
    ];

    for (name, sql) in migrations {
        let applied: Option<(i64,)> = sqlx::query_as("SELECT id FROM _migrations WHERE name = ?")
            .bind(name)
            .fetch_optional(pool)
            .await?;

        if applied.is_none() {
            tracing::info!("Applying migration: {}", name);
            // Execute statements
            for statement in sql.split(';') {
                let trimmed = statement.trim();
                if !trimmed.is_empty() {
                    sqlx::query(trimmed).execute(pool).await?;
                }
            }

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
