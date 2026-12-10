#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[macro_export]
macro_rules! str_enum {
    ($(#[$meta:meta])* $name:ident { $($variant:ident => $key:literal),+ $(,)? }) => {
        $(#[$meta])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq, ::serde::Serialize, ::serde::Deserialize)]
        #[serde(rename_all = "lowercase")]
        pub enum $name {
            $($variant),+
        }
        impl $name {
            pub fn as_str(&self) -> &'static str {
                match self { $(Self::$variant => $key),+ }
            }
            pub fn parse(value: &str) -> Option<Self> {
                match value { $($key => Some(Self::$variant),)+ _ => None }
            }
        }
    };
}

pub mod automation;
pub mod browser;
pub mod clipboard;
pub mod commands;
pub mod database;
pub mod downloader;
pub mod errors;
pub mod filesystem;
pub mod network;
pub mod notifications;
pub mod queue;
pub mod resolver;
pub mod security;
pub mod settings;
pub mod stats;
pub mod toolchain;
pub mod torrent;
pub mod webremote;
pub mod plugins;

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use database::init_db;
use downloader::DownloadManager;
use notifications::NotificationManager;
use queue::QueueManager;
use settings::SettingsManager;
use stats::StatsRecorder;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager};
use tokio::sync::Notify;

pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,grabit=debug,grabit_lib=debug".into()),
        )
        .try_init();

    let args: Vec<String> = std::env::args().collect();
    let mut is_mini = false;
    let mut mini_download_id: Option<String> = None;

    for (i, arg) in args.iter().enumerate() {
        if arg == "--mini" || arg == "--mini-download" {
            is_mini = true;
            if let Some(id) = args.get(i + 1) {
                if !id.starts_with('-') {
                    mini_download_id = Some(id.clone());
                }
            }
        }
    }

    let launch_info = commands::system::CliLaunchInfo {
        is_mini,
        download_id: mini_download_id,
    };
    let launch_info_setup = launch_info.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
                for (i, arg) in args.iter().enumerate() {
                    if arg == "--mini" || arg == "--mini-download" {
                        if let Some(id) = args.get(i + 1) {
                            if !id.starts_with('-') {
                                let _ = app.emit("open:mini-download", id.clone());
                            }
                        }
                    }
                }
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::default(),
            Some(vec!["--minimized"]),
        ))
        .setup(|app| {
            let app_handle = app.handle().clone();

            let app_data_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("./data"));

            let db_path = app_data_dir.join("grabit.db");
            tracing::info!("Grabit SQLite path: {:?}", db_path);

            let (repo, settings_mgr, download_mgr, queue_mgr, notif_mgr, stats_rec) =
                tauri::async_runtime::block_on(async {
                    let db = init_db(&db_path).await.expect("Failed to initialize database");
                    let settings = SettingsManager::load(db.clone())
                        .await
                        .expect("Failed to initialize settings");

                    let init_settings = settings.get().await;
                    let engine = DownloadManager::new(
                        Some(app_handle.clone()),
                        db.clone(),
                        settings.clone(),
                        init_settings.max_concurrent_downloads as usize,
                    );

                    let wake = Arc::new(Notify::new());
                    let emit_handle = app_handle.clone();
                    let emit = Arc::new(move || {
                        let _ = emit_handle.emit("queue:update", ());
                    });

                    let notif = NotificationManager::new(Some(app_handle.clone()), settings.clone());
                    let notif_clone = notif.clone();
                    let on_queue_completed = Arc::new(move || {
                        let n = notif_clone.clone();
                        tauri::async_runtime::spawn(async move {
                            n.notify_queue_complete().await;
                        });
                    });

                    let queue = QueueManager::new(&db, engine.clone(), wake, emit, on_queue_completed);
                    let recorder = StatsRecorder::new(db.pool());

                    (db, settings, engine, queue, notif, recorder)
                });

            // Initialize Plugin System
            let plugins_dir = app_data_dir.join("plugins");
            let plugin_mgr = plugins::init_plugin_manager(plugins_dir, reqwest::Client::new());
            tauri::async_runtime::block_on(async {
                let _ = plugin_mgr.initialize().await;
            });

            // Heartbeat writer for browser presence
            {
                let data_dir_clone = app_data_dir.clone();
                tauri::async_runtime::spawn(async move {
                    loop {
                        let _ = browser::authentication::write_presence(&data_dir_clone, "gui");
                        tokio::time::sleep(Duration::from_secs(3)).await;
                    }
                });
            }

            // External change watcher (e.g. downloads inserted by grabit-host)
            {
                let handle = app.handle().clone();
                let watch_db = repo.clone();
                tauri::async_runtime::spawn(async move {
                    let mut last: Option<(i64, usize)> = None;
                    loop {
                        let counts = database::repository::downloads_repo::count_by_status(watch_db.pool()).await.ok();
                        let total: i64 = counts.as_ref().map(|c| c.iter().map(|(_, n)| *n).sum()).unwrap_or(0);
                        let queue_count = database::repository::queues_repo::list_items(watch_db.pool(), "main")
                            .await
                            .map(|items| items.len())
                            .unwrap_or(0);

                        let current = (total, queue_count);
                        if last != Some(current) {
                            if last.is_some() {
                                let _ = handle.emit("browser:external-change", ());
                            }
                            last = Some(current);
                        }
                        tokio::time::sleep(Duration::from_millis(2500)).await;
                    }
                });
            }

            // Tray Icon Setup (gracefully degraded if libayatana-appindicator is missing on Linux)
            let tray_app_handle = app_handle.clone();
            let tray_download_mgr = download_mgr.clone();
            let tray_settings_mgr = settings_mgr.clone();

            let prev_hook = std::panic::take_hook();
            std::panic::set_hook(Box::new(|_| {}));
            let tray_result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| -> tauri::Result<()> {
                let tray_menu = Menu::new(&tray_app_handle)?;
                let item_status = MenuItem::with_id(&tray_app_handle, "status", "No active downloads", false, None::<&str>)?;
                let item_show = MenuItem::with_id(&tray_app_handle, "show", "Show Grabit", true, None::<&str>)?;
                let item_pause_all = MenuItem::with_id(&tray_app_handle, "pause_all", "Pause All", true, None::<&str>)?;
                let item_resume_all = MenuItem::with_id(&tray_app_handle, "resume_all", "Resume All", true, None::<&str>)?;
                let item_folder = MenuItem::with_id(&tray_app_handle, "folder", "Open Downloads Folder", true, None::<&str>)?;
                let item_quit = MenuItem::with_id(&tray_app_handle, "quit", "Quit", true, None::<&str>)?;

                tray_menu.append(&item_status)?;
                tray_menu.append(&item_show)?;
                tray_menu.append(&item_pause_all)?;
                tray_menu.append(&item_resume_all)?;
                tray_menu.append(&item_folder)?;
                tray_menu.append(&item_quit)?;

                let tray_engine = tray_download_mgr.clone();
                let tray_settings = tray_settings_mgr.clone();

                let _tray = TrayIconBuilder::with_id("grabit")
                    .menu(&tray_menu)
                    .on_menu_event(move |app, event| {
                        match event.id.as_ref() {
                            "show" => {
                                if let Some(w) = app.get_webview_window("main") {
                                    let _ = w.show();
                                    let _ = w.set_focus();
                                }
                            }
                            "pause_all" => {
                                let e = tray_engine.clone();
                                tauri::async_runtime::spawn(async move {
                                    e.pause_all().await;
                                });
                            }
                            "resume_all" => {
                                let e = tray_engine.clone();
                                tauri::async_runtime::spawn(async move {
                                    e.resume_all().await;
                                });
                            }
                            "folder" => {
                                let h = app.clone();
                                let s = tray_settings.clone();
                                tauri::async_runtime::spawn(async move {
                                    let set = s.get().await;
                                    let path = filesystem::resolve_download_directory(&set.default_download_dir);
                                    let _ = std::fs::create_dir_all(&path);
                                    use tauri_plugin_opener::OpenerExt;
                                    let _ = h.opener().open_path(path.to_string_lossy(), None::<&str>);
                                });
                            }
                            "quit" => {
                                std::process::exit(0);
                            }
                            _ => {}
                        }
                    })
                    .build(&tray_app_handle)?;

                // Tray status update loop
                {
                    let tray_updater = tray_download_mgr.clone();
                    let status_menu_item = item_status.clone();
                    tauri::async_runtime::spawn(async move {
                        loop {
                            let (count, speed) = tray_updater.aggregate().await;
                            let text = if count == 0 {
                                "No active downloads".to_string()
                            } else {
                                format!("{} active downloads · {:.1} MB/s", count, (speed as f64) / 1_000_000.0)
                            };
                            let _ = status_menu_item.set_text(text);
                            tokio::time::sleep(Duration::from_secs(1)).await;
                        }
                    });
                }

                Ok(())
            }));
            std::panic::set_hook(prev_hook);

            match tray_result {
                Ok(Ok(())) => {
                    tracing::info!("System tray initialized successfully");
                }
                Ok(Err(e)) => {
                    tracing::warn!("Failed to build system tray: {e}");
                }
                Err(_) => {
                    tracing::warn!("System tray dynamic library (libayatana-appindicator3 / libappindicator3) not found on host; running without tray icon.");
                }
            }

            // Window close behavior: minimize to tray (if tray available) or quit
            let is_mini_mode = launch_info_setup.is_mini;
            if let Some(win) = app.get_webview_window("main") {
                let win_clone = win.clone();
                let win_settings = settings_mgr.clone();
                if is_mini_mode {
                    let _ = win.set_title("Grabit Downloader");
                    let _ = win.set_size(tauri::Size::Logical(tauri::LogicalSize { width: 500.0, height: 260.0 }));
                    let _ = win.set_resizable(false);
                    let _ = win.center();
                }
                let _ = win.show();
                let _ = win.set_focus();
                win.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        if is_mini_mode {
                            std::process::exit(0);
                        }
                        let has_tray = win_clone.app_handle().tray_by_id("grabit").is_some();
                        let minimize = tauri::async_runtime::block_on(async {
                            win_settings.get().await.minimize_to_tray
                        });
                        if minimize && has_tray {
                            api.prevent_close();
                            let _ = win_clone.hide();
                        }
                    }
                });
            }

            let bin_dir = app_data_dir.join("bin");
            let toolchain_mgr = toolchain::ToolchainManager::new(bin_dir);
            let torrent_engine = Arc::new(torrent::TorrentEngine::new());
            let web_remote_state = webremote::WebRemoteState::default();

            let bridge_queue_mgr = queue_mgr.clone();
            let auto_update_toolchain = toolchain_mgr.clone();

            app.manage(launch_info_setup);
            app.manage(repo.clone());
            app.manage(settings_mgr.clone());
            app.manage(download_mgr.clone());
            app.manage(queue_mgr);
            app.manage(notif_mgr);
            app.manage(stats_rec);
            app.manage(toolchain_mgr);
            app.manage(torrent_engine);
            app.manage(web_remote_state.clone());

            // 1. Start Zero-Config Browser Extension Localhost Loopback Bridge (127.0.0.1:49876)
            {
                let h = app.handle().clone();
                let d = repo.clone();
                let s = settings_mgr.clone();
                let dl = download_mgr.clone();
                let q = bridge_queue_mgr;
                let dir = app_data_dir.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = browser::bundle::ensure_extracted_extensions();
                    let _ = commands::browser::register_all_browsers().await;
                    browser::bridge::start_loopback_bridge(h, d, s, dl, q, dir).await;
                });
            }

            // 2. Non-blocking Self-Healing yt-dlp Auto-Updater (15s after startup)
            {
                let h = app.handle().clone();
                let s = settings_mgr.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(15)).await;
                    let set = s.get().await;
                    if let Ok(client) = network::build_client(&set) {
                        let status = auto_update_toolchain.check_status(&client, true).await;
                        if status.ytdlp.installed && status.ytdlp.is_managed && status.ytdlp.update_available {
                            tracing::info!("Silently updating managed yt-dlp to latest release...");
                            let _ = auto_update_toolchain.install_tool("yt-dlp", &client, Some(&h)).await;
                        }
                    }
                });
            }

            let init_settings = tauri::async_runtime::block_on(async { settings_mgr.get().await });
            if init_settings.check_clipboard {
                clipboard::watcher::spawn(app.handle().clone());
            }
            if init_settings.web_remote_enabled {
                let srv = webremote::WebRemoteServer::new(web_remote_state);
                let dl = download_mgr.clone();
                let db_c = repo.clone();
                let port = init_settings.web_remote_port;
                let pin = init_settings.web_remote_pin.clone();
                let handle = Some(app.handle().clone());
                tauri::async_runtime::spawn(async move {
                    let _ = srv.start(port, pin, dl, db_c, handle).await;
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_info,
            commands::get_database_info,
            commands::get_cli_launch_info,
            commands::close_mini_window,
            commands::expand_to_full_window,
            commands::ping,
            commands::check_disk_space,
            commands::get_disk_info,
            commands::check_for_updates,
            commands::open_downloads_folder,
            commands::open_download_file,
            commands::reveal_download_file,
            commands::pick_folder,
            commands::get_settings,
            commands::save_settings,
            commands::update_settings,
            commands::reset_settings,
            commands::export_settings,
            commands::import_settings,
            commands::test_proxy_connection,
            commands::analyze_url,
            commands::deep_sniff_url,
            commands::probe_media_file,
            commands::convert_media_file,
            commands::open_local_path,
            commands::start_download,
            commands::create_queued_download,
            commands::restart_download,
            commands::delete_download,
            commands::list_downloads,
            commands::search_downloads,
            commands::get_download,
            commands::check_duplicate,
            commands::verify_download_hash,
            commands::update_download_category,
            commands::set_download_speed_limit,
            commands::pause_download,
            commands::resume_download,
            commands::cancel_download,
            commands::retry_download,
            commands::remove_download,
            commands::list_queue,
            commands::reorder_queue,
            commands::set_queue_item_priority,
            commands::remove_from_queue,
            commands::move_to_queue,
            commands::pause_queue,
            commands::start_queue,
            commands::set_queue_schedule,
            commands::set_schedule_grid,
            commands::get_schedule_grid,
            commands::set_alt_speed_limit,
            commands::get_alt_speed_limit,
            commands::connect_browser,
            commands::disconnect_browser,
            commands::get_browser_status,
            commands::get_extension_info,
            commands::open_extension_folder,
            commands::open_browser_extensions_page,
            commands::register_all_browsers,
            commands::get_statistics,
            commands::get_toolchain_status,
            commands::install_toolchain_tool,
            commands::update_toolchain_tool,
            commands::check_playlist_url,
            commands::analyze_playlist,
            commands::batch_queue_downloads,
            commands::parse_torrent,
            commands::get_torrent_peers,
            commands::start_torrent_download,
            commands::get_web_remote_info,
            commands::start_web_remote,
            commands::stop_web_remote,
            commands::get_plugins,
            commands::toggle_plugin,
            commands::reload_plugins,
            commands::install_plugin,
            commands::install_plugin_zip,
            commands::delete_plugin,
            commands::test_plugin_extractor,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Grabit Tauri application");
}
