use tauri::command;
use crate::errors::{GrabitError, Result};
use crate::plugins::{get_plugin_manager, PluginMetadata};
use crate::resolver::ResourceInfo;

fn mgr_err() -> GrabitError {
    GrabitError::Custom {
        code: "PLUGIN_MANAGER_UNINITIALIZED".into(),
        message: "Plugin manager not initialized".into(),
    }
}

#[command]
pub async fn get_plugins() -> Result<Vec<PluginMetadata>> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    Ok(mgr.get_all().await)
}

#[command]
pub async fn toggle_plugin(id: String, enabled: bool) -> Result<()> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.toggle(&id, enabled).await
}

#[command]
pub async fn reload_plugins() -> Result<Vec<PluginMetadata>> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.reload().await
}

#[command]
pub async fn install_plugin(manifest_json: String, script_code: String) -> Result<PluginMetadata> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.install(&manifest_json, &script_code).await
}

#[command]
pub async fn install_plugin_zip(zip_base64: String) -> Result<PluginMetadata> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.install_zip(&zip_base64).await
}

#[command]
pub async fn delete_plugin(id: String) -> Result<()> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.delete(&id).await
}

#[command]
pub async fn test_plugin_extractor(id: String, test_url: String) -> Result<ResourceInfo> {
    let mgr = get_plugin_manager().ok_or_else(mgr_err)?;
    mgr.execute_extractor(&id, &test_url).await
}
