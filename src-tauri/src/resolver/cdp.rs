use std::collections::HashSet;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::{Duration, Instant};

use base64::Engine;
use reqwest::{Client, Url};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::process::{Child, Command};

use super::{FormatGroup, FormatSource, ResourceFormat, ResourceInfo};
use crate::browser::registration::{detect_installed_browser, BrowserTarget, DetectedBrowser};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;

/// Guard that ensures the headless browser process is killed and its temp profile removed on drop.
struct HeadlessSessionGuard {
    child: Option<Child>,
    temp_dir: PathBuf,
}

impl Drop for HeadlessSessionGuard {
    fn drop(&mut self) {
        if let Some(ref mut child) = self.child {
            let _ = child.start_kill();
        }
        let _ = std::fs::remove_dir_all(&self.temp_dir);
    }
}

#[derive(Debug, Clone)]
struct SniffedStream {
    url: String,
    kind: &'static str, // "hls" | "dash" | "video" | "audio"
    ext: String,
    label: String,
    size_bytes: Option<u64>,
}

/// Finds the best locally installed Chromium-based browser capable of CDP headless mode.
pub fn find_cdp_browser() -> Option<DetectedBrowser> {
    let order = [
        BrowserTarget::Chrome,
        BrowserTarget::Brave,
        BrowserTarget::Edge,
        BrowserTarget::Chromium,
    ];
    let mut flatpak_fallback = None;
    for target in order {
        if let Some(det) = detect_installed_browser(target) {
            if det.launch_program != "flatpak" {
                return Some(det);
            }
            if flatpak_fallback.is_none() {
                flatpak_fallback = Some(det);
            }
        }
    }
    flatpak_fallback
}

/// Minimal pure-Rust RFC 6455 WebSocket client for local Chrome DevTools Protocol (ws://127.0.0.1).
struct CdpWebSocket {
    stream: TcpStream,
    buf: Vec<u8>,
}

