use std::path::{Path, PathBuf};
use std::process::Stdio;
use serde::Serialize;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

use crate::browser::authentication::{is_browser_connected, BROWSERS};
use crate::browser::bundle::ensure_extracted_extensions;
use crate::browser::registration::{
    cleanup_stale_manifests, detect_installed_browser, is_manifest_installed, register_manifest,
    unregister_manifest, BrowserTarget,
};
use crate::errors::GrabitError;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserStatusEntry {
    pub browser: String,
    pub display_name: String,
    pub os_installed: bool,
    pub installed: bool,
    pub connected: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserStatusAll {
    pub browsers: Vec<BrowserStatusEntry>,
    pub chrome_extension_id: Option<String>,
}

pub fn host_exe_path() -> Result<PathBuf, GrabitError> {
    let exe = std::env::current_exe().map_err(GrabitError::Io)?;
    let name = if cfg!(windows) {
        "grabit-host.exe"
    } else {
        "grabit-host"
    };
    let host = exe
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(name);
    Ok(host)
}

pub fn open_folder_on_os(app: &AppHandle, ext_path: &Path) -> bool {
    let _ = std::fs::create_dir_all(ext_path);
    #[cfg(target_os = "linux")]
    {
        if std::process::Command::new("nautilus")
            .arg(ext_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .is_ok()
        {
            return true;
        }
        if app
            .opener()
            .open_path(ext_path.to_string_lossy(), None::<&str>)
            .is_ok()
        {
            return true;
        }
        std::process::Command::new("xdg-open")
            .arg(ext_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .is_ok()
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(ext_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .is_ok()
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(ext_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .is_ok()
    }
}

#[tauri::command]
pub async fn get_browser_status(app: AppHandle) -> Result<BrowserStatusAll, GrabitError> {
    let app_data = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("./data"));
    let mut entries = Vec::new();

    for &b in &BROWSERS {
        let target = BrowserTarget::parse(b).unwrap();
        let detected = detect_installed_browser(target);
        let os_installed = detected.is_some();
        let display_name = detected
            .map(|d| d.display_name)
            .unwrap_or_else(|| target.default_display_name().to_string());
        let installed = os_installed && is_manifest_installed(target);
        let connected = os_installed && is_browser_connected(&app_data, b);

        entries.push(BrowserStatusEntry {
            browser: b.to_string(),
            display_name,
            os_installed,
            installed,
            connected,
        });
    }

    Ok(BrowserStatusAll {
        browsers: entries,
        chrome_extension_id: None,
    })
}

#[tauri::command]
pub async fn connect_browser(
    _app: AppHandle,
    browser: String,
    extension_id: Option<String>,
) -> Result<(), GrabitError> {
    let target = BrowserTarget::parse(&browser)
        .ok_or_else(|| GrabitError::SettingsInvalid(format!("Unknown browser '{}'", browser)))?;

    let host_path = host_exe_path()?;
    register_manifest(target, &host_path, extension_id.as_deref())?;
    Ok(())
}

#[tauri::command]
pub async fn disconnect_browser(browser: String) -> Result<(), GrabitError> {
    let target = BrowserTarget::parse(&browser)
        .ok_or_else(|| GrabitError::SettingsInvalid(format!("Unknown browser '{}'", browser)))?;

    unregister_manifest(target)?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionInfo {
    pub extension_id: String,
    pub extension_path: String,
    pub is_connected: bool,
}

#[tauri::command]
pub async fn get_extension_info(
    app: AppHandle,
    browser: Option<String>,
) -> Result<ExtensionInfo, GrabitError> {
    let app_data = app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("./data"));
    let is_connected = BROWSERS.iter().any(|b| is_browser_connected(&app_data, b));

    let base_dir = ensure_extracted_extensions()?;
    let target_sub = if browser.as_deref() == Some("firefox") {
        "firefox"
    } else {
        "chrome"
    };
    let ext_path = base_dir.join(target_sub);

    Ok(ExtensionInfo {
        extension_id: crate::browser::authentication::DEFAULT_CHROME_EXTENSION_ID.to_string(),
        extension_path: ext_path.to_string_lossy().to_string(),
        is_connected,
    })
}

#[tauri::command]
pub async fn open_extension_folder(
    app: AppHandle,
    browser: Option<String>,
) -> Result<String, GrabitError> {
    let base_dir = ensure_extracted_extensions()?;
    let target_sub = if browser.as_deref() == Some("firefox") {
        "firefox"
    } else {
        "chrome"
    };
    let ext_path = base_dir.join(target_sub);
    open_folder_on_os(&app, &ext_path);
    Ok(ext_path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn open_browser_extensions_page(
    app: AppHandle,
    browser: Option<String>,
) -> Result<(), GrabitError> {
    let raw = browser.as_deref().unwrap_or("chrome");
    let target = BrowserTarget::parse(raw).unwrap_or(BrowserTarget::Chrome);
    let setup_url = format!(
        "http://127.0.0.1:{}/setup?browser={}",
        crate::browser::bridge::BRIDGE_PORT,
        target.as_str()
    );

    if let Some(det) = detect_installed_browser(target) {
        let mut cmd = std::process::Command::new(&det.launch_program);
        for arg in &det.launch_args_prefix {
            cmd.arg(arg);
        }
        cmd.arg(&setup_url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if cmd.spawn().is_ok() {
            return Ok(());
        }
    }

    let _ = app.opener().open_url(&setup_url, None::<&str>);
    Ok(())
}

#[tauri::command]
pub async fn register_all_browsers() -> Result<(), GrabitError> {
    cleanup_stale_manifests();
    let host_path = host_exe_path()?;
    for &b in &BROWSERS {
        if let Some(target) = BrowserTarget::parse(b) {
            if detect_installed_browser(target).is_some() {
                let _ = register_manifest(
                    target,
                    &host_path,
                    Some(crate::browser::authentication::DEFAULT_CHROME_EXTENSION_ID),
                );
            }
        }
    }
    Ok(())
}
