use std::io::{stdin, stdout, Write};
use std::path::PathBuf;
use serde_json::json;

use super::authentication::{self, APP_IDENTIFIER};
use super::messages::{self, APP_VERSION};
use super::protocol::{self, Envelope, Response};
use crate::database::init_db;

pub fn app_data_dir() -> PathBuf {
    #[cfg(windows)]
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    #[cfg(target_os = "macos")]
    let base = {
        let home = std::env::var_os("HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("."));
        home.join("Library").join("Application Support")
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let base = {
        if let Ok(home) = std::env::var("HOME") {
            let direct_share = PathBuf::from(&home).join(".local/share").join(APP_IDENTIFIER);
            if direct_share.exists() {
                return direct_share;
            }
        }
        let b = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                std::env::var_os("HOME")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| PathBuf::from("."))
                    .join(".local")
                    .join("share")
            });
        b.join(APP_IDENTIFIER)
    };
    base
}

fn spawn_gui_app(args: &[&str]) -> bool {
    let is_flatpak = std::path::Path::new("/.flatpak-info").exists();
    if is_flatpak {
        let host_exe = std::env::var("HOME")
            .map(|h| format!("{}/.local/bin/grabit", h))
            .unwrap_or_else(|_| "grabit".to_string());
        let mut cmd = std::process::Command::new("flatpak-spawn");
        cmd.arg("--host").arg(&host_exe);
        for a in args {
            cmd.arg(a);
        }
        cmd.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .is_ok()
    } else {
        #[cfg(target_os = "windows")]
        let exe = {
            if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
                let grabit = PathBuf::from(&local_app_data).join("Programs").join("Grabit").join("Grabit.exe");
                if grabit.exists() { grabit } else { PathBuf::from("grabit.exe") }
            } else {
                PathBuf::from("grabit.exe")
            }
        };
        #[cfg(not(target_os = "windows"))]
        let exe = {
            let home_grabit = std::env::var("HOME")
                .map(|h| PathBuf::from(h).join(".local/bin/grabit"))
                .unwrap_or_else(|_| PathBuf::from("grabit"));
            if home_grabit.exists() {
                home_grabit
            } else {
                PathBuf::from("grabit")
            }
        };

        let mut cmd = std::process::Command::new(exe);
        for a in args {
            cmd.arg(a);
        }
        cmd.stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .is_ok()
    }
}

pub fn run_host() {
    let rt = match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(r) => r,
        Err(err) => {
            eprintln!("Failed to initialize tokio runtime: {}", err);
            return;
        }
    };

    rt.block_on(async {
        let data_dir = app_data_dir();
        let db_path = data_dir.join("grabit.db");
        let db = match init_db(&db_path).await {
            Ok(d) => d,
            Err(e) => {
                eprintln!("Failed to open database: {}", e);
                return;
            }
        };

        let mut stdin = stdin().lock();
        let mut stdout = stdout().lock();
        let mut client_browser = "browser".to_string();

        while let Ok(Some(frame)) = protocol::read_frame(&mut stdin) {
            let env: Envelope = match serde_json::from_str(&frame) {
                Ok(e) => e,
                Err(_) => {
                    let resp = Response::error("unknown", protocol::ERR_ENVELOPE, "Malformed JSON envelope");
                    let bytes = protocol::encode_frame(&resp);
                    let _ = stdout.write_all(&bytes);
                    let _ = stdout.flush();
                    continue;
                }
            };

            let kind = match protocol::validate(&env) {
                Ok(k) => k,
                Err(resp) => {
                    let bytes = protocol::encode_frame(&resp);
                    let _ = stdout.write_all(&bytes);
                    let _ = stdout.flush();
                    continue;
                }
            };

            let resp = match kind {
                protocol::TYPE_HELLO => {
                    if let Ok(info) = messages::hello_payload(&env) {
                        client_browser = info.browser.clone();
                        let _ = authentication::write_presence(&data_dir, &client_browser);
                        Response::ok(&env.id, "hello.response", json!({
                            "appVersion": APP_VERSION,
                            "appRunning": authentication::is_gui_running(&data_dir)
                        }))
                    } else {
                        Response::error(&env.id, protocol::ERR_PAYLOAD, "Invalid hello payload")
                    }
                }
                protocol::TYPE_PING => {
                    let _ = authentication::write_presence(&data_dir, &client_browser);
                    Response::ok(&env.id, "ping.response", json!({ "ts": authentication::now_ms() }))
                }
                protocol::TYPE_STATUS => {
                    let queued_count = crate::database::repository::queues_repo::list_queued_ids(db.pool(), "main")
                        .await
                        .map(|v| v.len())
                        .unwrap_or(0);
                    Response::ok(&env.id, "status.response", json!({
                        "appVersion": APP_VERSION,
                        "appRunning": authentication::is_gui_running(&data_dir),
                        "queued": queued_count
                    }))
                }
                protocol::TYPE_ANALYZE => {
                    match messages::analyze_payload(&env) {
                        Ok(payload) => {
                            match crate::security::validate_download_url(&payload.url) {
                                Ok(valid_url) => {
                                    let settings_mgr = crate::settings::SettingsManager::load(db.clone()).await;
                                    let (client, timeout) = match settings_mgr {
                                        Ok(mgr) => {
                                            let s = mgr.get().await;
                                            let c = crate::network::build_client(&s).unwrap_or_else(|_| reqwest::Client::new());
                                            (c, s.network_timeout_sec as u64)
                                        }
                                        Err(_) => (reqwest::Client::new(), 15),
                                    };
                                    match crate::resolver::analyze(&valid_url, &client, timeout).await {
                                        Ok(info) => Response::ok(&env.id, "analyze.response", json!({ "resource": info })),
                                        Err(e) => Response::error(&env.id, "ANALYZE_ERROR", &e.to_string()),
                                    }
                                }
                                Err(e) => Response::error(&env.id, "INVALID_URL", &e.to_string()),
                            }
                        }
                        Err(e) => e,
                    }
                }
                protocol::TYPE_DOWNLOAD => {
                    match messages::download_payload(&env) {
                        Ok(payload) => {
                            match messages::queue_browser_download(
                                &db,
                                &payload.url,
                                payload.filename.as_deref(),
                                payload.format_source,
                            ).await {
                                Ok(id) => {
                                    let gui_running = authentication::is_gui_running(&data_dir);
                                    if !gui_running {
                                        spawn_gui_app(&["--mini-download", &id]);
                                    }
                                    Response::ok(&env.id, "download.response", json!({
                                        "id": id,
                                        "appRunning": gui_running
                                    }))
                                }
                                Err((code, msg)) => Response::error(&env.id, &code, &msg),
                            }
                        }
                        Err(e) => e,
                    }
                }
                protocol::TYPE_OPEN_APP => {
                    let launched = spawn_gui_app(&[]);
                    Response::ok(&env.id, "open.app.response", json!({ "launched": launched }))
                }
                _ => Response::error(&env.id, protocol::ERR_TYPE, "Unhandled message type"),
            };

            let bytes = protocol::encode_frame(&resp);
            let _ = stdout.write_all(&bytes);
            let _ = stdout.flush();
        }
    });
}
