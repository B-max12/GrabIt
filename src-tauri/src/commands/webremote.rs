use std::sync::atomic::Ordering;
use serde::Serialize;
use tauri::{AppHandle, State};

use crate::database::Database;
use crate::downloader::DownloadManager;
use crate::errors::GrabitError;
use crate::settings::SettingsManager;
use crate::webremote::{get_local_ip, WebRemoteServer, WebRemoteState};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebRemoteInfo {
    pub is_running: bool,
    pub port: u16,
    pub pin: String,
    pub local_ip: String,
    pub url: String,
}

#[tauri::command]
pub async fn get_web_remote_info(
    state: State<'_, WebRemoteState>,
) -> Result<WebRemoteInfo, GrabitError> {
    let is_running = state.is_running.load(Ordering::SeqCst);
    let port = *state.port.read().await;
    let pin = state.pin.read().await.clone();
    let local_ip = get_local_ip();
    let url = format!("http://{}:{}", local_ip, port);

    Ok(WebRemoteInfo {
        is_running,
        port,
        pin,
        local_ip,
        url,
    })
}

#[tauri::command]
pub async fn start_web_remote(
    app: AppHandle,
    state: State<'_, WebRemoteState>,
    db: State<'_, Database>,
    download_mgr: State<'_, DownloadManager>,
    settings: State<'_, SettingsManager>,
    port: Option<u16>,
    pin: Option<String>,
) -> Result<String, GrabitError> {
    let current_settings = settings.get().await;
    let effective_port = port.unwrap_or(current_settings.web_remote_port);
    let effective_pin = pin.unwrap_or(current_settings.web_remote_pin);

    let server = WebRemoteServer::new((*state).clone());
    let url = server
        .start(
            effective_port,
            effective_pin,
            (*download_mgr).clone(),
            (*db).clone(),
            Some(app),
        )
        .await
        .map_err(|e| GrabitError::Custom {
            code: "ERR_WEB_REMOTE".into(),
            message: e,
        })?;

    Ok(url)
}

#[tauri::command]
pub async fn stop_web_remote(
    state: State<'_, WebRemoteState>,
) -> Result<(), GrabitError> {
    let server = WebRemoteServer::new((*state).clone());
    server.stop();
    Ok(())
}
