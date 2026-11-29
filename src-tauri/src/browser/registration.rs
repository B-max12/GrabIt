use std::path::{Path, PathBuf};
use serde_json::json;

use super::authentication::{valid_chrome_extension_id, BROWSERS, FIREFOX_EXTENSION_ID, HOST_NAME};
use crate::errors::{GrabitError, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BrowserTarget {
    Chrome,
    Chromium,
    Brave,
    Edge,
    Firefox,
}

#[derive(Debug, Clone)]
pub struct DetectedBrowser {
    pub display_name: String,
    pub launch_program: String,
    pub launch_args_prefix: Vec<String>,
}

impl BrowserTarget {
    pub fn parse(value: &str) -> Option<Self> {
        match value.to_lowercase().as_str() {
            "chrome" => Some(Self::Chrome),
            "chromium" => Some(Self::Chromium),
            "brave" => Some(Self::Brave),
            "edge" => Some(Self::Edge),
            "firefox" => Some(Self::Firefox),
            _ => None,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Chrome => "chrome",
            Self::Chromium => "chromium",
            Self::Brave => "brave",
            Self::Edge => "edge",
            Self::Firefox => "firefox",
        }
    }

    pub fn default_display_name(&self) -> &'static str {
        match self {
            Self::Chrome => "Google Chrome",
            Self::Chromium => "Chromium",
            Self::Brave => "Brave",
            Self::Edge => "Microsoft Edge",
            Self::Firefox => "Firefox",
        }
    }
}

#[cfg(target_os = "linux")]
fn is_executable_file(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(meta) = std::fs::metadata(path) {
        return meta.is_file() && (meta.permissions().mode() & 0o111 != 0);
    }
    false
}

#[cfg(target_os = "linux")]
fn which_bin(names: &[&str]) -> Option<String> {
    let mut search_dirs: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();
    for fallback in ["/usr/bin", "/usr/local/bin", "/snap/bin"] {
        let p = PathBuf::from(fallback);
        if !search_dirs.contains(&p) {
            search_dirs.push(p);
        }
    }

    for name in names {
        for dir in &search_dirs {
            let candidate = dir.join(name);
            if is_executable_file(&candidate) {
                return Some(candidate.to_string_lossy().to_string());
            }
        }
    }
    None
}

#[cfg(target_os = "linux")]
fn has_flatpak_app(app_id: &str) -> bool {
    let system_desktop = PathBuf::from(format!(
        "/var/lib/flatpak/exports/share/applications/{}.desktop",
        app_id
    ));
    if system_desktop.exists() {
        return true;
    }
    let system_app = PathBuf::from(format!("/var/lib/flatpak/app/{}", app_id));
    if system_app.exists() {
        return true;
    }
    if let Ok(home) = std::env::var("HOME") {
        let user_desktop = PathBuf::from(&home).join(format!(
            ".local/share/flatpak/exports/share/applications/{}.desktop",
            app_id
        ));
        if user_desktop.exists() {
            return true;
        }
    }
    false
}

