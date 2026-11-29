use std::collections::HashMap;
use std::path::PathBuf;
use serde::Deserialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

use super::authentication::{self, BROWSERS};
use super::bundle::{ensure_extracted_extensions, CHROME_EXT_ZIP, FIREFOX_EXT_ZIP};
use super::messages::{queue_browser_download_with_headers, APP_VERSION};
use crate::commands::browser::open_folder_on_os;
use crate::database::repository::{downloads_repo, queues_repo};
use crate::database::Database;
use crate::downloader::DownloadManager;
use crate::filesystem::resolve_download_directory;
use crate::network::build_client_with_headers;
use crate::queue::priority::QueuePriority;
use crate::queue::QueueManager;
use crate::resolver::FormatSource;
use crate::settings::SettingsManager;

pub const BRIDGE_PORT: u16 = 49876;
const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AnalyzeReq {
    url: String,
    #[serde(default)]
    headers: Option<HashMap<String, String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DownloadReq {
    url: String,
    #[serde(default)]
    filename: Option<String>,
    #[serde(default)]
    format_source: Option<FormatSource>,
    #[serde(default)]
    headers: Option<HashMap<String, String>>,
    #[serde(default)]
    auto_start: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchReqItem {
    url: String,
    #[serde(default)]
    filename: Option<String>,
    #[serde(default)]
    headers: Option<HashMap<String, String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BatchReq {
    items: Vec<BatchReqItem>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ControlReq {
    action: String,
    #[serde(default)]
    id: Option<String>,
}

fn normalize_browser_client(raw: Option<&str>) -> String {
    match raw.unwrap_or("chrome").trim().to_lowercase().as_str() {
        s if s.contains("firefox") => "firefox".to_string(),
        s if s.contains("brave") => "brave".to_string(),
        s if s.contains("edge") || s.contains("edg") => "edge".to_string(),
        s if s.contains("chromium") => "chromium".to_string(),
        _ => "chrome".to_string(),
    }
}

fn query_param(query: &str, key: &str) -> Option<String> {
    let prefix = format!("{}=", key);
    query
        .split('&')
        .find_map(|pair| pair.strip_prefix(&prefix))
        .map(|v| v.to_string())
}

async fn read_http_request(
    stream: &mut TcpStream,
) -> Option<(String, String, HashMap<String, String>, Vec<u8>)> {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let header_end;

    loop {
        let n = stream.read(&mut tmp).await.ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = pos + 4;
            break;
        }
        if buf.len() > 64 * 1024 {
            return None;
        }
    }

    let header_str = String::from_utf8_lossy(&buf[..header_end]);
    let mut lines = header_str.lines();
    let request_line = lines.next()?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next()?.to_uppercase();
    let path_and_query = parts.next().unwrap_or("/").to_string();

    let mut headers = HashMap::new();
    let mut content_length = 0usize;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_lowercase();
            let val = v.trim().to_string();
            if key == "content-length" {
                content_length = val.parse::<usize>().unwrap_or(0);
            }
            headers.insert(key, val);
        }
    }

    if content_length > MAX_BODY_BYTES {
        return None;
    }

    while buf.len() - header_end < content_length {
        let n = stream.read(&mut tmp).await.ok()?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&tmp[..n]);
        if buf.len() - header_end >= MAX_BODY_BYTES {
            break;
        }
    }

    let body = buf[header_end..(header_end + content_length).min(buf.len())].to_vec();
    Some((method, path_and_query, headers, body))
}

fn http_bytes_response(
    status_line: &str,
    content_type: &str,
    extra_headers: &[(&str, &str)],
    body: &[u8],
) -> Vec<u8> {
    let mut head = format!(
        "HTTP/1.1 {}\r\n\
         Content-Type: {}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
         Access-Control-Allow-Headers: Content-Type, X-Grabit-Client\r\n\
         Content-Length: {}\r\n",
        status_line,
        content_type,
        body.len()
    );
    for (k, v) in extra_headers {
        head.push_str(&format!("{}: {}\r\n", k, v));
    }
    head.push_str("Connection: close\r\n\r\n");

    let mut out = Vec::with_capacity(head.len() + body.len());
    out.extend_from_slice(head.as_bytes());
    out.extend_from_slice(body);
    out
}

