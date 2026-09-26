use crate::errors::{AurelisError, Result};
use std::path::Path;

pub fn get_available_disk_space(path: &Path) -> Result<u64> {
    let check_dir = if path.is_dir() {
        path
    } else {
        path.parent().unwrap_or_else(|| Path::new("."))
    };

    if !check_dir.exists() {
        if let Some(parent) = check_dir.parent() {
            if parent.exists() {
                return fs4::available_space(parent).map_err(AurelisError::Io);
            }
        }
        return fs4::available_space(Path::new(".")).map_err(AurelisError::Io);
    }

    fs4::available_space(check_dir).map_err(AurelisError::Io)
}

pub fn ensure_sufficient_space(path: &Path, required_bytes: u64, min_free: u64) -> Result<()> {
    let available = get_available_disk_space(path)?;
    if available < required_bytes + min_free {
        return Err(AurelisError::InsufficientDiskSpace {
            required: required_bytes + min_free,
            available,
        });
    }
    Ok(())
}
