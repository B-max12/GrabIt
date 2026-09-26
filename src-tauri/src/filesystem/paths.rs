use std::path::{Path, PathBuf};

pub fn resolve_download_directory(custom: &str) -> PathBuf {
    let trimmed = custom.trim();
    if !trimmed.is_empty() && trimmed != "Downloads" {
        let p = PathBuf::from(trimmed);
        if p.is_absolute() {
            return p;
        }
    }

    if let Ok(home) = std::env::var("HOME") {
        let downloads = PathBuf::from(home).join("Downloads");
        return downloads;
    }

    PathBuf::from("./downloads")
}

pub fn ensure_directory_exists(dir: &Path) -> std::io::Result<()> {
    if !dir.exists() {
        std::fs::create_dir_all(dir)?;
    }
    Ok(())
}
