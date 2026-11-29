use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use zip::ZipArchive;

use crate::errors::{GrabitError, Result};
use crate::filesystem::resolve_download_directory;

pub const CHROME_EXT_ZIP: &[u8] = include_bytes!("../../resources/ext-chrome.zip");
pub const FIREFOX_EXT_ZIP: &[u8] = include_bytes!("../../resources/ext-firefox.zip");
const BUNDLE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Returns the visible, Flatpak-accessible directory where Grabit unpacks
/// companion browser extensions (`~/Downloads/GrabitExtension`).
pub fn extension_base_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(profile) = std::env::var("USERPROFILE") {
            return PathBuf::from(profile).join("Downloads").join("GrabitExtension");
        }
        if let Ok(appdata) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(appdata).join("Grabit").join("GrabitExtension");
        }
        return PathBuf::from("./downloads/GrabitExtension");
    }
    #[cfg(not(target_os = "windows"))]
    {
        resolve_download_directory("Downloads").join("GrabitExtension")
    }
}

fn unpack_zip(bytes: &[u8], dest_dir: &Path) -> Result<()> {
    if dest_dir.exists() {
        let _ = std::fs::remove_dir_all(dest_dir);
    }
    std::fs::create_dir_all(dest_dir)?;

    let reader = Cursor::new(bytes);
    let mut archive = ZipArchive::new(reader).map_err(|e| GrabitError::Custom {
        code: "ERR_EXT_ARCHIVE".into(),
        message: format!("Failed to open embedded extension zip: {}", e),
    })?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| GrabitError::Custom {
            code: "ERR_EXT_ARCHIVE".into(),
            message: e.to_string(),
        })?;
        let Some(rel_path) = file.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let out_path = dest_dir.join(rel_path);
        if file.is_dir() {
            std::fs::create_dir_all(&out_path)?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut buf = Vec::new();
            file.read_to_end(&mut buf)?;
            std::fs::write(&out_path, &buf)?;
        }
    }
    Ok(())
}

/// Ensures bundled Chrome and Firefox extensions are extracted on disk for the current version.
pub fn ensure_extracted_extensions() -> Result<PathBuf> {
    let base = extension_base_dir();
    std::fs::create_dir_all(&base)?;

    let version_file = base.join(".version");
    let current = std::fs::read_to_string(&version_file).unwrap_or_default();
    let chrome_dir = base.join("chrome");
    let firefox_dir = base.join("firefox");

    let needs_extract = current.trim() != BUNDLE_VERSION
        || !chrome_dir.join("manifest.json").exists()
        || !firefox_dir.join("manifest.json").exists();

    if needs_extract {
        unpack_zip(CHROME_EXT_ZIP, &chrome_dir)?;
        unpack_zip(FIREFOX_EXT_ZIP, &firefox_dir)?;
        let _ = std::fs::write(base.join("grabit.chrome.zip"), CHROME_EXT_ZIP);
        let _ = std::fs::write(base.join("grabit.firefox.xpi"), FIREFOX_EXT_ZIP);
        let _ = std::fs::write(&version_file, BUNDLE_VERSION);
    }

    Ok(base)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn embedded_extension_zips_have_manifest() {
        let chrome = ZipArchive::new(Cursor::new(CHROME_EXT_ZIP)).unwrap();
        assert!(chrome.file_names().any(|n| n == "manifest.json"));
        let firefox = ZipArchive::new(Cursor::new(FIREFOX_EXT_ZIP)).unwrap();
        assert!(firefox.file_names().any(|n| n == "manifest.json"));
    }
}
