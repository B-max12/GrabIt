use crate::errors::Result;
use crate::settings::{AppSettings, SettingsManager};
use tauri::State;

#[tauri::command]
pub async fn get_settings(mgr: State<'_, SettingsManager>) -> Result<AppSettings> {
    Ok(mgr.get().await)
}

#[tauri::command]
pub async fn save_settings(
    settings: AppSettings,
    mgr: State<'_, SettingsManager>,
) -> Result<AppSettings> {
    mgr.save(settings).await
}

#[tauri::command]
pub async fn reset_settings(mgr: State<'_, SettingsManager>) -> Result<AppSettings> {
    mgr.reset().await
}

#[tauri::command]
pub async fn export_settings(mgr: State<'_, SettingsManager>) -> Result<String> {
    let settings = mgr.get().await;
    Ok(serde_json::to_string_pretty(&settings)?)
}

#[tauri::command]
pub async fn import_settings(
    json_data: String,
    mgr: State<'_, SettingsManager>,
) -> Result<AppSettings> {
    let parsed: AppSettings = serde_json::from_str(&json_data)?;
    mgr.save(parsed).await
}
