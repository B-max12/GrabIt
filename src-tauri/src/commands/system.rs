use std::path::{Path, PathBuf};
use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::database::repository::downloads_repo;
use crate::database::Database;
use crate::errors::{GrabitError, Result};
use crate::filesystem::{get_available_disk_space, resolve_download_directory};
use crate::settings::SettingsManager;

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliLaunchInfo {
    pub is_mini: bool,
    pub download_id: Option<String>,
}

#[tauri::command]
pub fn get_cli_launch_info(state: State<'_, CliLaunchInfo>) -> CliLaunchInfo {
    (*state).clone()
}

#[tauri::command]
pub fn close_mini_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    }
}

#[tauri::command]
pub fn expand_to_full_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_resizable(true);
        let _ = win.set_size(tauri::Size::Logical(tauri::LogicalSize { width: 1120.0, height: 760.0 }));
        let _ = win.center();
        let _ = win.set_title("Grabit");
    }
}

#[derive(Serialize)]
pub struct AppInfo {
    pub name: &'static str,
    pub version: &'static str,
    pub zero_telemetry: bool,
    pub platform: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseInfo {
    pub path: String,
    pub migrations_applied: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub path: String,
    pub free_bytes: u64,
    pub total_bytes: u64,
}

#[tauri::command]
pub fn get_disk_info(path: Option<String>) -> Result<DiskInfo> {
    let target = match path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => resolve_download_directory("Downloads"),
    };
    let check_dir = if target.exists() {
        target.clone()
    } else {
        target
            .parent()
            .filter(|p| p.exists())
            .map(|p| p.to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."))
    };
    let free_bytes = fs4::available_space(&check_dir).map_err(GrabitError::Io)?;
    let total_bytes = fs4::total_space(&check_dir).map_err(GrabitError::Io)?;
    Ok(DiskInfo {
        path: check_dir.to_string_lossy().to_string(),
        free_bytes,
        total_bytes,
    })
}

#[tauri::command]
pub fn get_database_info(app: AppHandle) -> DatabaseInfo {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("./data"));
    let db_path = app_data_dir.join("grabit.db");
    DatabaseInfo {
        path: db_path.to_string_lossy().to_string(),
        migrations_applied: 10,
    }
}

#[tauri::command]
pub fn ping() -> String {
    "pong".to_string()
}

#[tauri::command]
pub fn get_app_info() -> AppInfo {
    AppInfo {
        name: "Grabit",
        version: env!("CARGO_PKG_VERSION"),
        zero_telemetry: true,
        platform: std::env::consts::OS,
    }
}

#[tauri::command]
pub fn check_disk_space(path: Option<String>) -> Result<u64> {
    let target = match path {
        Some(p) => PathBuf::from(p),
        None => PathBuf::from("."),
    };
    get_available_disk_space(&target)
}

#[tauri::command]
pub async fn open_downloads_folder(
    app: AppHandle,
    settings_mgr: State<'_, SettingsManager>,
) -> Result<()> {
    let settings = settings_mgr.get().await;
    let target = resolve_download_directory(&settings.default_download_dir);
    let _ = std::fs::create_dir_all(&target);
    app.opener()
        .open_path(target.to_string_lossy(), None::<&str>)
        .map_err(|e| GrabitError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    Ok(())
}

#[tauri::command]
pub async fn open_download_file(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<()> {
    let rec = downloads_repo::get(db.pool(), &id)
        .await?
        .ok_or_else(|| GrabitError::NotFound(format!("Download {} not found", id)))?;

    let p = Path::new(&rec.destination);
    if !p.exists() {
        return Err(GrabitError::NotFound("File does not exist on disk".into()));
    }

    app.opener()
        .open_path(rec.destination, None::<&str>)
        .map_err(|e| GrabitError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    Ok(())
}

#[tauri::command]
pub async fn reveal_download_file(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<()> {
    let rec = downloads_repo::get(db.pool(), &id)
        .await?
        .ok_or_else(|| GrabitError::NotFound(format!("Download {} not found", id)))?;

    let p = Path::new(&rec.destination);
    let folder = if p.is_dir() {
        p
    } else {
        p.parent().unwrap_or_else(|| Path::new("."))
    };

    app.opener()
        .open_path(folder.to_string_lossy(), None::<&str>)
        .map_err(|e| GrabitError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    Ok(())
}

#[tauri::command]
pub async fn pick_folder(app: AppHandle) -> Result<Option<String>> {
    let picked = app.dialog().file().blocking_pick_folder();
    Ok(picked.and_then(|p| p.into_path().ok()).map(|pb| pb.to_string_lossy().to_string()))
}

