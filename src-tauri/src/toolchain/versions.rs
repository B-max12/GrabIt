use reqwest::Client;
use serde_json::Value;
use std::path::Path;
use std::time::Duration;
use tokio::process::Command;

pub async fn get_local_ytdlp_version(path: &Path) -> Option<String> {
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let output = tokio::time::timeout(
        Duration::from_secs(4),
        cmd.arg("--version").output(),
    )
    .await
    .ok()?
    .ok()?;

    if output.status.success() {
        let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !text.is_empty() {
            return Some(text);
        }
    }
    None
}

pub async fn get_local_ffmpeg_version(path: &Path) -> Option<String> {
    let mut cmd = Command::new(path);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let output = tokio::time::timeout(
        Duration::from_secs(4),
        cmd.arg("-version").output(),
    )
    .await
    .ok()?
    .ok()?;

    if output.status.success() {
        let text = String::from_utf8_lossy(&output.stdout);
        // Look for line like: "ffmpeg version 7.1-..." or "ffmpeg version n6.1..."
        if let Some(first_line) = text.lines().next() {
            if let Some(idx) = first_line.find("version ") {
                let ver_part = &first_line[idx + 8..];
                let ver = ver_part.split_whitespace().next().unwrap_or("").trim();
                if !ver.is_empty() {
                    return Some(ver.to_string());
                }
            }
            return Some(first_line.trim().to_string());
        }
    }
    None
}

pub async fn fetch_latest_github_release(client: &Client, repo: &str) -> Option<String> {
    let url = format!("https://api.github.com/repos/{}/releases/latest", repo);
    let res = tokio::time::timeout(
        Duration::from_secs(5),
        client
            .get(&url)
            .header("User-Agent", "Grabit/2.5 (Desktop; Downloader)")
            .send(),
    )
    .await
    .ok()?
    .ok()?;

    if res.status().is_success() {
        if let Ok(text) = res.text().await {
            if let Ok(json) = serde_json::from_str::<Value>(&text) {
                if let Some(tag) = json.get("tag_name").and_then(|v| v.as_str()) {
                    let clean = tag.strip_prefix('v').unwrap_or(tag);
                    return Some(clean.to_string());
                }
            }
        }
    }
    None
}

pub fn is_version_newer(latest: &str, current: &str) -> bool {
    let l = latest.trim().trim_start_matches('v');
    let c = current.trim().trim_start_matches('v');
    if l.is_empty() || c.is_empty() {
        return false;
    }
    l != c
}
