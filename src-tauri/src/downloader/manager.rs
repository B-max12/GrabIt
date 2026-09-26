use super::engine::execute_download;
use super::task::ActiveTask;
use crate::database::Repository;
use crate::errors::{AurelisError, Result};
use crate::filesystem::part_file_path;
use crate::network::build_client;
use crate::settings::SettingsManager;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;
use tauri::AppHandle;
use tokio::sync::{RwLock, Semaphore};

#[derive(Clone)]
pub struct DownloadManager {
    app: Option<AppHandle>,
    repo: Repository,
    settings_mgr: SettingsManager,
    tasks: Arc<RwLock<HashMap<String, ActiveTask>>>,
    semaphore: Arc<Semaphore>,
}

impl DownloadManager {
    pub fn new(
        app: Option<AppHandle>,
        repo: Repository,
        settings_mgr: SettingsManager,
        max_concurrent: usize,
    ) -> Self {
        Self {
            app,
            repo,
            settings_mgr,
            tasks: Arc::new(RwLock::new(HashMap::new())),
            semaphore: Arc::new(Semaphore::new(max_concurrent.max(1))),
        }
    }

    pub async fn start_download(&self, id: &str) -> Result<()> {
        let record = self.repo.get_download(id).await?;
        let settings = self.settings_mgr.get().await;

        let task = ActiveTask::new(id.to_string());
        {
            let mut tasks_lock = self.tasks.write().await;
            tasks_lock.insert(id.to_string(), task.clone());
        }

        self.repo.update_download_status(id, "downloading").await?;

        let mgr = self.clone();
        let download_id = id.to_string();

        tokio::spawn(async move {
            let permit = match mgr.semaphore.acquire().await {
                Ok(p) => p,
                Err(_) => return,
            };

            let client = match build_client(&settings) {
                Ok(c) => c,
                Err(err) => {
                    let _ = mgr
                        .repo
                        .update_download_error(&download_id, err.code(), &err.to_string())
                        .await;
                    return;
                }
            };

            let res = execute_download(
                mgr.app.clone(),
                client,
                mgr.repo.clone(),
                record,
                settings,
                task.cancel_token.clone(),
            )
            .await;

            if let Err(err) = res {
                if !matches!(err, AurelisError::Cancelled) {
                    tracing::error!("Download error {}: {:?}", download_id, err);
                    let _ = mgr
                        .repo
                        .update_download_error(&download_id, err.code(), &err.to_string())
                        .await;
                }
            }

            {
                let mut tasks_lock = mgr.tasks.write().await;
                tasks_lock.remove(&download_id);
            }

            drop(permit);
        });

        Ok(())
    }

    pub async fn pause_download(&self, id: &str) -> Result<()> {
        let task_opt = {
            let tasks_lock = self.tasks.read().await;
            tasks_lock.get(id).cloned()
        };

        if let Some(task) = task_opt {
            task.cancel();
        }

        self.repo.update_download_status(id, "paused").await?;
        Ok(())
    }

    pub async fn resume_download(&self, id: &str) -> Result<()> {
        self.start_download(id).await
    }

    pub async fn cancel_download(&self, id: &str) -> Result<()> {
        self.pause_download(id).await?;
        self.repo.update_download_status(id, "cancelled").await?;
        Ok(())
    }

    pub async fn remove_download(&self, id: &str, delete_file: bool) -> Result<()> {
        let record = self.repo.get_download(id).await?;
        let _ = self.cancel_download(id).await;

        if delete_file {
            let dest = Path::new(&record.destination);
            let part = part_file_path(dest);
            let _ = tokio::fs::remove_file(dest).await;
            let _ = tokio::fs::remove_file(part).await;
        }

        self.repo.delete_download(id).await?;
        Ok(())
    }
}