fn http_json_response(status_line: &str, body: &serde_json::Value) -> Vec<u8> {
    let json_str = body.to_string();
    http_bytes_response(
        status_line,
        "application/json; charset=utf-8",
        &[],
        json_str.as_bytes(),
    )
}

fn http_no_content_response() -> Vec<u8> {
    b"HTTP/1.1 204 No Content\r\n\
     Access-Control-Allow-Origin: *\r\n\
     Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n\
     Access-Control-Allow-Headers: Content-Type, X-Grabit-Client\r\n\
     Content-Length: 0\r\n\
     Connection: close\r\n\r\n"
        .to_vec()
}

fn html_escape(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn build_setup_html(browser: &str, chrome_path: &str, firefox_path: &str) -> String {
    let is_firefox = browser == "firefox";
    let browser_title = match browser {
        "brave" => "Brave",
        "edge" => "Microsoft Edge",
        "chromium" => "Chromium",
        "firefox" => "Firefox",
        _ => "Google Chrome",
    };
    let ext_page_url = match browser {
        "brave" => "brave://extensions",
        "edge" => "edge://extensions",
        "chromium" => "chrome://extensions",
        "firefox" => "about:debugging#/runtime/this-firefox",
        _ => "chrome://extensions",
    };
    let active_folder = if is_firefox { firefox_path } else { chrome_path };
    let esc_folder = html_escape(active_folder);
    let esc_ext_url = html_escape(ext_page_url);
    let esc_browser_title = html_escape(browser_title);

    let steps_html = if is_firefox {
        format!(
            r#"
            <ol class="steps">
              <li>
                <span class="step-num">1</span>
                <div>
                  <strong>Open Firefox Add-on Debugging</strong>
                  <p>Copy <code>{ext_url}</code>, open a new tab, and paste it in the address bar.</p>
                </div>
              </li>
              <li>
                <span class="step-num">2</span>
                <div>
                  <strong>Load Grabit Extension</strong>
                  <p>Click <strong>Load Temporary Add-on</strong> and choose <code>manifest.json</code> inside <code>{folder}</code>.</p>
                </div>
              </li>
            </ol>"#,
            ext_url = esc_ext_url,
            folder = esc_folder
        )
    } else {
        format!(
            r#"
            <ol class="steps">
              <li>
                <span class="step-num">1</span>
                <div>
                  <strong>Open {browser_title} Extensions Page</strong>
                  <p>Browsers block automatic links to internal settings pages for security. Click <strong>Copy {ext_url}</strong> below, open a new tab, paste it in the address bar, and press Enter.</p>
                </div>
              </li>
              <li>
                <span class="step-num">2</span>
                <div>
                  <strong>Turn ON Developer Mode &amp; Load Folder</strong>
                  <p>Toggle <strong>Developer mode</strong> ON at the top right, then click <strong>Load unpacked</strong> (or drag the opened <code>chrome</code> folder straight onto the extensions tab).</p>
                </div>
              </li>
            </ol>"#,
            browser_title = esc_browser_title,
            ext_url = esc_ext_url
        )
    };

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Grabit Extension Setup</title>
<style>
  :root {{
    --bg: #0b0e14;
    --card: #131823;
    --border: #232b3b;
    --text: #f3f6fc;
    --muted: #9aa5b8;
    --accent: #3b82f6;
    --accent2: #06b6d4;
    --ok: #10b981;
    --warn: #f59e0b;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: Inter, system-ui, -apple-system, sans-serif;
    background: radial-gradient(circle at top, #141b2d, var(--bg) 60%);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
  }}
  .wrap {{
    width: 100%;
    max-width: 680px;
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 28px;
    box-shadow: 0 24px 60px rgba(0,0,0,0.45);
  }}
  .hdr {{ display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }}
  .brand {{ font-size: 20px; font-weight: 700; letter-spacing: 0.04em; }}
  .ver {{ font-size: 12px; color: var(--accent2); background: rgba(6,182,212,0.12); padding: 4px 10px; border-radius: 999px; font-weight: 600; }}
  .status {{
    display: flex; align-items: center; gap: 12px;
    padding: 14px 16px; border-radius: 12px; margin-bottom: 20px;
    border: 1px solid rgba(245,158,11,0.35); background: rgba(245,158,11,0.08); color: #fde68a;
  }}
  .status.connected {{
    border-color: rgba(16,185,129,0.45); background: rgba(16,185,129,0.12); color: #a7f3d0;
  }}
  .dot {{ width: 10px; height: 10px; border-radius: 50%; background: var(--warn); flex-shrink: 0; }}
  .status.connected .dot {{ background: var(--ok); }}
  .status h2 {{ font-size: 14px; font-weight: 600; margin-bottom: 2px; }}
  .status p {{ font-size: 12px; opacity: 0.85; }}
  .actions {{ display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 20px; }}
  button, a.btn {{
    cursor: pointer; border: 1px solid var(--border); background: #1c2434; color: var(--text);
    padding: 10px 14px; border-radius: 10px; font-size: 13px; font-weight: 600;
    text-decoration: none; display: inline-flex; align-items: center; gap: 8px;
  }}
  button.primary {{ background: linear-gradient(135deg, var(--accent), var(--accent2)); border: none; color: #fff; }}
  button:hover, a.btn:hover {{ filter: brightness(1.1); }}
  .path-box {{
    background: #0d111a; border: 1px solid var(--border); border-radius: 10px;
    padding: 12px 14px; margin-bottom: 20px;
  }}
  .path-label {{ font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 6px; }}
  .path-val {{ font-family: ui-monospace, monospace; font-size: 12px; color: #e2e8f0; word-break: break-all; user-select: all; }}
  .steps {{ list-style: none; display: flex; flex-direction: column; gap: 14px; }}
  .steps li {{ display: flex; gap: 12px; align-items: flex-start; font-size: 13px; line-height: 1.5; color: #cbd5e1; }}
  .step-num {{
    width: 24px; height: 24px; border-radius: 50%; background: rgba(59,130,246,0.18); color: #93c5fd;
    font-weight: 700; font-size: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px;
  }}
  code {{ background: #1c2434; padding: 2px 6px; border-radius: 5px; font-family: ui-monospace, monospace; font-size: 12px; color: #7dd3fc; }}
  .toast {{ font-size: 12px; color: var(--ok); margin-top: 10px; min-height: 18px; }}
</style>
</head>
<body>
  <div class="wrap">
    <div class="hdr">
      <div class="brand">GRABIT EXTENSION SETUP</div>
      <div class="ver">Version {version}</div>
    </div>

    <div id="status-box" class="status">
      <span class="dot"></span>
      <div>
        <h2 id="status-title">Waiting for Grabit Extension in {browser_title}</h2>
        <p id="status-desc">Load the extension folder shown below. This page turns green automatically as soon as it connects.</p>
      </div>
    </div>

    <div class="actions">
      <button class="primary" onclick="copyText('{ext_url}', 'Copied {ext_url}! Open a new tab and paste it into the address bar.')">
        Copy {ext_url}
      </button>
      <button onclick="openFolder()">Open Extension Folder</button>
      <button onclick="copyText('{folder}', 'Extension folder path copied to clipboard!')">Copy Folder Path</button>
      <a class="btn" href="/download-ext?browser={browser}">Download Extension Archive</a>
    </div>

    <div class="path-box">
      <div class="path-label">Extension Folder Location on Your PC</div>
      <div class="path-val">{folder}</div>
    </div>

    {steps}

    <div id="toast" class="toast"></div>
  </div>

<script>
  const BROWSER = '{browser}';
  function showToast(msg) {{
    document.getElementById('toast').textContent = msg;
  }}
  async function copyText(val, msg) {{
    try {{
      await navigator.clipboard.writeText(val);
      showToast(msg);
    }} catch {{
      prompt('Copy this value:', val);
    }}
  }}
  async function openFolder() {{
    try {{
      await fetch('/open-folder?browser=' + encodeURIComponent(BROWSER), {{ method: 'POST' }});
      showToast('Opened extension folder in your file manager.');
    }} catch {{
      showToast('Open this path in your file manager: {folder}');
    }}
  }}
  async function pollState() {{
    try {{
      const res = await fetch('/browser-state');
      const data = await res.json();
      const box = document.getElementById('status-box');
      const title = document.getElementById('status-title');
      const desc = document.getElementById('status-desc');
      if (data && data.connected) {{
        box.classList.add('connected');
        const list = Array.isArray(data.connectedBrowsers) && data.connectedBrowsers.length
          ? ' (' + data.connectedBrowsers.join(', ') + ')'
          : '';
        title.textContent = 'Grabit Extension is Connected and Ready to Use' + list;
        desc.textContent = 'Downloads, cookies, and high-speed video sniffing are now active in real time.';
      }} else {{
        box.classList.remove('connected');
      }}
    }} catch {{
      // Grabit offline
    }}
  }}
  pollState();
  setInterval(pollState, 1000);
</script>
</body>
</html>"#,
        version = html_escape(APP_VERSION),
        browser_title = esc_browser_title,
        ext_url = esc_ext_url,
        folder = esc_folder,
        browser = html_escape(browser),
        steps = steps_html,
    )
}

pub async fn start_loopback_bridge(
    app: AppHandle,
    db: Database,
    settings_mgr: SettingsManager,
    download_mgr: DownloadManager,
    queue_mgr: QueueManager,
    app_data_dir: PathBuf,
) {
    let addr = format!("127.0.0.1:{}", BRIDGE_PORT);
    let listener = match TcpListener::bind(&addr).await {
        Ok(l) => {
            tracing::info!("Grabit browser bridge listening on http://{}", addr);
            l
        }
        Err(e) => {
            tracing::warn!("Could not bind Grabit browser bridge on {}: {}", addr, e);
            return;
        }
    };

    loop {
        let Ok((mut stream, _)) = listener.accept().await else {
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
            continue;
        };

        let app_c = app.clone();
        let db_c = db.clone();
        let settings_c = settings_mgr.clone();
        let dl_c = download_mgr.clone();
        let q_c = queue_mgr.clone();
        let data_dir_c = app_data_dir.clone();

        tokio::spawn(async move {
            let Some((method, path_and_query, req_headers, body)) = read_http_request(&mut stream).await else {
                return;
            };

            if method == "OPTIONS" {
                let _ = stream.write_all(&http_no_content_response()).await;
                return;
            }

            let (path, query) = match path_and_query.split_once('?') {
                Some((p, q)) => (p, q),
                None => (path_and_query.as_str(), ""),
            };

            let ext_header = req_headers.get("x-grabit-client").map(|s| s.as_str());
            let client_browser = normalize_browser_client(ext_header);

            // Only real extension requests carrying X-Grabit-Client update live presence
            if ext_header.is_some() {
                let _ = authentication::write_presence(&data_dir_c, &client_browser);
                let _ = app_c.emit("browser:connected", &client_browser);
            }

            let response: Vec<u8> = match (method.as_str(), path) {
                ("GET", "/ping") => http_json_response(
                    "200 OK",
                    &json!({
                        "ok": true,
                        "connected": true,
                        "appRunning": true,
                        "appVersion": APP_VERSION,
                        "browser": client_browser
                    }),
                ),
                ("GET", "/browser-state") => {
                    let base = ensure_extracted_extensions().ok();
                    let chrome_path = base
                        .as_ref()
                        .map(|b| b.join("chrome").to_string_lossy().to_string())
                        .unwrap_or_default();
                    let firefox_path = base
                        .as_ref()
                        .map(|b| b.join("firefox").to_string_lossy().to_string())
                        .unwrap_or_default();
                    let connected_browsers: Vec<&str> = BROWSERS
                        .iter()
                        .copied()
                        .filter(|b| authentication::is_browser_connected(&data_dir_c, b))
                        .collect();
                    http_json_response(
                        "200 OK",
                        &json!({
                            "ok": true,
                            "appVersion": APP_VERSION,
                            "connected": !connected_browsers.is_empty(),
                            "connectedBrowsers": connected_browsers,
                            "chromePath": chrome_path,
                            "firefoxPath": firefox_path
                        }),
                    )
                }
                ("GET", "/setup") => {
                    let browser_q = normalize_browser_client(query_param(query, "browser").as_deref());
                    let base = ensure_extracted_extensions().ok();
                    let chrome_path = base
                        .as_ref()
                        .map(|b| b.join("chrome").to_string_lossy().to_string())
                        .unwrap_or_else(|| "Downloads/GrabitExtension/chrome".to_string());
                    let firefox_path = base
                        .as_ref()
                        .map(|b| b.join("firefox").to_string_lossy().to_string())
                        .unwrap_or_else(|| "Downloads/GrabitExtension/firefox".to_string());
                    let html = build_setup_html(&browser_q, &chrome_path, &firefox_path);
                    http_bytes_response("200 OK", "text/html; charset=utf-8", &[], html.as_bytes())
                }
                ("POST", "/open-folder") => {
                    let browser_q = normalize_browser_client(query_param(query, "browser").as_deref());
                    let sub = if browser_q == "firefox" { "firefox" } else { "chrome" };
                    let ok = match ensure_extracted_extensions() {
                        Ok(base) => open_folder_on_os(&app_c, &base.join(sub)),
                        Err(_) => false,
                    };
                    http_json_response("200 OK", &json!({ "ok": ok }))
                }
                ("GET", "/download-ext") => {
                    let browser_q = normalize_browser_client(query_param(query, "browser").as_deref());
                    if browser_q == "firefox" {
                        http_bytes_response(
                            "200 OK",
                            "application/x-xpinstall",
                            &[(
                                "Content-Disposition",
                                "attachment; filename=\"grabit.firefox.xpi\"",
                            )],
                            FIREFOX_EXT_ZIP,
                        )
                    } else {
                        http_bytes_response(
                            "200 OK",
                            "application/zip",
                            &[(
                                "Content-Disposition",
                                "attachment; filename=\"grabit.chrome.zip\"",
                            )],
                            CHROME_EXT_ZIP,
                        )
                    }
                }
                ("GET", "/status") => {
                    let (active_count, total_speed) = dl_c.aggregate().await;
                    let queued_count = queues_repo::list_queued_ids(db_c.pool(), "main")
                        .await
                        .map(|v| v.len())
                        .unwrap_or(0);
                    let downloads = downloads_repo::list(db_c.pool(), None)
                        .await
                        .unwrap_or_default()
                        .into_iter()
                        .take(10)
                        .map(|d| {
                            json!({
                                "id": d.id,
                                "filename": d.filename,
                                "status": d.status,
                                "downloadedBytes": d.downloaded_bytes,
                                "fileSize": d.file_size,
                                "speed": d.speed,
                                "eta": d.eta,
                            })
                        })
                        .collect::<Vec<_>>();

                    http_json_response(
                        "200 OK",
                        &json!({
                            "ok": true,
                            "connected": true,
                            "appRunning": true,
                            "appVersion": APP_VERSION,
                            "activeCount": active_count,
                            "totalSpeed": total_speed,
                            "queued": queued_count,
                            "downloads": downloads
                        }),
                    )
                }
                ("POST", "/analyze") => match serde_json::from_slice::<AnalyzeReq>(&body) {
                    Ok(req) => {
                        let cleaned = crate::resolver::extract_url_from_input(&req.url);
                        match crate::security::validate_download_url(&cleaned) {
                            Ok(valid_url) => {
                                let settings = settings_c.get().await;
                                let extra = req.headers.unwrap_or_default();
                                let client = build_client_with_headers(&settings, &extra)
                                    .unwrap_or_else(|_| reqwest::Client::new());
                                match crate::resolver::analyze(
                                    &valid_url,
                                    &client,
                                    settings.network_timeout_sec as u64,
                                )
                                .await
                                {
                                    Ok(resource) => http_json_response(
                                        "200 OK",
                                        &json!({ "ok": true, "resource": resource }),
                                    ),
                                    Err(e) => http_json_response(
                                        "200 OK",
                                        &json!({ "ok": false, "message": e.to_string() }),
                                    ),
                                }
                            }
                            Err(e) => http_json_response(
                                "400 Bad Request",
                                &json!({ "ok": false, "message": e.to_string() }),
                            ),
                        }
                    }
                    Err(e) => http_json_response(
                        "400 Bad Request",
                        &json!({ "ok": false, "message": format!("Invalid JSON: {}", e) }),
                    ),
                },
                ("POST", "/download") => match serde_json::from_slice::<DownloadReq>(&body) {
                    Ok(req) => {
                        match queue_browser_download_with_headers(
                            &db_c,
                            &req.url,
                            req.filename.as_deref(),
                            req.format_source,
                            req.headers,
                        )
                        .await
                        {
                            Ok(id) => {
                                if req.auto_start != Some(false) {
                                    let _ = dl_c.start_download(&id).await;
                                }
                                let _ = app_c.emit("browser:external-change", ());
                                http_json_response(
                                    "200 OK",
                                    &json!({ "ok": true, "id": id, "appRunning": true }),
                                )
                            }
                            Err((code, msg)) => http_json_response(
                                "400 Bad Request",
                                &json!({ "ok": false, "code": code, "message": msg }),
                            ),
                        }
                    }
                    Err(e) => http_json_response(
                        "400 Bad Request",
                        &json!({ "ok": false, "message": format!("Invalid JSON: {}", e) }),
                    ),
                },
                ("POST", "/batch") => match serde_json::from_slice::<BatchReq>(&body) {
                    Ok(req) => {
                        let mut ids = Vec::new();
                        for item in req.items {
                            if let Ok(id) = queue_browser_download_with_headers(
                                &db_c,
                                &item.url,
                                item.filename.as_deref(),
                                None,
                                item.headers,
                            )
                            .await
                            {
                                let _ = q_c.enqueue(&id, QueuePriority::Normal).await;
                                ids.push(id);
                            }
                        }
                        let _ = app_c.emit("browser:external-change", ());
                        let count = ids.len();
                        http_json_response(
                            "200 OK",
                            &json!({ "ok": count > 0, "ids": ids, "count": count }),
                        )
                    }
                    Err(e) => http_json_response(
                        "400 Bad Request",
                        &json!({ "ok": false, "message": format!("Invalid JSON: {}", e) }),
                    ),
                },
                ("POST", "/control") => match serde_json::from_slice::<ControlReq>(&body) {
                    Ok(req) => {
                        let ok = match req.action.as_str() {
                            "pause" => {
                                if let Some(ref id) = req.id {
                                    dl_c.pause_download(id).await.is_ok()
                                } else {
                                    dl_c.pause_all().await;
                                    true
                                }
                            }
                            "resume" => {
                                if let Some(ref id) = req.id {
                                    dl_c.resume_download(id).await.is_ok()
                                } else {
                                    dl_c.resume_all().await;
                                    true
                                }
                            }
                            "focus" => {
                                if let Some(w) = app_c.get_webview_window("main") {
                                    let _ = w.show();
                                    let _ = w.unminimize();
                                    let _ = w.set_focus();
                                    true
                                } else {
                                    false
                                }
                            }
                            "open_folder" => {
                                let set = settings_c.get().await;
                                let path = resolve_download_directory(&set.default_download_dir);
                                let _ = std::fs::create_dir_all(&path);
                                app_c
                                    .opener()
                                    .open_path(path.to_string_lossy(), None::<&str>)
                                    .is_ok()
                            }
                            _ => false,
                        };
                        let _ = app_c.emit("browser:external-change", ());
                        http_json_response("200 OK", &json!({ "ok": ok }))
                    }
                    Err(e) => http_json_response(
                        "400 Bad Request",
                        &json!({ "ok": false, "message": format!("Invalid JSON: {}", e) }),
                    ),
                },
                _ => http_json_response(
                    "404 Not Found",
                    &json!({ "ok": false, "error": "Not Found" }),
                ),
            };

            let _ = stream.write_all(&response).await;
        });
    }
}
