use std::sync::Mutex;
use chrono::Local;
use sqlx::SqlitePool;

use crate::database::repository::stats_repo;

pub const SAMPLE_INTERVAL: std::time::Duration = std::time::Duration::from_secs(5);

struct Session {
    day: String,
    peak: u64,
    active_ms: u64,
    last_avg_ms: u64,
}

pub struct StatsRecorder {
    pool: SqlitePool,
    session: Mutex<Session>,
}

fn today() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

impl StatsRecorder {
    pub fn new(pool: &SqlitePool) -> Self {
        Self {
            pool: pool.clone(),
            session: Mutex::new(Session {
                day: today(),
                peak: 0,
                active_ms: 0,
                last_avg_ms: 0,
            }),
        }
    }

    pub async fn record_terminal(&self, bytes: u64, success: bool) {
        let day = today();
        let (completed, failed) = if success { (1, 0) } else { (0, 1) };
        let _ = stats_repo::bump(&self.pool, &day, bytes as i64, completed, failed, 0).await;
    }

    pub async fn sample_speed(&self, current_bps: u64) {
        let day = today();
        let mut session = self.session.lock().unwrap();
        if session.day != day {
            session.day = day.clone();
            session.peak = 0;
            session.active_ms = 0;
            session.last_avg_ms = 0;
        }

        if current_bps > 0 {
            session.active_ms += SAMPLE_INTERVAL.as_millis() as u64;
            if current_bps > session.peak {
                session.peak = current_bps;
                let pool = self.pool.clone();
                let day_clone = day.clone();
                tokio::spawn(async move {
                    let _ = stats_repo::record_peak(&pool, &day_clone, current_bps as i64).await;
                });
            }
        }
    }
}
