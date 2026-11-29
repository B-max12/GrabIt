use crate::errors::{GrabitError, Result};
use std::fs::File;
use std::path::{Path, PathBuf};

pub fn is_archive_file(path: &Path) -> bool {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_lowercase();

    if name.ends_with(".tar.gz") || name.ends_with(".tgz") || name.ends_with(".tar.xz") {
        return true;
    }

    matches!(ext.as_str(), "zip" | "tar" | "gz" | "7z" | "rar")
}

pub fn extract_archive(archive_path: &Path, delete_after: bool) -> Result<PathBuf> {
    if !archive_path.is_file() {
        return Err(GrabitError::NotFound(format!(
            "Archive file not found: {:?}",
            archive_path
        )));
    }

    let parent = archive_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = archive_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("extracted");

    // Clean stem if .tar.gz
    let clean_stem = if stem.to_lowercase().ends_with(".tar") {
        &stem[..stem.len() - 4]
    } else {
        stem
    };

    let target_dir = parent.join(clean_stem);
    std::fs::create_dir_all(&target_dir)?;

    let name = archive_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_lowercase();

    let ext = archive_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    if ext == "zip" {
        extract_zip(archive_path, &target_dir)?;
    } else if name.ends_with(".tar.gz") || name.ends_with(".tgz") {
        extract_tar_gz(archive_path, &target_dir)?;
    } else if ext == "tar" {
        extract_tar(archive_path, &target_dir)?;
    } else if ext == "7z" || ext == "rar" {
        extract_system_fallback(archive_path, &target_dir)?;
    } else {
        return Err(GrabitError::Custom {
            code: "ERR_UNSUPPORTED_ARCHIVE".into(),
            message: format!("Unsupported archive format: {:?}", archive_path),
        });
    }

    if delete_after {
        let _ = std::fs::remove_file(archive_path);
    }

    Ok(target_dir)
}

fn extract_zip(archive_path: &Path, target_dir: &Path) -> Result<()> {
    let file = File::open(archive_path)?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| GrabitError::Custom {
        code: "ERR_ZIP".into(),
        message: format!("Failed to read zip archive: {}", e),
    })?;

    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| GrabitError::Custom {
            code: "ERR_ZIP_ENTRY".into(),
            message: format!("Failed to read zip entry: {}", e),
        })?;

        let entry_path = match entry.enclosed_name() {
            Some(p) => target_dir.join(p),
            None => continue, // Prevent Zip Slip
        };

        if entry.is_dir() {
            std::fs::create_dir_all(&entry_path)?;
        } else {
            if let Some(parent) = entry_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out = File::create(&entry_path)?;
            std::io::copy(&mut entry, &mut out)?;
        }
    }

    Ok(())
}

fn extract_tar_gz(archive_path: &Path, target_dir: &Path) -> Result<()> {
    let file = File::open(archive_path)?;
    let tar = flate2::read::GzDecoder::new(file);
    let mut archive = tar::Archive::new(tar);
    archive.unpack(target_dir).map_err(|e| GrabitError::Custom {
        code: "ERR_TAR_GZ".into(),
        message: format!("Failed to extract tar.gz archive: {}", e),
    })?;
    Ok(())
}

fn extract_tar(archive_path: &Path, target_dir: &Path) -> Result<()> {
    let file = File::open(archive_path)?;
    let mut archive = tar::Archive::new(file);
    archive.unpack(target_dir).map_err(|e| GrabitError::Custom {
        code: "ERR_TAR".into(),
        message: format!("Failed to extract tar archive: {}", e),
    })?;
    Ok(())
}

fn extract_system_fallback(archive_path: &Path, target_dir: &Path) -> Result<()> {
    let ext = archive_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();

    let mut cmd = if ext == "7z" {
        std::process::Command::new("7z")
    } else {
        std::process::Command::new("unrar")
    };

    if ext == "7z" {
        cmd.arg("x")
            .arg("-y")
            .arg(format!("-o{}", target_dir.display()))
            .arg(archive_path);
    } else {
        cmd.arg("x")
            .arg("-y")
            .arg(archive_path)
            .arg(target_dir);
    }

    let status = cmd.status().map_err(|e| GrabitError::Custom {
        code: "ERR_EXEC".into(),
        message: format!("System extraction utility ({}) failed: {}", ext, e),
    })?;

    if !status.success() {
        return Err(GrabitError::Custom {
            code: "ERR_EXTRACT_FAILED".into(),
            message: format!("External extractor for {} returned status {}", ext, status),
        });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn test_is_archive_detection() {
        assert!(is_archive_file(Path::new("archive.zip")));
        assert!(is_archive_file(Path::new("archive.tar.gz")));
        assert!(is_archive_file(Path::new("archive.tgz")));
        assert!(is_archive_file(Path::new("archive.7z")));
        assert!(is_archive_file(Path::new("archive.rar")));

        assert!(!is_archive_file(Path::new("video.mp4")));
        assert!(!is_archive_file(Path::new("document.pdf")));
    }

    #[test]
    fn test_zip_extraction_roundtrip() {
        let temp_dir = std::env::temp_dir().join("grabit_test_extract");
        let _ = std::fs::remove_dir_all(&temp_dir);
        std::fs::create_dir_all(&temp_dir).unwrap();

        let zip_path = temp_dir.join("test.zip");
        {
            let file = File::create(&zip_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file("hello.txt", options).unwrap();
            zip.write_all(b"Hello from Grabit!").unwrap();
            zip.finish().unwrap();
        }

        let extracted = extract_archive(&zip_path, false).unwrap();
        let hello_txt = extracted.join("hello.txt");
        assert!(hello_txt.is_file());
        let content = std::fs::read_to_string(hello_txt).unwrap();
        assert_eq!(content, "Hello from Grabit!");

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
