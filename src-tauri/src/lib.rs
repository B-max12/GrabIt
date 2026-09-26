pub mod commands;
pub mod database;
pub mod downloader;
pub mod errors;
pub mod filesystem;
pub mod network;
pub mod settings;

use database::init_db;
use downloader::DownloadManager;
use settings::SettingsManager;
use std::path::PathBuf;
use tauri::Manager;

pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,aurelis=debug".into()),
        )
        .try_init();

    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();

            // Resolve app local data directory
            let app_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("./data"));

            let db_path = app_data_dir.join("aurelis.db");
            tracing::info!("Aurelis SQLite path: {:?}", db_path);

            tauri::async_runtime::block_on(async move {
                let repo = init_db(&db_path)
                    .await
                    .expect("Failed to initialize database");
                let settings_mgr = SettingsManager::load(repo.clone())
                    .await
                    .expect("Failed to initialize settings");

                let initial_settings = settings_mgr.get().await;
                let download_mgr = DownloadManager::new(
                    Some(app_handle.clone()),
                    repo.clone(),
                    settings_mgr.clone(),
                    initial_settings.max_concurrent_downloads as usize,
                );

                app_handle.manage(repo);
                app_handle.manage(settings_mgr);
                app_handle.manage(download_mgr);
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::get_app_info,
            commands::check_disk_space,
            commands::open_file,
            commands::open_folder,
            commands::get_settings,
            commands::save_settings,
            commands::reset_settings,
            commands::export_settings,
            commands::import_settings,
            commands::list_downloads,
            commands::get_download,
            commands::add_download,
            commands::pause_download,
            commands::resume_download,
            commands::cancel_download,
            commands::retry_download,
            commands::remove_download,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Aurelis Tauri application");
}
