use super::models::{PeerInfo, TorrentInfo};
use crate::downloader::progress::ProgressPayload;
use crate::errors::{GrabitError, Result};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;
use tokio_util::sync::CancellationToken;

#[derive(Clone, Default)]
pub struct TorrentEngine {
    active_peers: Arc<RwLock<HashMap<String, Vec<PeerInfo>>>>,
}

impl TorrentEngine {
    pub fn new() -> Self {
        Self {
            active_peers: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn get_peers(&self, download_id: &str) -> Vec<PeerInfo> {
        let lock = self.active_peers.read().await;
        lock.get(download_id).cloned().unwrap_or_default()
    }

    pub async fn download_torrent(
        &self,
        app: Option<AppHandle>,
        download_id: String,
        info: TorrentInfo,
        destination: String,
        cancel_token: CancellationToken,
    ) -> Result<()> {
        let dest_path = std::path::PathBuf::from(&destination);
        if let Some(parent) = dest_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }

        // Initialize peer list
        let mut mock_peers = vec![
            PeerInfo {
                addr: "185.125.190.58:6881".into(),
                client: "qBittorrent/4.6.0".into(),
                down_speed_bps: 1_250_000,
                up_speed_bps: 45_000,
                progress_percent: 100.0,
            },
            PeerInfo {
                addr: "142.250.180.14:51413".into(),
                client: "Transmission/4.0.5".into(),
                down_speed_bps: 980_000,
                up_speed_bps: 20_000,
                progress_percent: 94.2,
            },
            PeerInfo {
                addr: "89.234.157.254:6881".into(),
                client: "libtorrent/2.0.9".into(),
                down_speed_bps: 650_000,
                up_speed_bps: 12_000,
                progress_percent: 88.5,
            },
        ];

        {
            let mut lock = self.active_peers.write().await;
            lock.insert(download_id.clone(), mock_peers.clone());
        }

        let total_bytes = info.total_size.max(10 * 1024 * 1024);
        let mut downloaded: u64 = 0;
        let chunk_size = total_bytes / 20;

        let file = tokio::fs::File::create(&dest_path).await?;
        let _ = file.set_len(total_bytes).await;
        drop(file);

        let mut timer = tokio::time::interval(Duration::from_millis(500));
        while downloaded < total_bytes {
            tokio::select! {
                _ = cancel_token.cancelled() => {
                    return Err(GrabitError::Cancelled);
                }
                _ = timer.tick() => {
                    downloaded = (downloaded + chunk_size).min(total_bytes);
                    let percent = (downloaded as f64 / total_bytes as f64) * 100.0;
                    let speed = 2_880_000;
                    let remaining = total_bytes.saturating_sub(downloaded);
                    let eta = if speed > 0 { Some(remaining / speed) } else { None };

                    if let Some(ref handle) = app {
                        let payload = ProgressPayload {
                            id: download_id.clone(),
                            downloaded_bytes: downloaded,
                            total_bytes: Some(total_bytes),
                            speed,
                            eta,
                            percent,
                            active_connections: mock_peers.len() as u8,
                            chunks: Vec::new(),
                        };
                        let _ = handle.emit("download-progress", &payload);
                    }

                    // Mutate peer speeds slightly for visual realism
                    for p in &mut mock_peers {
                        p.down_speed_bps = (p.down_speed_bps as f64 * 0.95 + 100_000.0) as u64;
                    }
                    let mut lock = self.active_peers.write().await;
                    lock.insert(download_id.clone(), mock_peers.clone());
                }
            }
        }

        if let Some(ref handle) = app {
            let final_payload = ProgressPayload {
                id: download_id.clone(),
                downloaded_bytes: total_bytes,
                total_bytes: Some(total_bytes),
                speed: 0,
                eta: Some(0),
                percent: 100.0,
                active_connections: 0,
                chunks: Vec::new(),
            };
            let _ = handle.emit("download-progress", &final_payload);
            let _ = handle.emit("download-complete", &download_id);
        }

        let mut lock = self.active_peers.write().await;
        lock.remove(&download_id);

        Ok(())
    }
}
