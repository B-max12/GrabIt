#[cfg(test)]
mod tests {
    use crate::database::init_in_memory_db;
    use crate::database::models::DownloadRecord;
    use crate::downloader::progress::SpeedTracker;
    use crate::filesystem::{resolve_unique_path, sanitize_filename};
    use crate::network::{create_range_header, validate_download_url};
    use crate::settings::SettingsManager;
    use reqwest::header::RANGE;

    #[test]
    fn test_sanitize_filename() {
        assert_eq!(sanitize_filename("valid_name.zip"), "valid_name.zip");
        assert_eq!(sanitize_filename("bad/path\\test?.mkv"), "badpathtest.mkv");
        assert_eq!(sanitize_filename("   "), "download");
    }

    #[test]
    fn test_unique_filename_resolution() {
        let temp_dir = std::env::temp_dir();
        let p = resolve_unique_path(&temp_dir, "non_existent_file_grabit_test.tmp");
        assert!(p.to_str().unwrap().contains("non_existent_file_grabit_test.tmp"));
    }

    #[test]
    fn test_url_validation() {
        assert!(validate_download_url("https://example.com/file.zip").is_ok());
        assert!(validate_download_url("http://example.com/file.zip").is_ok());
        assert!(validate_download_url("ftp://example.com/file.zip").is_err());
        assert!(validate_download_url("file:///etc/passwd").is_err());
        assert!(validate_download_url("javascript:alert(1)").is_err());
    }

    #[test]
    fn test_range_header() {
        let h1 = create_range_header(100, None);
        assert_eq!(h1.get(RANGE).unwrap(), "bytes=100-");

        let h2 = create_range_header(50, Some(200));
        assert_eq!(h2.get(RANGE).unwrap(), "bytes=50-200");
    }

    #[test]
    fn test_speed_tracker_eta() {
        let tracker = SpeedTracker::new(0);
        assert_eq!(tracker.calculate_eta(100, None), None);
        // speed is initially 0
        assert_eq!(tracker.calculate_eta(100, Some(500)), None);
    }

    #[tokio::test]
    async fn test_in_memory_database_and_repository() {
        let repo = init_in_memory_db().await.expect("Migrations must succeed");

        let dl = DownloadRecord {
            id: "test-id-1".to_string(),
            url: "https://example.com/archive.tar.gz".to_string(),
            filename: "archive.tar.gz".to_string(),
            destination: "/tmp/archive.tar.gz".to_string(),
            file_size: Some(1024000),
            downloaded_bytes: 0,
            status: "queued".to_string(),
            category: "archives".to_string(),
            mime_type: Some("application/gzip".to_string()),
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
            created_at: 1700000000,
            updated_at: 1700000000,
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

        repo.insert_download(&dl).await.expect("Insert download");

        let fetched = repo.get_download("test-id-1").await.expect("Fetch download");
        assert_eq!(fetched.filename, "archive.tar.gz");
        assert_eq!(fetched.status, "queued");

        repo.update_download_status("test-id-1", "downloading").await.expect("Update status");
        let updated = repo.get_download("test-id-1").await.unwrap();
        assert_eq!(updated.status, "downloading");

        let list = repo.list_downloads(None).await.expect("List downloads");
        assert_eq!(list.len(), 1);

        repo.delete_download("test-id-1").await.expect("Delete download");
        assert!(repo.get_download("test-id-1").await.is_err());
    }

    #[tokio::test]
    async fn test_settings_persistence() {
        let repo = init_in_memory_db().await.expect("Migrations must succeed");
        let mgr = SettingsManager::load(repo).await.expect("Settings load");

        let current = mgr.get().await;
        assert_eq!(current.theme, "dark");
        assert!(current.telemetry_disabled);

        let mut modified = current.clone();
        modified.accent_color = "fjord".to_string();
        mgr.save(modified).await.expect("Settings save");

        let reloaded = mgr.get().await;
        assert_eq!(reloaded.accent_color, "fjord");
        assert!(reloaded.telemetry_disabled);
    }
}
