use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use regex::Regex;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::errors::{GrabitError, Result};
use crate::resolver::{FormatGroup, FormatSource, ResourceFormat, ResourceInfo};

fn plugin_err(msg: impl Into<String>) -> GrabitError {
    GrabitError::Custom {
        code: "PLUGIN_ERROR".into(),
        message: msg.into(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub url_patterns: Vec<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub builtin: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginMetadata {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub url_patterns: Vec<String>,
    pub enabled: bool,
    pub builtin: bool,
    pub dir_path: String,
    pub script_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedFormat {
    pub id: String,
    pub label: String,
    pub url: String,
    #[serde(default = "default_mp4")]
    pub container: String,
    #[serde(default = "default_videos")]
    pub group: String,
    pub size_bytes: Option<u64>,
}

fn default_mp4() -> String {
    "mp4".into()
}

fn default_videos() -> String {
    "videos".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractedResource {
    pub title: String,
    pub filename: String,
    pub url: Option<String>,
    pub mime_type: Option<String>,
    #[serde(default)]
    pub formats: Vec<ExtractedFormat>,
    #[serde(default)]
    pub headers: Option<HashMap<String, String>>,
}

#[derive(Clone)]
pub struct PluginManager {
    plugins_dir: PathBuf,
    client: Client,
    plugins: Arc<RwLock<Vec<PluginMetadata>>>,
}

impl PluginManager {
    pub fn new(plugins_dir: PathBuf, client: Client) -> Self {
        Self {
            plugins_dir,
            client,
            plugins: Arc::new(RwLock::new(Vec::new())),
        }
    }

    pub fn plugins_dir(&self) -> &Path {
        &self.plugins_dir
    }

    /// Initializes plugin storage and installs default sample plugin if empty.
    pub async fn initialize(&self) -> Result<()> {
        if let Err(e) = fs::create_dir_all(&self.plugins_dir) {
            tracing::warn!("Could not create plugins dir: {}", e);
        }

        self.ensure_builtin_sample().await?;
        self.reload().await?;
        Ok(())
    }

    async fn ensure_builtin_sample(&self) -> Result<()> {
        let sample_dir = self.plugins_dir.join("sample-video-extractor");
        if !sample_dir.exists() {
            let _ = fs::create_dir_all(&sample_dir);
            let manifest = PluginManifest {
                id: "sample-video-extractor".into(),
                name: "Sample Custom Extractor".into(),
                version: "1.0.0".into(),
                author: Some("Grabit Core Team".into()),
                description: Some("Demonstrates custom extractor scripts for direct video links".into()),
                url_patterns: vec![
                    "^https?://(?:www\\.)?sample-media\\.org/watch/.*".into(),
                    "^https?://(?:www\\.)?stream-test\\.grabit\\.app/.*".into(),
                ],
                enabled: true,
                builtin: true,
            };

            let script = r#"/**
 * Grabit Custom JS Extractor
 * ctx contains:
 * - ctx.url: Target URL
 * - ctx.fetch(url): Fetch HTML/JSON string synchronously
 * - ctx.log(msg): Log debug message
 */
function extract(ctx) {
  ctx.log("Extracting media for URL: " + ctx.url);

  return {
    title: "Sample Stream Video",
    filename: "sample-video.mp4",
    url: ctx.url,
    mimeType: "video/mp4",
    formats: [
      {
        id: "1080p",
        label: "1080p Full HD",
        url: ctx.url,
        container: "mp4",
        group: "videos",
        sizeBytes: 157286400
      },
      {
        id: "720p",
        label: "720p HD",
        url: ctx.url,
        container: "mp4",
        group: "videos",
        sizeBytes: 83886080
      }
    ]
  };
}
"#;
            let _ = fs::write(
                sample_dir.join("plugin.json"),
                serde_json::to_string_pretty(&manifest).unwrap_or_default(),
            );
            let _ = fs::write(sample_dir.join("extractor.js"), script);
        }
        Ok(())
    }

    /// Scans the plugins directory and reloads all valid plugins.
    pub async fn reload(&self) -> Result<Vec<PluginMetadata>> {
        let mut loaded = Vec::new();

        if let Ok(entries) = fs::read_dir(&self.plugins_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    let manifest_file = path.join("plugin.json");
                    let script_file = path.join("extractor.js");

                    if manifest_file.exists() && script_file.exists() {
                        if let Ok(manifest_content) = fs::read_to_string(&manifest_file) {
                            if let Ok(manifest) = serde_json::from_str::<PluginManifest>(&manifest_content) {
                                loaded.push(PluginMetadata {
                                    id: manifest.id,
                                    name: manifest.name,
                                    version: manifest.version,
                                    author: manifest.author.unwrap_or_else(|| "Unknown".into()),
                                    description: manifest.description.unwrap_or_default(),
                                    url_patterns: manifest.url_patterns,
                                    enabled: manifest.enabled,
                                    builtin: manifest.builtin,
                                    dir_path: path.to_string_lossy().to_string(),
                                    script_path: script_file.to_string_lossy().to_string(),
                                });
                            }
                        }
                    }
                }
            }
        }

        loaded.sort_by(|a, b| a.name.cmp(&b.name));

        let mut lock = self.plugins.write().await;
        *lock = loaded.clone();
        Ok(loaded)
    }

    pub async fn get_all(&self) -> Vec<PluginMetadata> {
        self.plugins.read().await.clone()
    }

    pub async fn toggle(&self, id: &str, enabled: bool) -> Result<()> {
        let mut list = self.plugins.write().await;
        for p in list.iter_mut() {
            if p.id == id {
                p.enabled = enabled;
                let manifest_file = Path::new(&p.dir_path).join("plugin.json");
                if manifest_file.exists() {
                    if let Ok(content) = fs::read_to_string(&manifest_file) {
                        if let Ok(mut manifest) = serde_json::from_str::<PluginManifest>(&content) {
                            manifest.enabled = enabled;
                            let _ = fs::write(
                                &manifest_file,
                                serde_json::to_string_pretty(&manifest).unwrap_or_default(),
                            );
                        }
                    }
                }
                return Ok(());
            }
        }
        Err(GrabitError::NotFound(format!("Plugin '{}' not found", id)))
    }

    pub async fn delete(&self, id: &str) -> Result<()> {
        let mut list = self.plugins.write().await;
        if let Some(pos) = list.iter().position(|p| p.id == id) {
            let p = &list[pos];
            if p.builtin {
                return Err(plugin_err("Cannot delete built-in sample plugin"));
            }
            let _ = fs::remove_dir_all(&p.dir_path);
            list.remove(pos);
            return Ok(());
        }
        Err(GrabitError::NotFound(format!("Plugin '{}' not found", id)))
    }

    pub async fn install(&self, manifest_json: &str, script_code: &str) -> Result<PluginMetadata> {
        let manifest: PluginManifest = serde_json::from_str(manifest_json)
            .map_err(|e| plugin_err(format!("Invalid plugin.json: {}", e)))?;

        let plugin_id = manifest.id.trim().replace(|c: char| !c.is_alphanumeric() && c != '-' && c != '_', "");
        if plugin_id.is_empty() {
            return Err(plugin_err("Invalid plugin id"));
        }

        let target_dir = self.plugins_dir.join(&plugin_id);
        fs::create_dir_all(&target_dir)
            .map_err(|e| plugin_err(format!("Failed to create plugin dir: {}", e)))?;

        let manifest_file = target_dir.join("plugin.json");
        let script_file = target_dir.join("extractor.js");

        fs::write(&manifest_file, manifest_json)
            .map_err(|e| plugin_err(format!("Failed to write plugin.json: {}", e)))?;
        fs::write(&script_file, script_code)
            .map_err(|e| plugin_err(format!("Failed to write extractor.js: {}", e)))?;

        self.reload().await?;

        let meta = self
            .get_all()
            .await
            .into_iter()
            .find(|p| p.id == plugin_id)
            .ok_or_else(|| plugin_err("Plugin failed to register"))?;

        Ok(meta)
    }

    pub async fn install_zip(&self, zip_base64: &str) -> Result<PluginMetadata> {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(zip_base64)
            .map_err(|e| plugin_err(format!("Invalid base64 zip data: {}", e)))?;

        let reader = std::io::Cursor::new(bytes);
        let mut archive = zip::ZipArchive::new(reader)
            .map_err(|e| plugin_err(format!("Invalid zip archive: {}", e)))?;

        let mut manifest_str = String::new();
        let mut script_str = String::new();

        for i in 0..archive.len() {
            let mut file = archive
                .by_index(i)
                .map_err(|e| plugin_err(format!("Zip read error: {}", e)))?;
            let name = file.name().to_string();

            if name.ends_with("plugin.json") {
                use std::io::Read;
                manifest_str.clear();
                file.read_to_string(&mut manifest_str)
                    .map_err(|e| plugin_err(format!("Failed to read plugin.json from zip: {}", e)))?;
            } else if name.ends_with("extractor.js") {
                use std::io::Read;
                script_str.clear();
                file.read_to_string(&mut script_str)
                    .map_err(|e| plugin_err(format!("Failed to read extractor.js from zip: {}", e)))?;
            }
        }

        if manifest_str.is_empty() || script_str.is_empty() {
            return Err(plugin_err("Zip must contain plugin.json and extractor.js"));
        }

        self.install(&manifest_str, &script_str).await
    }

    /// Finds matching enabled plugin for target URL.
    pub async fn find_matching_plugin(&self, url: &str) -> Option<PluginMetadata> {
        let plugins = self.plugins.read().await;
        for p in plugins.iter() {
            if !p.enabled {
                continue;
            }
            for pattern in &p.url_patterns {
                if let Ok(re) = Regex::new(pattern) {
                    if re.is_match(url) {
                        return Some(p.clone());
                    }
                }
            }
        }
        None
    }

    /// Executes the extractor script in sandboxed QuickJS and returns ResourceInfo.
    pub async fn execute_extractor(&self, plugin_id: &str, url: &str) -> Result<ResourceInfo> {
        let (script, plugin_name) = {
            let plugins = self.plugins.read().await;
            let p = plugins
                .iter()
                .find(|p| p.id == plugin_id)
                .ok_or_else(|| GrabitError::NotFound(format!("Plugin '{}' not found", plugin_id)))?;
            let script = fs::read_to_string(&p.script_path)
                .map_err(|e| plugin_err(format!("Failed to read script: {}", e)))?;
            (script, p.name.clone())
        };

        let client = self.client.clone();
        let target_url = url.to_string();

        let extracted = tokio::task::spawn_blocking(move || {
            execute_quickjs_extractor(&script, &target_url, &client)
        })
        .await
        .map_err(|e| plugin_err(format!("Extractor execution panicked: {}", e)))??;

        let mut formats = Vec::new();
        if extracted.formats.is_empty() {
            let direct_url = extracted.url.clone().unwrap_or_else(|| url.to_string());
            formats.push(ResourceFormat {
                id: "default".into(),
                group: FormatGroup::Video,
                label: "Original".into(),
                container: "mp4".into(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some(format!("Plugin: {}", plugin_name)),
                duration_seconds: None,
                source: FormatSource::Direct { url: direct_url },
            });
        } else {
            for f in extracted.formats {
                let group = match f.group.to_lowercase().as_str() {
                    "videos" | "video" => FormatGroup::Video,
                    "audio" => FormatGroup::Audio,
                    "document" | "documents" => FormatGroup::Document,
                    "image" | "images" => FormatGroup::Image,
                    "archive" | "archives" => FormatGroup::Archive,
                    "software" => FormatGroup::Software,
                    _ => FormatGroup::Other,
                };

                formats.push(ResourceFormat {
                    id: f.id,
                    group,
                    label: f.label,
                    container: f.container,
                    size_bytes: f.size_bytes,
                    size_is_estimate: false,
                    tag: Some(format!("Plugin: {}", plugin_name)),
                    duration_seconds: None,
                    source: FormatSource::Direct { url: f.url },
                });
            }
        }

        let primary_url = extracted.url.unwrap_or_else(|| url.to_string());

        Ok(ResourceInfo {
            title: extracted.title,
            filename: extracted.filename,
            mime_type: extracted.mime_type,
            final_url: primary_url,
            duration_seconds: None,
            formats,
        })
    }
}

/// Sandboxed QuickJS runner.
fn execute_quickjs_extractor(
    script: &str,
    target_url: &str,
    client: &Client,
) -> Result<ExtractedResource> {
    let rt = rquickjs::Runtime::new()
        .map_err(|e| plugin_err(format!("QuickJS runtime init failed: {}", e)))?;
    let ctx = rquickjs::Context::full(&rt)
        .map_err(|e| plugin_err(format!("QuickJS context init failed: {}", e)))?;

    let client_clone = client.clone();
    let url_str = target_url.to_string();

    ctx.with(|ctx| -> Result<ExtractedResource> {
        let global = ctx.globals();

        let host_ctx = rquickjs::Object::new(ctx.clone())
            .map_err(|e| plugin_err(format!("Failed to create JS object: {}", e)))?;

        host_ctx
            .set("url", url_str.clone())
            .map_err(|e| plugin_err(format!("Failed to set ctx.url: {}", e)))?;

        let log_fn = rquickjs::Function::new(ctx.clone(), |msg: String| {
            tracing::info!("[QuickJS Extractor] {}", msg);
        })
        .map_err(|e| plugin_err(format!("Failed to create log fn: {}", e)))?;
        host_ctx
            .set("log", log_fn)
            .map_err(|e| plugin_err(format!("Failed to set ctx.log: {}", e)))?;

        let c = client_clone.clone();
        let fetch_fn = rquickjs::Function::new(
            ctx.clone(),
            move |fetch_url: String| -> std::result::Result<String, rquickjs::Error> {
                let cl = c.clone();
                let res = tokio::runtime::Handle::current().block_on(async move {
                    let resp = cl.get(&fetch_url).send().await.map_err(|e| e.to_string())?;
                    let text = resp.text().await.map_err(|e| e.to_string())?;
                    Ok::<String, String>(text)
                });
                res.map_err(|_err| {
                    rquickjs::Error::new_from_js("Error", "Fetch request failed")
                })
            },
        )
        .map_err(|e| plugin_err(format!("Failed to create fetch fn: {}", e)))?;

        host_ctx
            .set("fetch", fetch_fn)
            .map_err(|e| plugin_err(format!("Failed to set ctx.fetch: {}", e)))?;

        global
            .set("ctx", host_ctx.clone())
            .map_err(|e| plugin_err(format!("Failed to set global.ctx: {}", e)))?;

        ctx.eval::<(), _>(script)
            .map_err(|e| plugin_err(format!("Script syntax or eval error: {}", e)))?;

        let extract_fn: rquickjs::Function = global
            .get("extract")
            .map_err(|e| plugin_err(format!("Plugin script must define an 'extract(ctx)' function: {}", e)))?;

        let result: rquickjs::Value = extract_fn
            .call((host_ctx,))
            .map_err(|e| plugin_err(format!("Runtime error during extract(): {}", e)))?;

        let json_obj: rquickjs::Object = global
            .get("JSON")
            .map_err(|e| plugin_err(format!("JSON global missing: {}", e)))?;
        let stringify: rquickjs::Function = json_obj
            .get("stringify")
            .map_err(|e| plugin_err(format!("JSON.stringify missing: {}", e)))?;
        let json_str: String = stringify
            .call((result,))
            .map_err(|e| plugin_err(format!("Failed to stringify extraction result: {}", e)))?;

        let extracted: ExtractedResource = serde_json::from_str(&json_str).map_err(|e| {
            plugin_err(format!(
                "Invalid object returned from extract(): {} (Raw: {})",
                e, json_str
            ))
        })?;

        Ok(extracted)
    })
}

// ─────────────────────────────────────────────
// GLOBAL PLUGIN SINGLETON HELPER
// ─────────────────────────────────────────────

static PLUGIN_MANAGER: tokio::sync::OnceCell<PluginManager> = tokio::sync::OnceCell::const_new();

pub fn init_plugin_manager(plugins_dir: PathBuf, client: Client) -> PluginManager {
    let mgr = PluginManager::new(plugins_dir, client);
    let _ = PLUGIN_MANAGER.set(mgr.clone());
    mgr
}

pub fn get_plugin_manager() -> Option<PluginManager> {
    PLUGIN_MANAGER.get().cloned()
}

/// Helper called in resolver pipeline.
pub async fn try_resolve_plugin(url: &str) -> Result<Option<ResourceInfo>> {
    if let Some(mgr) = get_plugin_manager() {
        if let Some(matching) = mgr.find_matching_plugin(url).await {
            tracing::info!("Matching custom plugin '{}' for URL: {}", matching.name, url);
            match mgr.execute_extractor(&matching.id, url).await {
                Ok(info) => return Ok(Some(info)),
                Err(e) => {
                    tracing::warn!("Plugin '{}' extraction failed: {}, falling back to native", matching.name, e);
                }
            }
        }
    }
    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_quickjs_extractor_basic() {
        let script = r#"
function extract(ctx) {
  return {
    title: "Test Movie",
    filename: "movie.mp4",
    url: "https://cdn.example.org/movie.mp4",
    mimeType: "video/mp4",
    formats: [
      {
        id: "1080p",
        label: "1080p",
        url: "https://cdn.example.org/movie-1080.mp4",
        container: "mp4",
        group: "videos",
        sizeBytes: 1048576
      }
    ]
  };
}
"#;
        let client = Client::new();
        let res = execute_quickjs_extractor(script, "https://example.org/watch/123", &client)
            .expect("QuickJS execution should succeed");

        assert_eq!(res.title, "Test Movie");
        assert_eq!(res.filename, "movie.mp4");
        assert_eq!(res.formats.len(), 1);
        assert_eq!(res.formats[0].id, "1080p");
    }

    #[test]
    fn test_plugin_manifest_serde() {
        let json = r#"{
  "id": "my-extractor",
  "name": "My Extractor",
  "version": "1.2.0",
  "author": "Tester",
  "description": "Tests things",
  "urlPatterns": ["^https://test\\.com/.*"],
  "enabled": true
}"#;
        let manifest: PluginManifest = serde_json::from_str(json).unwrap();
        assert_eq!(manifest.id, "my-extractor");
        assert_eq!(manifest.version, "1.2.0");
        assert_eq!(manifest.url_patterns.len(), 1);
    }
}