pub fn detect_installed_browser(target: BrowserTarget) -> Option<DetectedBrowser> {
    #[cfg(target_os = "linux")]
    {
        return match target {
            BrowserTarget::Chrome => {
                if let Some(bin) = which_bin(&["google-chrome-stable", "google-chrome"]) {
                    Some(DetectedBrowser {
                        display_name: "Google Chrome".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if has_flatpak_app("com.google.Chrome") {
                    Some(DetectedBrowser {
                        display_name: "Google Chrome".into(),
                        launch_program: "flatpak".into(),
                        launch_args_prefix: vec!["run".into(), "com.google.Chrome".into()],
                    })
                } else {
                    None
                }
            }
            BrowserTarget::Brave => {
                if let Some(bin) = which_bin(&["brave-browser-stable", "brave-browser", "brave"]) {
                    Some(DetectedBrowser {
                        display_name: "Brave".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if let Some(bin) = which_bin(&["brave-browser-nightly", "brave-nightly"]) {
                    Some(DetectedBrowser {
                        display_name: "Brave Nightly".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if let Some(bin) = which_bin(&["brave-browser-beta", "brave-beta"]) {
                    Some(DetectedBrowser {
                        display_name: "Brave Beta".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if has_flatpak_app("com.brave.Browser") {
                    Some(DetectedBrowser {
                        display_name: "Brave".into(),
                        launch_program: "flatpak".into(),
                        launch_args_prefix: vec!["run".into(), "com.brave.Browser".into()],
                    })
                } else {
                    None
                }
            }
            BrowserTarget::Chromium => {
                if let Some(bin) = which_bin(&["chromium", "chromium-browser"]) {
                    Some(DetectedBrowser {
                        display_name: "Chromium".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if has_flatpak_app("org.chromium.Chromium") {
                    Some(DetectedBrowser {
                        display_name: "Chromium".into(),
                        launch_program: "flatpak".into(),
                        launch_args_prefix: vec!["run".into(), "org.chromium.Chromium".into()],
                    })
                } else {
                    None
                }
            }
            BrowserTarget::Edge => {
                if let Some(bin) =
                    which_bin(&["microsoft-edge-stable", "microsoft-edge", "microsoft-edge-beta", "microsoft-edge-dev"])
                {
                    Some(DetectedBrowser {
                        display_name: "Microsoft Edge".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if has_flatpak_app("com.microsoft.Edge") {
                    Some(DetectedBrowser {
                        display_name: "Microsoft Edge".into(),
                        launch_program: "flatpak".into(),
                        launch_args_prefix: vec!["run".into(), "com.microsoft.Edge".into()],
                    })
                } else {
                    None
                }
            }
            BrowserTarget::Firefox => {
                if let Some(bin) = which_bin(&["firefox", "firefox-esr"]) {
                    Some(DetectedBrowser {
                        display_name: "Firefox".into(),
                        launch_program: bin,
                        launch_args_prefix: vec![],
                    })
                } else if has_flatpak_app("org.mozilla.firefox") {
                    Some(DetectedBrowser {
                        display_name: "Firefox".into(),
                        launch_program: "flatpak".into(),
                        launch_args_prefix: vec!["run".into(), "org.mozilla.firefox".into()],
                    })
                } else {
                    None
                }
            }
        };
    }

    #[cfg(target_os = "windows")]
    {
        let mut roots = Vec::new();
        for key in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Ok(val) = std::env::var(key) {
                roots.push(PathBuf::from(val));
            }
        }
        let candidates: Vec<(&str, &str)> = match target {
            BrowserTarget::Chrome => vec![("Google\\Chrome\\Application\\chrome.exe", "Google Chrome")],
            BrowserTarget::Brave => vec![
                ("BraveSoftware\\Brave-Browser\\Application\\brave.exe", "Brave"),
                ("BraveSoftware\\Brave-Browser-Nightly\\Application\\brave.exe", "Brave Nightly"),
            ],
            BrowserTarget::Chromium => vec![("Chromium\\Application\\chrome.exe", "Chromium")],
            BrowserTarget::Edge => vec![("Microsoft\\Edge\\Application\\msedge.exe", "Microsoft Edge")],
            BrowserTarget::Firefox => vec![("Mozilla Firefox\\firefox.exe", "Firefox")],
        };
        for root in &roots {
            for (rel, label) in &candidates {
                let p = root.join(rel);
                if p.is_file() {
                    return Some(DetectedBrowser {
                        display_name: (*label).to_string(),
                        launch_program: p.to_string_lossy().to_string(),
                        launch_args_prefix: vec![],
                    });
                }
            }
        }
        return None;
    }

    #[cfg(target_os = "macos")]
    {
        let candidates: Vec<(&str, &str)> = match target {
            BrowserTarget::Chrome => vec![("/Applications/Google Chrome.app", "Google Chrome")],
            BrowserTarget::Brave => vec![
                ("/Applications/Brave Browser.app", "Brave"),
                ("/Applications/Brave Browser Nightly.app", "Brave Nightly"),
            ],
            BrowserTarget::Chromium => vec![("/Applications/Chromium.app", "Chromium")],
            BrowserTarget::Edge => vec![("/Applications/Microsoft Edge.app", "Microsoft Edge")],
            BrowserTarget::Firefox => vec![("/Applications/Firefox.app", "Firefox")],
        };
        for (app_path, label) in candidates {
            if Path::new(app_path).exists() {
                return Some(DetectedBrowser {
                    display_name: label.to_string(),
                    launch_program: "open".to_string(),
                    launch_args_prefix: vec!["-a".to_string(), app_path.to_string()],
                });
            }
        }
        return None;
    }
}

#[cfg(target_os = "linux")]
fn candidate_native_host_dirs(target: BrowserTarget) -> Vec<PathBuf> {
    let Ok(home_str) = std::env::var("HOME") else {
        return vec![];
    };
    let home = PathBuf::from(home_str);
    match target {
        BrowserTarget::Chrome => vec![
            home.join(".config/google-chrome/NativeMessagingHosts"),
            home.join(".var/app/com.google.Chrome/config/google-chrome/NativeMessagingHosts"),
        ],
        BrowserTarget::Chromium => vec![
            home.join(".config/chromium/NativeMessagingHosts"),
            home.join(".var/app/org.chromium.Chromium/config/chromium/NativeMessagingHosts"),
        ],
        BrowserTarget::Brave => vec![
            home.join(".config/BraveSoftware/Brave-Browser/NativeMessagingHosts"),
            home.join(".config/BraveSoftware/Brave-Browser-Nightly/NativeMessagingHosts"),
            home.join(".config/BraveSoftware/Brave-Browser-Beta/NativeMessagingHosts"),
            home.join(".var/app/com.brave.Browser/config/BraveSoftware/Brave-Browser/NativeMessagingHosts"),
        ],
        BrowserTarget::Edge => vec![
            home.join(".config/microsoft-edge/NativeMessagingHosts"),
            home.join(".var/app/com.microsoft.Edge/config/microsoft-edge/NativeMessagingHosts"),
        ],
        BrowserTarget::Firefox => vec![
            home.join(".mozilla/native-messaging-hosts"),
            home.join(".var/app/org.mozilla.firefox/.mozilla/native-messaging-hosts"),
        ],
    }
}

pub fn get_manifest_path(target: BrowserTarget) -> Result<PathBuf> {
    #[cfg(target_os = "linux")]
    {
        let _home = std::env::var("HOME")
            .map(PathBuf::from)
            .map_err(|_| GrabitError::NotFound("HOME environment variable not found".into()))?;

        let dirs = candidate_native_host_dirs(target);
        for d in &dirs {
            if let Some(parent) = d.parent() {
                if parent.exists() {
                    return Ok(d.join(format!("{}.json", HOST_NAME)));
                }
            }
        }
        Ok(dirs
            .into_iter()
            .next()
            .unwrap()
            .join(format!("{}.json", HOST_NAME)))
    }

    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME")
            .map(PathBuf::from)
            .map_err(|_| GrabitError::NotFound("HOME environment variable not found".into()))?;

        let dir = match target {
            BrowserTarget::Chrome => home.join("Library/Application Support/Google/Chrome/NativeMessagingHosts"),
            BrowserTarget::Chromium => home.join("Library/Application Support/Chromium/NativeMessagingHosts"),
            BrowserTarget::Brave => home.join("Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts"),
            BrowserTarget::Edge => home.join("Library/Application Support/Microsoft Edge/NativeMessagingHosts"),
            BrowserTarget::Firefox => home.join("Library/Application Support/Mozilla/NativeMessagingHosts"),
        };
        Ok(dir.join(format!("{}.json", HOST_NAME)))
    }

    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var("LOCALAPPDATA")
            .map(PathBuf::from)
            .map_err(|_| GrabitError::NotFound("LOCALAPPDATA environment variable not found".into()))?;
        Ok(appdata.join("Grabit").join(format!("{}.json", HOST_NAME)))
    }
}

pub fn register_manifest(
    target: BrowserTarget,
    host_exe_path: &Path,
    extension_id: Option<&str>,
) -> Result<PathBuf> {
    let manifest_path = get_manifest_path(target)?;

    let manifest_content = match target {
        BrowserTarget::Chrome | BrowserTarget::Chromium | BrowserTarget::Brave | BrowserTarget::Edge => {
            let id = extension_id.unwrap_or(super::authentication::DEFAULT_CHROME_EXTENSION_ID);
            if !valid_chrome_extension_id(id) {
                return Err(GrabitError::SettingsInvalid(
                    "Invalid extension ID format (must be 32 chars a-p)".into(),
                ));
            }
            let mut origins = vec![
                format!("chrome-extension://{}/", id),
                "chrome-extension://cieobippedlebenbcpcleolcjocpgfkm/".to_string(),
                "chrome-extension://obbinabndfgnmfpngjednjcdoppnbkga/".to_string(),
            ];
            origins.sort();
            origins.dedup();
            json!({
                "name": HOST_NAME,
                "description": "Grabit Download Manager Native Messaging Host",
                "path": host_exe_path.to_string_lossy(),
                "type": "stdio",
                "allowed_origins": origins
            })
        }
        BrowserTarget::Firefox => {
            json!({
                "name": HOST_NAME,
                "description": "Grabit Download Manager Native Messaging Host",
                "path": host_exe_path.to_string_lossy(),
                "type": "stdio",
                "allowed_extensions": [
                    FIREFOX_EXTENSION_ID
                ]
            })
        }
    };

    let formatted = serde_json::to_string_pretty(&manifest_content)?;

    #[cfg(target_os = "linux")]
    {
        let dirs = candidate_native_host_dirs(target);
        let mut wrote_any = false;
        for d in dirs {
            let profile_root_exists = d.parent().map(|p| p.exists()).unwrap_or(false);
            if profile_root_exists {
                let _ = std::fs::create_dir_all(&d);
                let _ = std::fs::write(d.join(format!("{}.json", HOST_NAME)), &formatted);
                wrote_any = true;
            }
        }

        // Setup Flatpak Chrome binary copy and user filesystem permissions if Flatpak Chrome is installed
        if target == BrowserTarget::Chrome && has_flatpak_app("com.google.Chrome") {
            if let Ok(home_str) = std::env::var("HOME") {
                let home = PathBuf::from(&home_str);
                let flatpak_chrome = home.join(".var/app/com.google.Chrome");
                let fp_host_dir = flatpak_chrome.join("config/google-chrome/NativeMessagingHosts");
                let _ = std::fs::create_dir_all(&fp_host_dir);
                let _ = std::fs::write(fp_host_dir.join(format!("{}.json", HOST_NAME)), &formatted);

                let fp_bin = flatpak_chrome.join(".local/bin");
                let _ = std::fs::create_dir_all(&fp_bin);
                if host_exe_path.exists() {
                    let _ = std::fs::copy(host_exe_path, fp_bin.join(HOST_NAME));
                    let _ = std::fs::copy(host_exe_path, fp_bin.join("grabit-host"));
                }

                let _ = std::process::Command::new("flatpak")
                    .args([
                        "override",
                        "--user",
                        "--filesystem=~/.local/bin",
                        "--filesystem=~/.local/share/app.grabit.desktop",
                        "--filesystem=xdg-download",
                        "com.google.Chrome",
                    ])
                    .output();
                wrote_any = true;
            }
        }

        if !wrote_any && detect_installed_browser(target).is_some() {
            if let Some(parent) = manifest_path.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            let _ = std::fs::write(&manifest_path, &formatted);
        }
        return Ok(manifest_path);
    }

    #[cfg(not(target_os = "linux"))]
    {
        if let Some(parent) = manifest_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&manifest_path, &formatted);
        Ok(manifest_path)
    }
}

pub fn cleanup_stale_manifests() {
    #[cfg(target_os = "linux")]
    {
        for b in BROWSERS {
            let Some(target) = BrowserTarget::parse(b) else {
                continue;
            };
            let installed = detect_installed_browser(target).is_some();
            for d in candidate_native_host_dirs(target) {
                if !installed {
                    let _ = std::fs::remove_file(d.join(format!("{}.json", HOST_NAME)));
                }
            }
        }
    }
}

pub fn unregister_manifest(target: BrowserTarget) -> Result<()> {
    #[cfg(target_os = "linux")]
    {
        for d in candidate_native_host_dirs(target) {
            let p = d.join(format!("{}.json", HOST_NAME));
            if p.exists() {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    let manifest_path = get_manifest_path(target)?;
    if manifest_path.exists() {
        let _ = std::fs::remove_file(manifest_path);
    }
    Ok(())
}

pub fn is_manifest_installed(target: BrowserTarget) -> bool {
    if detect_installed_browser(target).is_none() {
        return false;
    }
    #[cfg(target_os = "linux")]
    {
        for d in candidate_native_host_dirs(target) {
            if d.join(format!("{}.json", HOST_NAME)).exists() {
                return true;
            }
        }
    }
    get_manifest_path(target).map(|p| p.exists()).unwrap_or(false)
}
