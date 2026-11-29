use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

use crate::settings::SettingsManager;

#[derive(Clone)]
pub struct NotificationManager {
    app: Option<AppHandle>,
    settings_mgr: SettingsManager,
    last_status: Arc<Mutex<HashMap<String, String>>>,
}

impl NotificationManager {
    pub fn new(app: Option<AppHandle>, settings_mgr: SettingsManager) -> Self {
        Self {
            app,
            settings_mgr,
            last_status: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn notify_download_complete(&self, id: &str, filename: &str) {
        {
            let mut map = self.last_status.lock().unwrap();
            if map.get(id).map(|s| s.as_str()) == Some("completed") {
                return;
            }
            map.insert(id.to_string(), "completed".to_string());
        }

        let s = self.settings_mgr.get().await;
        if !s.notifications_enabled || !s.notification_events.download_complete {
            return;
        }

        if let Some(ref handle) = self.app {
            let _ = handle
                .notification()
                .builder()
                .title("Grabit")
                .body(format!("{} finished downloading.", filename))
                .show();
        }
    }

    pub async fn notify_download_failed(&self, id: &str, filename: &str, _reason: &str) {
        {
            let mut map = self.last_status.lock().unwrap();
            if map.get(id).map(|s| s.as_str()) == Some("failed") {
                return;
            }
            map.insert(id.to_string(), "failed".to_string());
        }

        let s = self.settings_mgr.get().await;
        if !s.notifications_enabled || !s.notification_events.download_failed {
            return;
        }

        if let Some(ref handle) = self.app {
            let _ = handle
                .notification()
                .builder()
                .title("Grabit")
                .body(format!("{} could not be downloaded.", filename))
                .show();
        }
    }

    pub async fn notify_queue_complete(&self) {
        let s = self.settings_mgr.get().await;
        if !s.notifications_enabled || !s.notification_events.queue_complete {
            return;
        }

        if let Some(ref handle) = self.app {
            let _ = handle
                .notification()
                .builder()
                .title("Grabit")
                .body("All queued downloads are complete.")
                .show();
        }
    }

    pub async fn notify_attention_required(&self, title: &str, message: &str) {
        let s = self.settings_mgr.get().await;
        if !s.notifications_enabled {
            return;
        }

        if let Some(ref handle) = self.app {
            let _ = handle
                .notification()
                .builder()
                .title(title)
                .body(message)
                .show();
        }
    }
}
