use crate::errors::GrabitError;
use crate::toolchain::{ToolchainManager, ToolchainStatus};
use reqwest::Client;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn get_toolchain_status(
    manager: State<'_, ToolchainManager>,
    check_updates: Option<bool>,
) -> Result<ToolchainStatus, GrabitError> {
    let client = Client::builder()
        .user_agent("Grabit/2.5 (Desktop; Toolchain)")
        .build()
        .unwrap_or_default();

    let status = manager.check_status(&client, check_updates.unwrap_or(false)).await;
    Ok(status)
}

#[tauri::command]
pub async fn install_toolchain_tool(
    app: AppHandle,
    manager: State<'_, ToolchainManager>,
    tool: String,
) -> Result<(), GrabitError> {
    let client = Client::builder()
        .user_agent("Grabit/2.5 (Desktop; Toolchain)")
        .build()
        .unwrap_or_default();

    manager.install_tool(&tool, &client, Some(&app)).await
}

#[tauri::command]
pub async fn update_toolchain_tool(
    app: AppHandle,
    manager: State<'_, ToolchainManager>,
    tool: String,
) -> Result<(), GrabitError> {
    let client = Client::builder()
        .user_agent("Grabit/2.5 (Desktop; Toolchain)")
        .build()
        .unwrap_or_default();

    manager.install_tool(&tool, &client, Some(&app)).await
}
