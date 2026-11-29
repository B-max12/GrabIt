use super::manager::{in_window, parse_hhmm};
use crate::database::init_in_memory_db;
use crate::database::models::DownloadRecord;
use crate::database::repository::{downloads_repo, queues_repo};
use crate::downloader::DownloadManager;
use crate::queue::QueueManager;
use crate::settings::SettingsManager;
use std::sync::Arc;
use tokio::sync::Notify;

#[test]
fn test_hhmm_parsing() {
    assert_eq!(parse_hhmm("02:00"), Some((2, 0)));
    assert_eq!(parse_hhmm("23:59"), Some((23, 59)));
    assert_eq!(parse_hhmm("24:00"), None);
    assert_eq!(parse_hhmm("12:60"), None);
    assert_eq!(parse_hhmm("ab:cd"), None);
}

#[test]
fn test_window_math() {
    assert!(in_window((3, 0), (2, 0), (8, 0)));
    assert!(!in_window((9, 0), (2, 0), (8, 0)));
    assert!(!in_window((8, 0), (2, 0), (8, 0))); // stop is exclusive
    assert!(in_window((7, 59), (2, 0), (8, 0)));
    // Midnight-crossing window: 22:00–06:00
    assert!(in_window((23, 30), (22, 0), (6, 0)));
    assert!(in_window((3, 0), (22, 0), (6, 0)));
    assert!(!in_window((12, 0), (22, 0), (6, 0)));
}

#[tokio::test]
async fn test_queue_ordering_by_priority_then_position() {
    let repo = init_in_memory_db().await.unwrap();

    // Create 3 dummy downloads
    for id in &["d1", "d2", "d3"] {
        let rec = DownloadRecord {
            id: id.to_string(),
            url: format!("https://example.com/{}", id),
            filename: format!("{}.bin", id),
            destination: "/tmp".to_string(),
            file_size: Some(100),
            downloaded_bytes: 0,
            status: "queued".to_string(),
            category: "other".to_string(),
            mime_type: None,
            etag: None,
            last_modified: None,
            error_message: None,
            error_code: None,
            retries: 0,
            max_retries: 3,
            connections: 4,
            speed: 0,
            eta: None,
            checksum_algorithm: None,
            checksum_expected: None,
            checksum_verified: 0,
            created_at: 100,
            updated_at: 100,
            completed_at: None,
            supports_ranges: None,
            total_connections: Some(4),
            subtitle_path: None,
            thumbnail_path: None,
            torrent_info_hash: None,
            torrent_total_pieces: None,
            torrent_completed_pieces: None,
            speed_limit_bytes: None,
        };
        downloads_repo::insert(repo.pool(), &rec).await.unwrap();
    }

    let default_q = queues_repo::default_queue(repo.pool()).await.unwrap().unwrap();

    // Enqueue: d1 as Normal, d2 as Low, d3 as High
    queues_repo::enqueue(repo.pool(), &default_q.id, "d1", "normal").await.unwrap();
    queues_repo::enqueue(repo.pool(), &default_q.id, "d2", "low").await.unwrap();
    queues_repo::enqueue(repo.pool(), &default_q.id, "d3", "high").await.unwrap();

    let queued = queues_repo::list_queued_ids(repo.pool(), &default_q.id).await.unwrap();
    // High (d3) -> Normal (d1) -> Low (d2)
    assert_eq!(queued, vec!["d3", "d1", "d2"]);

    let items = queues_repo::list_items(repo.pool(), &default_q.id).await.unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[0].download_id, "d3");
    assert_eq!(items[1].download_id, "d1");
    assert_eq!(items[2].download_id, "d2");
}

#[tokio::test]
async fn test_queue_manager_set_schedule() {
    let repo = init_in_memory_db().await.unwrap();
    let settings_mgr = SettingsManager::load(repo.clone()).await.unwrap();
    let engine = DownloadManager::new(None, repo.clone(), settings_mgr, 3);
    let wake = Arc::new(Notify::new());
    let queue_mgr = QueueManager::new(
        &repo,
        engine,
        wake,
        Arc::new(|| {}),
        Arc::new(|| {}),
    );

    // Valid schedule
    assert!(queue_mgr.set_schedule(Some("02:00".into()), Some("06:00".into())).await.is_ok());

    // Same start & stop
    assert!(queue_mgr.set_schedule(Some("02:00".into()), Some("02:00".into())).await.is_err());

    // Invalid time
    assert!(queue_mgr.set_schedule(Some("25:00".into()), Some("06:00".into())).await.is_err());

    // Clear schedule
    assert!(queue_mgr.set_schedule(None, None).await.is_ok());
}