impl CdpWebSocket {
    async fn connect(ws_url: &str) -> Result<Self> {
        let parsed = Url::parse(ws_url).map_err(|e| GrabitError::Custom {
            code: "ERR_CDP_URL".into(),
            message: format!("Invalid CDP WebSocket URL: {}", e),
        })?;
        let host = parsed.host_str().unwrap_or("127.0.0.1");
        let port = parsed.port().unwrap_or(80);
        let mut path = parsed.path().to_string();
        if let Some(q) = parsed.query() {
            path.push('?');
            path.push_str(q);
        }

        let mut stream = TcpStream::connect((host, port))
            .await
            .map_err(GrabitError::Io)?;

        let nonce = uuid::Uuid::new_v4();
        let ws_key = base64::engine::general_purpose::STANDARD.encode(nonce.as_bytes());
        let req = format!(
            "GET {} HTTP/1.1\r\nHost: {}:{}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {}\r\nSec-WebSocket-Version: 13\r\n\r\n",
            path, host, port, ws_key
        );
        stream.write_all(req.as_bytes()).await.map_err(GrabitError::Io)?;

        // Read HTTP 101 handshake response headers
        let mut buf = Vec::with_capacity(4096);
        let mut chunk = [0u8; 1024];
        let header_end = loop {
            let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut chunk))
                .await
                .map_err(|_| GrabitError::Custom {
                    code: "ERR_CDP_HANDSHAKE".into(),
                    message: "Timed out waiting for headless browser DevTools handshake".into(),
                })?
                .map_err(GrabitError::Io)?;
            if n == 0 {
                return Err(GrabitError::Custom {
                    code: "ERR_CDP_EOF".into(),
                    message: "Headless browser closed DevTools connection during handshake".into(),
                });
            }
            buf.extend_from_slice(&chunk[..n]);
            if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                break pos + 4;
            }
            if buf.len() > 32_768 {
                return Err(GrabitError::Custom {
                    code: "ERR_CDP_HANDSHAKE".into(),
                    message: "Unexpectedly large CDP handshake response".into(),
                });
            }
        };

        let header_text = String::from_utf8_lossy(&buf[..header_end]);
        if !header_text.contains("101") {
            return Err(GrabitError::Custom {
                code: "ERR_CDP_HANDSHAKE".into(),
                message: format!(
                    "CDP WebSocket upgrade failed: {}",
                    header_text.lines().next().unwrap_or("")
                ),
            });
        }
        buf.drain(..header_end);
        Ok(Self { stream, buf })
    }

    async fn send_text(&mut self, payload: &str) -> Result<()> {
        let frame = encode_client_frame(0x1, payload.as_bytes());
        self.stream.write_all(&frame).await.map_err(GrabitError::Io)?;
        Ok(())
    }

    async fn send_pong(&mut self, payload: &[u8]) -> Result<()> {
        let frame = encode_client_frame(0xA, payload);
        self.stream.write_all(&frame).await.map_err(GrabitError::Io)?;
        Ok(())
    }

    async fn read_exact_buffered(&mut self, needed: usize, timeout: Duration) -> Result<Vec<u8>> {
        let mut tmp = [0u8; 4096];
        let deadline = Instant::now() + timeout;
        while self.buf.len() < needed {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                return Err(GrabitError::Custom {
                    code: "ERR_CDP_TIMEOUT".into(),
                    message: "CDP read timed out".into(),
                });
            }
            let n = tokio::time::timeout(rem, self.stream.read(&mut tmp))
                .await
                .map_err(|_| GrabitError::Custom {
                    code: "ERR_CDP_TIMEOUT".into(),
                    message: "CDP read timed out".into(),
                })?
                .map_err(GrabitError::Io)?;
            if n == 0 {
                return Err(GrabitError::Custom {
                    code: "ERR_CDP_EOF".into(),
                    message: "CDP connection closed".into(),
                });
            }
            self.buf.extend_from_slice(&tmp[..n]);
        }
        let out: Vec<u8> = self.buf.drain(..needed).collect();
        Ok(out)
    }

    async fn recv_text(&mut self, timeout: Duration) -> Result<Option<String>> {
        let mut assembled = Vec::new();
        let deadline = Instant::now() + timeout;

        loop {
            let rem = deadline.saturating_duration_since(Instant::now());
            if rem.is_zero() {
                return Ok(None);
            }
            let hdr = match self.read_exact_buffered(2, rem).await {
                Ok(h) => h,
                Err(_) => return Ok(None),
            };
            let fin = (hdr[0] & 0x80) != 0;
            let opcode = hdr[0] & 0x0F;
            let masked = (hdr[1] & 0x80) != 0;
            let len7 = (hdr[1] & 0x7F) as u64;

            let payload_len = if len7 == 126 {
                let ext = self.read_exact_buffered(2, rem).await?;
                u16::from_be_bytes([ext[0], ext[1]]) as usize
            } else if len7 == 127 {
                let ext = self.read_exact_buffered(8, rem).await?;
                u64::from_be_bytes([
                    ext[0], ext[1], ext[2], ext[3], ext[4], ext[5], ext[6], ext[7],
                ]) as usize
            } else {
                len7 as usize
            };

            // Guard against absurd payloads (> 8 MB)
            if payload_len > 8 * 1024 * 1024 {
                return Err(GrabitError::Custom {
                    code: "ERR_CDP_FRAME".into(),
                    message: "CDP frame exceeded safety limit".into(),
                });
            }

            let mask = if masked {
                let m = self.read_exact_buffered(4, rem).await?;
                Some([m[0], m[1], m[2], m[3]])
            } else {
                None
            };

            let mut payload = if payload_len > 0 {
                self.read_exact_buffered(payload_len, rem).await?
            } else {
                Vec::new()
            };

            if let Some(m) = mask {
                for (i, b) in payload.iter_mut().enumerate() {
                    *b ^= m[i % 4];
                }
            }

            match opcode {
                0x8 => return Ok(None), // Close
                0x9 => {
                    let _ = self.send_pong(&payload).await;
                }
                0xA => {} // Pong
                0x1 | 0x0 => {
                    assembled.extend_from_slice(&payload);
                    if fin {
                        return Ok(Some(String::from_utf8_lossy(&assembled).to_string()));
                    }
                }
                _ => {}
            }
        }
    }
}

