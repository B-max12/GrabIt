use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};

pub const APP_IDENTIFIER: &str = "app.grabit.desktop";
pub const HOST_NAME: &str = "app.grabit.desktop";
pub const FIREFOX_EXTENSION_ID: &str = "grabit@aurlabs.online";
pub const DEFAULT_CHROME_EXTENSION_ID: &str = "cieobippedlebenbcpcleolcjocpgfkm";

pub const BROWSERS: [&str; 5] = ["chrome", "chromium", "brave", "edge", "firefox"];

pub const PRESENCE_MAX_AGE_MS: u64 = 90_000;
pub const GUI_MAX_AGE_MS: u64 = 10_000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Presence {
    pub pid: u32,
    pub ts: u64,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn valid_chrome_extension_id(id: &str) -> bool {
    id.len() == 32 && id.chars().all(|c| ('a'..='p').contains(&c))
}

pub fn presence_dir(base_data_dir: &Path) -> PathBuf {
    base_data_dir.join("browser")
}

pub fn write_presence(base_data_dir: &Path, name: &str) -> std::io::Result<()> {
    let dir = presence_dir(base_data_dir);
    std::fs::create_dir_all(&dir)?;
    let p = Presence {
        pid: std::process::id(),
        ts: now_ms(),
    };
    let json = serde_json::to_string(&p)?;
    let file = dir.join(format!("presence-{}.json", name));
    std::fs::write(file, json)
}

pub fn read_presence(base_data_dir: &Path, name: &str) -> Option<Presence> {
    let file = presence_dir(base_data_dir).join(format!("presence-{}.json", name));
    let content = std::fs::read_to_string(file).ok()?;
    serde_json::from_str(&content).ok()
}

pub fn is_gui_running(base_data_dir: &Path) -> bool {
    if let Some(presence) = read_presence(base_data_dir, "gui") {
        now_ms().saturating_sub(presence.ts) <= GUI_MAX_AGE_MS
    } else {
        false
    }
}

pub fn is_browser_connected(base_data_dir: &Path, browser: &str) -> bool {
    if let Some(presence) = read_presence(base_data_dir, browser) {
        now_ms().saturating_sub(presence.ts) <= PRESENCE_MAX_AGE_MS
    } else {
        false
    }
}
