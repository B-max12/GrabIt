use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::settings::AppSettings;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};

pub async fn run_post_download_hooks(
    app: &Option<AppHandle>,
    repo: &Repository,
    record: &DownloadRecord,
    settings: &AppSettings,
) {
    let mut file_path = PathBuf::from(&record.destination);

    // 1. Smart Routing
    if !settings.smart_routing_rules.is_empty() && file_path.is_file() {
        match super::routing::apply_routing_rules(
            &file_path,
            &record.filename,
            &record.category,
            &settings.smart_routing_rules,
        ) {
            Ok(Some(new_path)) => {
                tracing::info!(
                    "Smart routed download {} from {:?} to {:?}",
                    record.id,
                    file_path,
                    new_path
                );
                let new_dest = new_path.to_string_lossy().to_string();
                let _ = repo.update_download_destination(&record.id, &new_dest).await;
                file_path = new_path;
            }
            Ok(None) => {}
            Err(e) => {
                tracing::warn!("Failed to apply smart routing for {}: {}", record.id, e);
            }
        }
    }

    // 2. Auto-Extract Archives
    if settings.auto_extract_archives
        && file_path.is_file()
        && super::extractor::is_archive_file(&file_path)
    {
        tracing::info!("Auto-extracting archive download: {:?}", file_path);
        match super::extractor::extract_archive(&file_path, settings.auto_extract_delete_archive) {
            Ok(extracted_dir) => {
                tracing::info!("Extracted archive to: {:?}", extracted_dir);
                if let Some(ref handle) = app {
                    let _ = handle.emit(
                        "archive-extracted",
                        serde_json::json!({
                            "id": record.id,
                            "extractedDir": extracted_dir.to_string_lossy(),
                        }),
                    );
                }
            }
            Err(e) => {
                tracing::warn!("Archive auto-extraction failed for {}: {}", record.id, e);
            }
        }
    }

    // 3. Custom Post-Download Script
    let script = settings.post_download_script.trim();
    if !script.is_empty() {
        let file_path_str = file_path.to_string_lossy().to_string();
        let file_size_str = record.file_size.map(|s| s.to_string()).unwrap_or_default();

        let mut cmd = if cfg!(windows) {
            let mut c = tokio::process::Command::new("cmd");
            c.arg("/C").arg(script);
            c
        } else {
            let mut c = tokio::process::Command::new("sh");
            c.arg("-c").arg(script);
            c
        };

        cmd.env("GRABIT_FILE_PATH", &file_path_str)
            .env("GRABIT_FILE_NAME", &record.filename)
            .env("GRABIT_FILE_SIZE", &file_size_str)
            .env("GRABIT_CATEGORY", &record.category)
            .env("GRABIT_URL", &record.url)
            .env("GRABIT_DOWNLOAD_ID", &record.id);

        tokio::spawn(async move {
            match cmd.output().await {
                Ok(output) => {
                    if output.status.success() {
                        tracing::info!(
                            "Post-download script executed successfully for {}",
                            file_path_str
                        );
                    } else {
                        let err = String::from_utf8_lossy(&output.stderr);
                        tracing::warn!("Post-download script failed: {}", err);
                    }
                }
                Err(e) => {
                    tracing::warn!("Failed to spawn post-download script: {}", e);
                }
            }
        });
    }
}
