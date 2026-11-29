use chrono::{Duration, Local};
use serde::Serialize;
use tauri::State;

use crate::database::repository::stats_repo;
use crate::database::Database;
use crate::errors::GrabitError;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatDayDto {
    pub date: String,
    pub downloaded_bytes: i64,
    pub completed: i64,
    pub failed: i64,
    pub average_speed: i64,
    pub peak_speed: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatisticsSummary {
    pub total_bytes: i64,
    pub completed: i64,
    pub failed: i64,
    pub average_speed: i64,
    pub peak_speed: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatisticsDto {
    pub days: Vec<StatDayDto>,
    pub total_bytes: i64,
    pub completed: i64,
    pub failed: i64,
    pub average_speed: i64,
    pub peak_speed: i64,
    pub summary: StatisticsSummary,
}

fn local_date(days_ago: i64) -> String {
    (Local::now() - Duration::days(days_ago)).format("%Y-%m-%d").to_string()
}

#[tauri::command]
pub async fn get_statistics(
    db: State<'_, Database>,
    range_days: i64,
) -> Result<StatisticsDto, GrabitError> {
    let range = range_days.clamp(1, 365);
    let start_date = local_date(range - 1);
    let end_date = local_date(0);
    let rows = stats_repo::get_range(db.pool(), &start_date, &end_date).await?;

    let mut total_bytes = 0i64;
    let mut completed = 0i64;
    let mut failed = 0i64;
    let mut peak = 0i64;
    let mut average_sum = 0i64;
    let mut average_count = 0i64;

    let days: Vec<StatDayDto> = rows
        .into_iter()
        .map(|row| {
            total_bytes += row.downloaded_bytes;
            completed += row.completed_downloads;
            failed += row.failed_downloads;
            if row.peak_speed > peak {
                peak = row.peak_speed;
            }
            if row.average_speed > 0 {
                average_sum += row.average_speed;
                average_count += 1;
            }

            StatDayDto {
                date: row.date,
                downloaded_bytes: row.downloaded_bytes,
                completed: row.completed_downloads,
                failed: row.failed_downloads,
                average_speed: row.average_speed,
                peak_speed: row.peak_speed,
            }
        })
        .collect();

    let average_speed = if average_count > 0 {
        average_sum / average_count
    } else {
        0
    };

    let summary = StatisticsSummary {
        total_bytes,
        completed,
        failed,
        average_speed,
        peak_speed: peak,
    };

    Ok(StatisticsDto {
        days,
        total_bytes,
        completed,
        failed,
        average_speed,
        peak_speed: peak,
        summary,
    })
}
