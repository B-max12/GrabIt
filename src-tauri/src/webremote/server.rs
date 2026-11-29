use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::AppHandle;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::RwLock;

use crate::database::Database;
use crate::downloader::DownloadManager;

#[derive(Clone)]
pub struct WebRemoteState {
    pub is_running: Arc<AtomicBool>,
    pub port: Arc<RwLock<u16>>,
    pub pin: Arc<RwLock<String>>,
}

impl Default for WebRemoteState {
    fn default() -> Self {
        Self {
            is_running: Arc::new(AtomicBool::new(false)),
            port: Arc::new(RwLock::new(9876)),
            pin: Arc::new(RwLock::new("1234".to_string())),
        }
    }
}

pub fn get_local_ip() -> String {
    if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if socket.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = socket.local_addr() {
                return addr.ip().to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

pub struct WebRemoteServer {
    state: WebRemoteState,
}

impl WebRemoteServer {
    pub fn new(state: WebRemoteState) -> Self {
        Self { state }
    }

    pub async fn start(
        &self,
        port: u16,
        pin: String,
        download_mgr: DownloadManager,
        db: Database,
        _app: Option<AppHandle>,
    ) -> Result<String, String> {
        if self.state.is_running.load(Ordering::SeqCst) {
            return Ok(format!("http://{}:{}", get_local_ip(), *self.state.port.read().await));
        }

        {
            let mut p = self.state.port.write().await;
            *p = port;
            let mut pn = self.state.pin.write().await;
            *pn = pin.clone();
        }

        let addr = format!("0.0.0.0:{}", port);
        let listener = TcpListener::bind(&addr).await.map_err(|e| e.to_string())?;
        self.state.is_running.store(true, Ordering::SeqCst);

        let running_flag = self.state.is_running.clone();
        let expected_pin = pin.clone();

        tokio::spawn(async move {
            tracing::info!("Grabit LAN Web Remote listening on {}", addr);
            while running_flag.load(Ordering::SeqCst) {
                match listener.accept().await {
                    Ok((mut stream, _)) => {
                        let dl_mgr = download_mgr.clone();
                        let db_clone = db.clone();
                        let pin_check = expected_pin.clone();

                        tokio::spawn(async move {
                            let mut buf = [0u8; 4096];
                            let n = match stream.read(&mut buf).await {
                                Ok(n) if n > 0 => n,
                                _ => return,
                            };

                            let request = String::from_utf8_lossy(&buf[..n]);
                            let first_line = request.lines().next().unwrap_or("");
                            let mut parts = first_line.split_whitespace();
                            let method = parts.next().unwrap_or("GET");
                            let path_and_query = parts.next().unwrap_or("/");

                            let mut path_parts = path_and_query.split('?');
                            let path = path_parts.next().unwrap_or("/");
                            let query = path_parts.next().unwrap_or("");

                            // Auth check for /api
                            let mut authorized = false;
                            if path.starts_with("/api") {
                                for q in query.split('&') {
                                    if let Some(p) = q.strip_prefix("pin=") {
                                        if p == pin_check {
                                            authorized = true;
                                        }
                                    }
                                }
                                for line in request.lines() {
                                    if line.to_lowercase().starts_with("authorization:") {
                                        let auth_val = line[14..].trim();
                                        if auth_val.strip_prefix("Bearer ").map(|s| s.trim()) == Some(&pin_check) {
                                            authorized = true;
                                        }
                                    }
                                }
                            }

                            let response = match (method, path) {
                                ("GET", "/") => {
                                    let html = get_embedded_remote_html();
                                    format!(
                                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                        html.len(),
                                        html
                                    )
                                }
                                ("GET", "/api/status") => {
                                    if !authorized {
                                        "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"error\":\"Invalid PIN\"}".to_string()
                                    } else {
                                        let (count, speed) = dl_mgr.aggregate().await;
                                        let downloads = crate::database::repository::downloads_repo::list(db_clone.pool(), None)
                                            .await
                                            .unwrap_or_default();

                                        let json = serde_json::json!({
                                            "activeCount": count,
                                            "totalSpeed": speed,
                                            "downloads": downloads
                                        });
                                        let body = json.to_string();
                                        format!(
                                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                                            body.len(),
                                            body
                                        )
                                    }
                                }
                                ("POST", "/api/pause_all") => {
                                    if !authorized {
                                        "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n".to_string()
                                    } else {
                                        dl_mgr.pause_all().await;
                                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"status\":\"paused\"}".to_string()
                                    }
                                }
                                ("POST", "/api/resume_all") => {
                                    if !authorized {
                                        "HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n".to_string()
                                    } else {
                                        dl_mgr.resume_all().await;
                                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n{\"status\":\"resumed\"}".to_string()
                                    }
                                }
                                _ => {
                                    "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_string()
                                }
                            };

                            let _ = stream.write_all(response.as_bytes()).await;
                        });
                    }
                    Err(_) => break,
                }
            }
        });

        let local_url = format!("http://{}:{}", get_local_ip(), port);
        Ok(local_url)
    }

    pub fn stop(&self) {
        self.state.is_running.store(false, Ordering::SeqCst);
    }
}

fn get_embedded_remote_html() -> &'static str {
    r#"<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Grabit Remote</title>
  <style>
    :root {
      --bg: #090a0f;
      --card: #13151f;
      --border: #232738;
      --text: #f0f2f5;
      --muted: #8c93a8;
      --accent: #d99a26;
      --success: #22c55e;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background: var(--bg); color: var(--text); padding: 1.25rem; min-height: 100vh; }
    .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.5rem; }
    .logo { font-size: 1.25rem; font-weight: 700; letter-spacing: -0.02em; color: var(--accent); }
    .status-badge { font-size: 0.75rem; background: var(--border); padding: 0.25rem 0.5rem; border-radius: 999px; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 1rem; padding: 1.25rem; margin-bottom: 1rem; }
    .speed-banner { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.5rem; }
    .speed-value { font-size: 1.75rem; font-weight: 800; color: var(--text); font-variant-numeric: tabular-nums; }
    .btn-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-top: 1rem; }
    button { background: var(--card); border: 1px solid var(--border); color: var(--text); padding: 0.75rem; border-radius: 0.75rem; font-weight: 600; font-size: 0.875rem; cursor: pointer; transition: all 0.2s; }
    button.primary { background: var(--accent); border-color: var(--accent); color: #000; }
    button:active { transform: scale(0.97); }
    .download-item { padding: 0.75rem 0; border-bottom: 1px solid var(--border); }
    .download-item:last-child { border-bottom: none; }
    .download-name { font-size: 0.875rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 0.25rem; }
    .download-meta { display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--muted); }
    .progress-bar { width: 100%; height: 6px; background: var(--border); border-radius: 999px; margin-top: 0.5rem; overflow: hidden; }
    .progress-fill { height: 100%; background: var(--accent); border-radius: 999px; width: 0%; transition: width 0.3s; }
    .pin-modal { position: fixed; inset: 0; background: rgba(0,0,0,0.85); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 1rem; }
    .pin-box { background: var(--card); border: 1px solid var(--border); border-radius: 1rem; padding: 1.5rem; width: 100%; max-width: 320px; text-align: center; }
    input { width: 100%; background: var(--bg); border: 1px solid var(--border); color: var(--text); padding: 0.75rem; border-radius: 0.75rem; font-size: 1.25rem; text-align: center; letter-spacing: 0.2em; margin: 1rem 0; }
  </style>
</head>
<body>
  <div id="app">
    <div class="header">
      <div class="logo">GRABIT REMOTE</div>
      <div class="status-badge" id="conn-status">Connected</div>
    </div>

    <div class="card">
      <div class="speed-banner">
        <span style="font-size: 0.75rem; color: var(--muted); text-transform: uppercase; font-weight: 600;">Total Throughput</span>
        <span id="active-count" style="font-size: 0.75rem; color: var(--muted);">0 active</span>
      </div>
      <div class="speed-value" id="speed">0.0 MB/s</div>
      <div class="btn-row">
        <button onclick="control('pause_all')">Pause All</button>
        <button onclick="control('resume_all')" class="primary">Resume All</button>
      </div>
    </div>

    <div class="card">
      <h3 style="font-size: 0.875rem; font-weight: 600; margin-bottom: 0.75rem;">Active Downloads</h3>
      <div id="downloads-list">
        <div style="text-align: center; color: var(--muted); padding: 1rem; font-size: 0.8rem;">No active downloads</div>
      </div>
    </div>
  </div>

  <div id="pin-modal" class="pin-modal" style="display: none;">
    <div class="pin-box">
      <h3 style="margin-bottom: 0.25rem;">Enter Remote PIN</h3>
      <p style="font-size: 0.75rem; color: var(--muted);">Check Grabit Settings &rarr; LAN Remote</p>
      <input type="password" id="pin-input" maxlength="8" placeholder="••••" />
      <button class="primary" style="width: 100%;" onclick="submitPin()">Connect</button>
    </div>
  </div>

  <script>
    let currentPin = localStorage.getItem('grabit_remote_pin') || '';

    function checkPin() {
      if (!currentPin) {
        document.getElementById('pin-modal').style.display = 'flex';
      } else {
        document.getElementById('pin-modal').style.display = 'none';
        refresh();
      }
    }

    function submitPin() {
      currentPin = document.getElementById('pin-input').value.trim();
      localStorage.setItem('grabit_remote_pin', currentPin);
      document.getElementById('pin-modal').style.display = 'none';
      refresh();
    }

    async function control(action) {
      try {
        await fetch(`/api/${action}`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${currentPin}` }
        });
        refresh();
      } catch (e) {}
    }

    async function refresh() {
      if (!currentPin) return;
      try {
        const res = await fetch('/api/status', {
          headers: { 'Authorization': `Bearer ${currentPin}` }
        });
        if (res.status === 401) {
          currentPin = '';
          checkPin();
          return;
        }
        const data = await res.json();
        document.getElementById('active-count').innerText = `${data.activeCount} active`;
        document.getElementById('speed').innerText = `${(data.totalSpeed / 1000000).toFixed(1)} MB/s`;

        const list = document.getElementById('downloads-list');
        if (!data.downloads || data.downloads.length === 0) {
          list.innerHTML = '<div style="text-align: center; color: var(--muted); padding: 1rem; font-size: 0.8rem;">No downloads found</div>';
          return;
        }

        list.innerHTML = data.downloads.map(d => {
          const total = d.file_size || 0;
          const prog = total > 0 ? Math.round((d.downloaded_bytes / total) * 100) : 0;
          return `
            <div class="download-item">
              <div class="download-name">${d.filename}</div>
              <div class="download-meta">
                <span>${d.status.toUpperCase()}</span>
                <span>${prog}%</span>
              </div>
              <div class="progress-bar">
                <div class="progress-fill" style="width: ${prog}%"></div>
              </div>
            </div>
          `;
        }).join('');
      } catch (e) {
        document.getElementById('conn-status').innerText = 'Offline';
      }
    }

    checkPin();
    setInterval(refresh, 2000);
  </script>
</body>
</html>"#
}
