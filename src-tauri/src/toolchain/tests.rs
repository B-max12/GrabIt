#[cfg(test)]
mod tests {
    use crate::toolchain::manager::ToolchainManager;
    use crate::toolchain::platforms::{binary_filename, current_os, ytdlp_download_url, PlatformOs};
    use crate::toolchain::versions::is_version_newer;

    #[test]
    fn test_binary_filename() {
        let name = binary_filename("yt-dlp");
        if current_os() == PlatformOs::Windows {
            assert_eq!(name, "yt-dlp.exe");
        } else {
            assert_eq!(name, "yt-dlp");
        }
    }

    #[test]
    fn test_download_urls_exist() {
        let url = ytdlp_download_url();
        assert!(url.is_some());
        assert!(url.unwrap().contains("github.com/yt-dlp/yt-dlp"));
    }

    #[test]
    fn test_version_newer() {
        assert!(is_version_newer("2025.01.26", "2024.12.23"));
        assert!(!is_version_newer("2025.01.26", "2025.01.26"));
        assert!(!is_version_newer("v2025.01.26", "2025.01.26"));
        assert!(!is_version_newer("", "2025.01.26"));
    }

    #[test]
    fn test_manager_prioritizes_managed_bin_dir() {
        let temp_dir = std::env::temp_dir().join(format!("grabit_test_toolchain_{}", uuid::Uuid::new_v4()));
        let _ = std::fs::create_dir_all(&temp_dir);

        let dummy_ytdlp = temp_dir.join(binary_filename("yt-dlp"));
        std::fs::write(&dummy_ytdlp, b"dummy").unwrap();

        let mgr = ToolchainManager::new(temp_dir.clone());
        let found = mgr.find_ytdlp();
        assert_eq!(found, Some(dummy_ytdlp));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_candidate_app_data_dirs() {
        use crate::toolchain::platforms::candidate_app_data_dirs;
        let dirs = candidate_app_data_dirs();
        if !dirs.is_empty() {
            let first = &dirs[0];
            assert!(first.to_string_lossy().contains("app.grabit.desktop"));
        }
    }
}
