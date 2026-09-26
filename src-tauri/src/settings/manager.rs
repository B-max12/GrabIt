use super::model::AppSettings;
use crate::database::Repository;
use crate::errors::Result;
use std::sync::Arc;
use tokio::sync::RwLock;

const SETTINGS_KEY: &str = "app_settings";

#[derive(Clone)]
pub struct SettingsManager {
    repo: Repository,
    cached: Arc<RwLock<AppSettings>>,
}

impl SettingsManager {
    pub async fn load(repo: Repository) -> Result<Self> {
        let settings = match repo.get_setting(SETTINGS_KEY).await? {
            Some(raw) => match serde_json::from_str::<AppSettings>(&raw) {
                Ok(s) => s,
                Err(err) => {
                    tracing::warn!("Failed to parse persisted settings: {}. Using defaults.", err);
                    AppSettings::default()
                }
            },
            None => {
                let default = AppSettings::default();
                let serialized = serde_json::to_string(&default)?;
                repo.set_setting(SETTINGS_KEY, &serialized).await?;
                default
            }
        };

        Ok(Self {
            repo,
            cached: Arc::new(RwLock::new(settings)),
        })
    }

    pub async fn get(&self) -> AppSettings {
        self.cached.read().await.clone()
    }

    pub async fn save(&self, new_settings: AppSettings) -> Result<AppSettings> {
        // Enforce privacy constraint: telemetry is always disabled
        let mut sanitized = new_settings;
        sanitized.telemetry_disabled = true;

        let serialized = serde_json::to_string(&sanitized)?;
        self.repo.set_setting(SETTINGS_KEY, &serialized).await?;

        let mut lock = self.cached.write().await;
        *lock = sanitized.clone();
        Ok(sanitized)
    }

    pub async fn reset(&self) -> Result<AppSettings> {
        self.save(AppSettings::default()).await
    }
}
