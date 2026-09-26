use std::path::{Path, PathBuf};
use tokio::fs::{self, File, OpenOptions};

pub fn part_file_path(final_path: &Path) -> PathBuf {
    let mut s = final_path.as_os_str().to_os_string();
    s.push(".aurelis.part");
    PathBuf::from(s)
}

pub async fn open_part_file_for_write(path: &Path) -> std::io::Result<File> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).await?;
    }

    OpenOptions::new()
        .create(true)
        .write(true)
        .read(true)
        .truncate(false)
        .open(path)
        .await
}

pub async fn finalize_part_file(part_path: &Path, final_path: &Path) -> std::io::Result<()> {
    if final_path.exists() {
        fs::remove_file(final_path).await?;
    }
    fs::rename(part_path, final_path).await
}
