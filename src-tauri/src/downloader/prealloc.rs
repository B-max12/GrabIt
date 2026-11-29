use fs4::fs_std::FileExt;
use std::path::Path;

/// Preallocates disk space for a file to prevent fragmentation and guarantee space.
/// Uses OS-level fallocate / SetFileValidData via fs4, falling back to set_len.
pub fn preallocate_file(path: &Path, len: u64) -> std::io::Result<()> {
    if len == 0 {
        return Ok(());
    }

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let file = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(false)
        .open(path)?;

    if let Err(err) = file.allocate(len) {
        tracing::debug!(
            "fs4 allocate failed ({}), falling back to file.set_len({})",
            err,
            len
        );
        file.set_len(len)?;
    }

    Ok(())
}
