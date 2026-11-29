pub mod migrations;
pub mod models;
pub mod repository;

use crate::errors::Result;
pub use repository::{Database, Repository};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::{Pool, Sqlite};
use std::path::Path;
use std::str::FromStr;

pub async fn init_db(database_path: &Path) -> Result<Repository> {
    if let Some(parent) = database_path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    let conn_str = format!("sqlite://{}", database_path.to_string_lossy());
    let opts = SqliteConnectOptions::from_str(&conn_str)?
        .create_if_missing(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal)
        .synchronous(sqlx::sqlite::SqliteSynchronous::Normal)
        .busy_timeout(std::time::Duration::from_secs(5))
        .foreign_keys(true);

    let pool: Pool<Sqlite> = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await?;

    migrations::run_migrations(&pool).await?;

    Ok(Repository::new(pool))
}

pub async fn init_in_memory_db() -> Result<Repository> {
    let opts = SqliteConnectOptions::from_str("sqlite::memory:")?
        .foreign_keys(true);

    let pool: Pool<Sqlite> = SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opts)
        .await?;

    migrations::run_migrations(&pool).await?;

    Ok(Repository::new(pool))
}
