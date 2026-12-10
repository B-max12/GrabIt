use tauri::State;

use crate::downloader::DownloadManager;
use crate::errors::GrabitError;
use crate::network::build_client;
use crate::resolver::{analyze, ResourceInfo};
use crate::settings::SettingsManager;

#[tauri::command]
pub async fn analyze_url(
    _manager: State<'_, DownloadManager>,
    settings_manager: State<'_, SettingsManager>,
    url: String,
) -> Result<ResourceInfo, GrabitError> {
    let cleaned = crate::resolver::extract_url_from_input(&url);
    let valid_url = crate::security::validate_download_url(&cleaned)?;
    let settings = settings_manager.get().await;
    let client = build_client(&settings)?;
    analyze(&valid_url, &client, settings.network_timeout_sec as u64).await
}

#[tauri::command]
pub async fn deep_sniff_url(
    settings_manager: State<'_, SettingsManager>,
    url: String,
) -> Result<ResourceInfo, GrabitError> {
    let cleaned = crate::resolver::extract_url_from_input(&url);
    let valid_url = crate::security::validate_download_url(&cleaned)?;
    let settings = settings_manager.get().await;
    let client = build_client(&settings)?;
    crate::resolver::cdp::deep_sniff_page(&valid_url, &client).await
}
