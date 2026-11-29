use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

static WATCHER_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn is_downloadable_url(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return false;
    }

    // Magnet links
    if trimmed.starts_with("magnet:?") {
        return true;
    }

    // HTTP / HTTPS URLs
    if let Ok(url) = reqwest::Url::parse(trimmed) {
        let scheme = url.scheme();
        if scheme != "http" && scheme != "https" {
            return false;
        }

        let host = url.host_str().unwrap_or("");
        if host == "localhost" || host == "127.0.0.1" || host == "0.0.0.0" {
            return false;
        }

        return true;
    }

    false
}

pub fn spawn(app: AppHandle) {
    if WATCHER_RUNNING.swap(true, Ordering::SeqCst) {
        return; // Already running
    }

    tauri::async_runtime::spawn(async move {
        let last_url = Arc::new(RwLock::new(String::new()));

        loop {
            tokio::time::sleep(Duration::from_millis(2000)).await;

            // In background, read clipboard text via arboard in a blocking task
            let read_task = tauri::async_runtime::spawn_blocking(|| {
                let mut cb = match arboard::Clipboard::new() {
                    Ok(c) => c,
                    Err(_) => return None,
                };
                cb.get_text().ok()
            });

            if let Ok(Some(text)) = read_task.await {
                let trimmed = text.trim();
                if is_downloadable_url(trimmed) {
                    let mut last = last_url.write().await;
                    if *last != trimmed {
                        *last = trimmed.to_string();

                        let _ = app.emit(
                            "clipboard:url-detected",
                            serde_json::json!({
                                "url": trimmed,
                            }),
                        );
                    }
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_downloadable_url() {
        assert!(is_downloadable_url("https://example.com/file.zip"));
        assert!(is_downloadable_url("http://example.com/test.iso"));
        assert!(is_downloadable_url("magnet:?xt=urn:btih:abcdef1234567890"));

        assert!(!is_downloadable_url("not a url"));
        assert!(!is_downloadable_url("http://localhost:8080/test"));
        assert!(!is_downloadable_url("ftp://example.com/file"));
    }
}
