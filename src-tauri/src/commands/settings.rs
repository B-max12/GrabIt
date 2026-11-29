use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tauri_plugin_autostart::ManagerExt;

use crate::downloader::DownloadManager;
use crate::errors::Result;
use crate::queue::QueueManager;
use crate::settings::{AppSettings, SettingsManager};

#[tauri::command]
pub async fn get_settings(mgr: State<'_, SettingsManager>) -> Result<AppSettings> {
    Ok(mgr.get().await)
}

#[tauri::command]
pub async fn save_settings(
    app: AppHandle,
    settings: AppSettings,
    mgr: State<'_, SettingsManager>,
    engine: State<'_, DownloadManager>,
    queue: State<'_, QueueManager>,
) -> Result<AppSettings> {
    let before = mgr.get().await;
    let after = mgr.save(settings).await?;

    apply_live_knobs(&app, &before, &after, &engine, &queue).await;
    Ok(after)
}

#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    settings: AppSettings,
    mgr: State<'_, SettingsManager>,
    engine: State<'_, DownloadManager>,
    queue: State<'_, QueueManager>,
) -> Result<AppSettings> {
    save_settings(app, settings, mgr, engine, queue).await
}

#[tauri::command]
pub async fn reset_settings(
    app: AppHandle,
    mgr: State<'_, SettingsManager>,
    engine: State<'_, DownloadManager>,
    queue: State<'_, QueueManager>,
) -> Result<AppSettings> {
    let before = mgr.get().await;
    let after = mgr.reset().await?;

    apply_live_knobs(&app, &before, &after, &engine, &queue).await;
    Ok(after)
}

#[tauri::command]
pub async fn export_settings(mgr: State<'_, SettingsManager>) -> Result<String> {
    let settings = mgr.get().await;
    Ok(serde_json::to_string_pretty(&settings)?)
}

#[tauri::command]
pub async fn import_settings(
    app: AppHandle,
    json_data: String,
    mgr: State<'_, SettingsManager>,
    engine: State<'_, DownloadManager>,
    queue: State<'_, QueueManager>,
) -> Result<AppSettings> {
    let parsed: AppSettings = serde_json::from_str(&json_data)?;
    save_settings(app, parsed, mgr, engine, queue).await
}

async fn apply_live_knobs(
    app: &AppHandle,
    before: &AppSettings,
    after: &AppSettings,
    engine: &DownloadManager,
    queue: &QueueManager,
) {
    // 1. Bandwidth throttle
    let old_rate = if before.speed_limit_enabled {
        before.speed_limit_bytes_per_sec
    } else {
        0
    };
    let new_rate = if after.speed_limit_enabled {
        after.speed_limit_bytes_per_sec
    } else {
        0
    };
    if old_rate != new_rate {
        engine.set_global_rate(new_rate);
    }

    // 2. Concurrency
    if before.max_concurrent_downloads != after.max_concurrent_downloads {
        queue.apply_concurrency(after.max_concurrent_downloads).await;
    }

    // 3. Autostart
    let autolaunch = app.autolaunch();
    let want = after.auto_start;
    if let Ok(enabled) = autolaunch.is_enabled() {
        if enabled != want {
            let res = if want {
                autolaunch.enable()
            } else {
                autolaunch.disable()
            };
            if let Err(e) = res {
                tracing::warn!("Failed to update autostart setting: {}", e);
            }
        }
    }

    // 4. Tray visibility
    if let Some(tray) = app.tray_by_id("grabit") {
        let _ = tray.set_visible(after.minimize_to_tray);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProxyTestResult {
    pub success: bool,
    pub latency_ms: Option<u64>,
    pub message: String,
}

#[tauri::command]
pub async fn test_proxy_connection(
    settings: AppSettings,
) -> Result<ProxyTestResult> {
    if !settings.proxy_enabled || settings.proxy_host.trim().is_empty() {
        return Ok(ProxyTestResult {
            success: false,
            latency_ms: None,
            message: "Proxy is not enabled or host is empty".to_string(),
        });
    }

    let client = match crate::network::build_client(&settings) {
        Ok(c) => c,
        Err(e) => {
            return Ok(ProxyTestResult {
                success: false,
                latency_ms: None,
                message: format!("Failed to configure proxy client: {}", e),
            })
        }
    };

    let start = std::time::Instant::now();
    match client
        .get("https://1.1.1.1/cdn-cgi/trace")
        .timeout(std::time::Duration::from_secs(8))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            let latency = start.elapsed().as_millis() as u64;
            Ok(ProxyTestResult {
                success: true,
                latency_ms: Some(latency),
                message: format!("Proxy connection successful ({}ms)", latency),
            })
        }
        Ok(resp) => {
            let latency = start.elapsed().as_millis() as u64;
            Ok(ProxyTestResult {
                success: false,
                latency_ms: Some(latency),
                message: format!("Proxy returned HTTP status {}", resp.status()),
            })
        }
        Err(e) => Ok(ProxyTestResult {
            success: false,
            latency_ms: None,
            message: format!("Proxy connection failed: {}", e),
        }),
    }
}