fn encode_client_frame(opcode: u8, payload: &[u8]) -> Vec<u8> {
    let mut frame = Vec::with_capacity(payload.len() + 14);
    frame.push(0x80 | (opcode & 0x0F));
    let len = payload.len();
    if len <= 125 {
        frame.push(0x80 | (len as u8));
    } else if len <= 65535 {
        frame.push(0x80 | 126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(0x80 | 127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    let mask = [0x37u8, 0xFA, 0x21, 0x3D];
    frame.extend_from_slice(&mask);
    for (i, &b) in payload.iter().enumerate() {
        frame.push(b ^ mask[i % 4]);
    }
    frame
}

fn classify_network_media(
    raw_url: &str,
    mime_type: &str,
    content_length: Option<u64>,
) -> Option<SniffedStream> {
    if !raw_url.starts_with("http://") && !raw_url.starts_with("https://") {
        return None;
    }
    let lower_full = raw_url.to_lowercase();
    let lower_path = lower_full.split('?').next().unwrap_or(&lower_full);
    let mime = mime_type.split(';').next().unwrap_or(mime_type).trim().to_lowercase();

    // Skip local URLs & tiny HLS/DASH micro-segments / captions / UI sounds
    if lower_path.contains("127.0.0.1") || lower_path.contains("localhost") {
        return None;
    }
    if lower_path.ends_with(".ts")
        || lower_path.ends_with(".m4s")
        || lower_path.ends_with(".vtt")
        || lower_path.ends_with(".srt")
        || lower_path.ends_with(".key")
        || lower_path.ends_with(".cmfv")
        || lower_path.ends_with(".cmfa")
    {
        return None;
    }
    if (lower_full.contains("range=") || lower_full.contains("&sq=") || lower_full.contains("?sq="))
        && !lower_path.ends_with(".m3u8")
        && !lower_path.ends_with(".mpd")
    {
        return None;
    }
    if lower_path.contains("youtube.com/s/") || lower_path.contains("/search/audio/") {
        return None;
    }

    if lower_path.ends_with(".m3u8")
        || lower_full.contains(".m3u8?")
        || mime.contains("mpegurl")
    {
        return Some(SniffedStream {
            url: raw_url.to_string(),
            kind: "hls",
            ext: "mp4".into(),
            label: "HLS Stream (Auto)".into(),
            size_bytes: None,
        });
    }

    if lower_path.ends_with(".mpd")
        || lower_full.contains(".mpd?")
        || mime.contains("dash+xml")
    {
        return Some(SniffedStream {
            url: raw_url.to_string(),
            kind: "dash",
            ext: "mp4".into(),
            label: "DASH Stream (.mpd)".into(),
            size_bytes: None,
        });
    }

    let is_video_ext = lower_path.ends_with(".mp4")
        || lower_path.ends_with(".webm")
        || lower_path.ends_with(".mkv")
        || lower_path.ends_with(".mov");
    if mime.starts_with("video/") || is_video_ext {
        if let Some(len) = content_length {
            if len > 0 && len < 250_000 {
                return None;
            }
        } else if !is_video_ext {
            return None;
        }
        let ext = lower_path
            .rsplit('.')
            .next()
            .filter(|e| matches!(*e, "mp4" | "webm" | "mkv" | "mov"))
            .unwrap_or("mp4")
            .to_string();
        return Some(SniffedStream {
            url: raw_url.to_string(),
            kind: "video",
            ext: ext.clone(),
            label: format!("Direct Video ({})", ext.to_uppercase()),
            size_bytes: content_length.filter(|&n| n > 0),
        });
    }

    let is_audio_ext = lower_path.ends_with(".mp3")
        || lower_path.ends_with(".m4a")
        || lower_path.ends_with(".flac")
        || lower_path.ends_with(".opus")
        || lower_path.ends_with(".wav")
        || lower_path.ends_with(".aac");
    if mime.starts_with("audio/") || is_audio_ext {
        if let Some(len) = content_length {
            if len > 0 && len < 120_000 {
                return None;
            }
        } else if !is_audio_ext {
            return None;
        }
        let ext = lower_path
            .rsplit('.')
            .next()
            .filter(|e| matches!(*e, "mp3" | "m4a" | "flac" | "opus" | "wav" | "aac"))
            .unwrap_or("mp3")
            .to_string();
        return Some(SniffedStream {
            url: raw_url.to_string(),
            kind: "audio",
            ext: ext.clone(),
            label: format!("Direct Audio ({})", ext.to_uppercase()),
            size_bytes: content_length.filter(|&n| n > 0),
        });
    }

    None
}

async fn expand_hls_variants(
    client: &Client,
    master_url: &str,
    referer: &str,
) -> Vec<(String, String)> {
    let Ok(base) = Url::parse(master_url) else {
        return Vec::new();
    };
    let req = client
        .get(master_url)
        .timeout(Duration::from_secs(6))
        .header("Referer", referer);
    let Ok(resp) = req.send().await else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(text) = resp.text().await else {
        return Vec::new();
    };
    if !text.contains("#EXT-X-STREAM-INF") {
        return Vec::new();
    }

    let lines: Vec<&str> = text.lines().collect();
    let mut variants: Vec<(u32, u64, String, String)> = Vec::new();
    for i in 0..lines.len() {
        let line = lines[i].trim();
        if !line.starts_with("#EXT-X-STREAM-INF:") {
            continue;
        }
        let mut next_uri = "";
        for cand in &lines[(i + 1)..] {
            let t = cand.trim();
            if !t.is_empty() && !t.starts_with('#') {
                next_uri = t;
                break;
            }
        }
        if next_uri.is_empty() {
            continue;
        }
        let Ok(resolved) = base.join(next_uri) else {
            continue;
        };
        let height = line
            .split("RESOLUTION=")
            .nth(1)
            .and_then(|s| s.split([',', ' ']).next())
            .and_then(|res| res.split('x').nth(1))
            .and_then(|h| h.parse::<u32>().ok())
            .unwrap_or(0);
        let bandwidth = line
            .split("BANDWIDTH=")
            .nth(1)
            .and_then(|s| s.split([',', ' ']).next())
            .and_then(|b| b.parse::<u64>().ok())
            .unwrap_or(0);
        let label = if height > 0 {
            format!("HLS {}p", height)
        } else if bandwidth > 0 {
            format!("HLS {}k", bandwidth / 1000)
        } else {
            "HLS Stream".into()
        };
        variants.push((height, bandwidth, label, resolved.to_string()));
    }
    variants.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    variants
        .into_iter()
        .take(5)
        .map(|(_, _, label, url)| (label, url))
        .collect()
}

/// Launches a headless local Chromium-family browser over CDP to render a JS-heavy webpage
/// and intercept live `.m3u8`, `.mpd`, `.mp4`, `.webm`, and `.mp3` media streams (including inside iframes).
pub async fn deep_sniff_page(url: &Url, client: &Client) -> Result<ResourceInfo> {
    let browser = find_cdp_browser().ok_or_else(|| GrabitError::Custom {
        code: "ERR_NO_CDP_BROWSER".into(),
        message: "No Chromium-based browser (Chrome, Brave, Edge, or Chromium) was found on this system for Headless Deep Sniffing.".into(),
    })?;

    // Reserve a free ephemeral local TCP port
    let port = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(GrabitError::Io)?;
        listener.local_addr().map_err(GrabitError::Io)?.port()
    };

    let temp_dir = std::env::temp_dir().join(format!("grabit-cdp-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).map_err(GrabitError::Io)?;

    let mut cmd = Command::new(&browser.launch_program);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    for arg in &browser.launch_args_prefix {
        cmd.arg(arg);
    }
    cmd.arg("--headless=new")
        .arg(format!("--remote-debugging-port={}", port))
        .arg("--remote-allow-origins=*")
        .arg(format!("--user-data-dir={}", temp_dir.to_string_lossy()))
        .arg("--mute-audio")
        .arg("--autoplay-policy=no-user-gesture-required")
        .arg("--no-first-run")
        .arg("--no-default-browser-check")
        .arg("--disable-gpu")
        .arg("--disable-background-networking")
        .arg("about:blank")
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    let child = cmd.spawn().map_err(|e| GrabitError::Custom {
        code: "ERR_CDP_SPAWN".into(),
        message: format!("Failed to launch {} in headless mode: {}", browser.display_name, e),
    })?;

    let _guard = HeadlessSessionGuard {
        child: Some(child),
        temp_dir,
    };

    // Wait for CDP JSON endpoint (up to 6s)
    let list_url = format!("http://127.0.0.1:{}/json/list", port);
    let local_client = Client::builder()
        .timeout(Duration::from_secs(2))
        .build()?;

    let mut ws_url: Option<String> = None;
    for _ in 0..30 {
        tokio::time::sleep(Duration::from_millis(200)).await;
        if let Ok(resp) = local_client.get(&list_url).send().await {
            if let Ok(text) = resp.text().await {
                if let Ok(targets) = serde_json::from_str::<Vec<Value>>(&text) {
                    if let Some(t) = targets.iter().find(|t| {
                        t.get("type").and_then(|v| v.as_str()) == Some("page")
                            && t.get("webSocketDebuggerUrl").is_some()
                    }) {
                        ws_url = t
                            .get("webSocketDebuggerUrl")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        break;
                    }
                }
            }
        }
    }

    let ws_url = ws_url.ok_or_else(|| GrabitError::Custom {
        code: "ERR_CDP_READY".into(),
        message: format!(
            "Headless {} did not expose its DevTools interface in time.",
            browser.display_name
        ),
    })?;

    let mut ws = CdpWebSocket::connect(&ws_url).await?;
    let mut cmd_id: u64 = 1;

    // Enable Network, Page, and auto-attach to cross-origin iframes (flatten: true)
    for (method, params) in [
        ("Network.enable", json!({})),
        ("Page.enable", json!({})),
        ("Runtime.enable", json!({})),
        (
            "Target.setAutoAttach",
            json!({ "autoAttach": true, "waitForDebuggerOnStart": false, "flatten": true }),
        ),
        ("Page.navigate", json!({ "url": url.as_str() })),
    ] {
        let msg = json!({ "id": cmd_id, "method": method, "params": params });
        cmd_id += 1;
        ws.send_text(&msg.to_string()).await?;
    }

    let mut streams: Vec<SniffedStream> = Vec::new();
    let mut seen_urls: HashSet<String> = HashSet::new();
    let mut page_title: Option<String> = None;
    let mut triggered_play = false;
    let mut first_stream_at: Option<Instant> = None;
    let started = Instant::now();
    let max_duration = Duration::from_secs(12);

    while started.elapsed() < max_duration {
        // Once we found streams, give the player 2.5s more for master playlists/higher bitrates to appear, then finish fast
        if let Some(first_at) = first_stream_at {
            if first_at.elapsed() >= Duration::from_millis(2500) {
                break;
            }
        }

        // After 3.5s, nudge click-to-play players & read document.title if not done yet
        if !triggered_play && started.elapsed() >= Duration::from_millis(3500) {
            triggered_play = true;
            let eval = json!({
                "id": cmd_id,
                "method": "Runtime.evaluate",
                "params": {
                    "expression": r#"(() => {
                        document.querySelectorAll('video, audio').forEach(el => { try { el.muted = true; el.play().catch(()=>{}); } catch {} });
                        const sel = '.vjs-big-play-button, .jw-icon-display, .plyr__control--overlaid, button[aria-label*="Play" i], [class*="play-btn" i], [class*="playButton" i]';
                        document.querySelectorAll(sel).forEach(btn => { try { btn.click(); } catch {} });
                        return document.title || '';
                    })()"#,
                    "returnByValue": true
                }
            });
            cmd_id += 1;
            let _ = ws.send_text(&eval.to_string()).await;
        }

        let Some(raw_msg) = ws.recv_text(Duration::from_millis(400)).await? else {
            continue;
        };
        let Ok(v) = serde_json::from_str::<Value>(&raw_msg) else {
            continue;
        };

        // Capture document.title result
        if page_title.is_none() {
            if let Some(t) = v
                .pointer("/result/result/value")
                .and_then(|x| x.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
            {
                page_title = Some(t.to_string());
            }
        }

        let method = v.get("method").and_then(|m| m.as_str()).unwrap_or("");
        match method {
            "Target.attachedToTarget" => {
                // Enable Network sniffing inside embedded cross-origin player iframes too!
                if let Some(sid) = v.pointer("/params/sessionId").and_then(|s| s.as_str()) {
                    let enable_net = json!({
                        "id": cmd_id,
                        "sessionId": sid,
                        "method": "Network.enable",
                        "params": {}
                    });
                    cmd_id += 1;
                    let _ = ws.send_text(&enable_net.to_string()).await;
                }
            }
            "Page.loadEventFired" => {
                if !triggered_play {
                    triggered_play = true;
                    let eval = json!({
                        "id": cmd_id,
                        "method": "Runtime.evaluate",
                        "params": {
                            "expression": r#"(() => {
                                document.querySelectorAll('video, audio').forEach(el => { try { el.muted = true; el.play().catch(()=>{}); } catch {} });
                                const sel = '.vjs-big-play-button, .jw-icon-display, .plyr__control--overlaid, button[aria-label*="Play" i], [class*="play-btn" i], [class*="playButton" i]';
                                document.querySelectorAll(sel).forEach(btn => { try { btn.click(); } catch {} });
                                return document.title || '';
                            })()"#,
                            "returnByValue": true
                        }
                    });
                    cmd_id += 1;
                    let _ = ws.send_text(&eval.to_string()).await;
                }
            }
            "Network.responseReceived" => {
                let resp = v.pointer("/params/response");
                let r_url = resp.and_then(|r| r.get("url")).and_then(|u| u.as_str()).unwrap_or("");
                let mime = resp
                    .and_then(|r| r.get("mimeType"))
                    .and_then(|m| m.as_str())
                    .unwrap_or("");
                let content_len = resp
                    .and_then(|r| r.get("headers"))
                    .and_then(|h| h.as_object())
                    .and_then(|map| {
                        map.iter()
                            .find(|(k, _)| k.eq_ignore_ascii_case("content-length"))
                            .and_then(|(_, val)| val.as_str())
                            .and_then(|s| s.parse::<u64>().ok())
                    });

                if let Some(stream) = classify_network_media(r_url, mime, content_len) {
                    if seen_urls.insert(stream.url.clone()) {
                        if first_stream_at.is_none() {
                            first_stream_at = Some(Instant::now());
                        }
                        streams.push(stream);
                    }
                }
            }
            "Network.requestWillBeSent" => {
                let r_url = v
                    .pointer("/params/request/url")
                    .and_then(|u| u.as_str())
                    .unwrap_or("");
                if r_url.to_lowercase().contains(".m3u8") || r_url.to_lowercase().contains(".mpd") {
                    if let Some(stream) = classify_network_media(r_url, "", None) {
                        if seen_urls.insert(stream.url.clone()) {
                            if first_stream_at.is_none() {
                                first_stream_at = Some(Instant::now());
                            }
                            streams.push(stream);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    if streams.is_empty() {
        return Err(GrabitError::UnsupportedResource(
            "Headless browser sniffed the page for 12s but no playable video/audio stream started. Make sure the URL points to a specific video page (not a homepage), or capture it live via the Grabit Browser Extension.".into(),
        ));
    }

    // Prioritize HLS -> DASH -> Direct Video -> Direct Audio
    streams.sort_by_key(|s| match s.kind {
        "hls" => 0u8,
        "dash" => 1,
        "video" => 2,
        _ => 3,
    });

    let mut formats: Vec<ResourceFormat> = Vec::new();
    let mut seen_format_urls: HashSet<String> = HashSet::new();

    for (idx, s) in streams.iter().take(8).enumerate() {
        if s.kind == "hls" {
            let variants = expand_hls_variants(client, &s.url, url.as_str()).await;
            if !variants.is_empty() {
                for (v_idx, (label, v_url)) in variants.into_iter().enumerate() {
                    if !seen_format_urls.insert(v_url.clone()) {
                        continue;
                    }
                    formats.push(ResourceFormat {
                        id: format!("cdp-hls-{}-{}", idx, v_idx),
                        group: FormatGroup::Video,
                        label,
                        container: "mp4".into(),
                        size_bytes: None,
                        size_is_estimate: true,
                        tag: Some("Deep Sniffed HLS".into()),
                        duration_seconds: None,
                        source: FormatSource::Hls { playlist_url: v_url },
                    });
                }
                continue;
            }
        }

        if !seen_format_urls.insert(s.url.clone()) {
            continue;
        }
        let (group, source, tag) = match s.kind {
            "hls" => (
                FormatGroup::Video,
                FormatSource::Hls {
                    playlist_url: s.url.clone(),
                },
                "Deep Sniffed HLS",
            ),
            "dash" => (
                FormatGroup::Video,
                FormatSource::Dash {
                    mpd_url: s.url.clone(),
                    representation_id: String::new(),
                },
                "Deep Sniffed DASH",
            ),
            "audio" => (
                FormatGroup::Audio,
                FormatSource::Direct { url: s.url.clone() },
                "Deep Sniffed Audio",
            ),
            _ => (
                FormatGroup::Video,
                FormatSource::Direct { url: s.url.clone() },
                "Deep Sniffed Video",
            ),
        };

        formats.push(ResourceFormat {
            id: format!("cdp-{}-{}", s.kind, idx),
            group,
            label: s.label.clone(),
            container: s.ext.clone(),
            size_bytes: s.size_bytes,
            size_is_estimate: s.size_bytes.is_none(),
            tag: Some(tag.into()),
            duration_seconds: None,
            source,
        });
    }

    let title = page_title
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| {
            url.host_str()
                .map(|h| format!("Stream from {}", h))
                .unwrap_or_else(|| "Sniffed Stream".into())
        });
    let primary_ext = formats
        .first()
        .map(|f| f.container.as_str())
        .unwrap_or("mp4");
    let filename = sanitize_filename(&format!("{}.{}", title, primary_ext));

    Ok(ResourceInfo {
        title,
        filename,
        mime_type: Some("video/mp4".into()),
        final_url: url.to_string(),
        duration_seconds: None,
        formats,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_hls_dash_and_filters_segments() {
        let hls = classify_network_media("https://cdn.example.com/v1/master.m3u8?token=abc", "application/vnd.apple.mpegurl", None);
        assert!(hls.is_some());
        assert_eq!(hls.unwrap().kind, "hls");

        let dash = classify_network_media("https://cdn.example.com/manifest.mpd", "application/dash+xml", None);
        assert!(dash.is_some());
        assert_eq!(dash.unwrap().kind, "dash");

        // Micro-segments & tiny audio cues must be ignored
        assert!(classify_network_media("https://cdn.example.com/seg-001.ts", "video/mp2t", Some(500_000)).is_none());
        assert!(classify_network_media("https://cdn.example.com/chunk.m4s", "video/mp4", Some(400_000)).is_none());
        assert!(classify_network_media("https://www.youtube.com/s/search/audio/no_input.mp3", "audio/mpeg", Some(500_000)).is_none());
        assert!(classify_network_media("https://cdn.example.com/clip.mp4", "video/mp4", Some(50_000)).is_none());

        // Real direct MP4 >= 250 KB must be captured
        let mp4 = classify_network_media("https://cdn.example.com/movie.mp4", "video/mp4", Some(5_000_000));
        assert!(mp4.is_some());
        assert_eq!(mp4.unwrap().kind, "video");
    }

    #[test]
    fn encodes_websocket_client_frame_masked() {
        let frame = encode_client_frame(0x1, b"hi");
        assert_eq!(frame[0], 0x81); // FIN + text
        assert_eq!(frame[1], 0x82); // MASK + len 2
        assert_eq!(frame.len(), 2 + 4 + 2);
    }
}
