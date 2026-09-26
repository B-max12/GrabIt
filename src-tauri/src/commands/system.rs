use crate::errors::{AurelisError, Result};
use crate::filesystem::get_available_disk_space;
use serde::Serialize;
use std::path::Path;

#[derive(Serialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub zero_telemetry: bool,
    pub platform: String,
}

#[tauri::command]
pub fn ping() -> String {
    "pong".to_string()
}

#[tauri::command]
pub fn get_app_info() -> AppInfo {
    AppInfo {
        name: "Aurelis".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        zero_telemetry: true,
        platform: std::env::consts::OS.to_string(),
    }
}

#[tauri::command]
pub fn check_disk_space(path: Option<String>) -> Result<u64> {
    let target = match path {
        Some(p) => std::path::PathBuf::from(p),
        None => std::path::PathBuf::from("."),
    };
    get_available_disk_space(&target)
}

#[tauri::command]
pub async fn open_file(path: String) -> Result<()> {
    #[cfg(target_os = "linux")]
    {
        tokio::process::Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    #[cfg(target_os = "windows")]
    {
        tokio::process::Command::new("cmd")
            .args(["/C", "start", "", &path])
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    #[cfg(target_os = "macos")]
    {
        tokio::process::Command::new("open")
            .arg(&path)
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn open_folder(path: String) -> Result<()> {
    let p = Path::new(&path);
    let folder = if p.is_dir() {
        p
    } else {
        p.parent().unwrap_or_else(|| Path::new("."))
    };

    #[cfg(target_os = "linux")]
    {
        tokio::process::Command::new("xdg-open")
            .arg(folder)
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    #[cfg(target_os = "windows")]
    {
        tokio::process::Command::new("explorer")
            .arg(folder)
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    #[cfg(target_os = "macos")]
    {
        tokio::process::Command::new("open")
            .arg(folder)
            .spawn()
            .map_err(AurelisError::Io)?;
    }
    Ok(())
}
