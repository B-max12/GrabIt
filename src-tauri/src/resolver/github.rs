use std::time::Duration;
use reqwest::Url;
use serde_json::Value;

use super::{
    direct::DirectResolver, AnalyzeInput, FormatGroup, FormatSource, Resolver, ResourceFormat,
    ResourceInfo,
};
use crate::errors::{GrabitError, Result};
use crate::filesystem::sanitize_filename;

pub struct GitHubResolver;

pub fn is_github_url(url: &Url) -> bool {
    let host = url.host_str().unwrap_or("").to_lowercase();
    host == "github.com" || host == "www.github.com" || host == "gist.github.com"
}

fn group_for_filename(name: &str) -> FormatGroup {
    let lower = name.to_lowercase();
    if lower.ends_with(".exe")
        || lower.ends_with(".msi")
        || lower.ends_with(".dmg")
        || lower.ends_with(".deb")
        || lower.ends_with(".rpm")
        || lower.ends_with(".appimage")
        || lower.ends_with(".pkg")
        || lower.ends_with(".pkg.tar.zst")
        || lower.ends_with(".apk")
    {
        FormatGroup::Software
    } else if lower.ends_with(".zip")
        || lower.ends_with(".tar.gz")
        || lower.ends_with(".tgz")
        || lower.ends_with(".tar.xz")
        || lower.ends_with(".tar.zst")
        || lower.ends_with(".7z")
        || lower.ends_with(".rar")
    {
        FormatGroup::Archive
    } else if lower.ends_with(".mp4") || lower.ends_with(".mkv") || lower.ends_with(".webm") {
        FormatGroup::Video
    } else if lower.ends_with(".mp3") || lower.ends_with(".wav") || lower.ends_with(".flac") {
        FormatGroup::Audio
    } else if lower.ends_with(".png")
        || lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".gif")
        || lower.ends_with(".webp")
        || lower.ends_with(".svg")
    {
        FormatGroup::Image
    } else if lower.ends_with(".pdf")
        || lower.ends_with(".md")
        || lower.ends_with(".txt")
        || lower.ends_with(".docx")
        || lower.ends_with(".csv")
    {
        FormatGroup::Document
    } else {
        FormatGroup::Other
    }
}

fn ext_of(name: &str) -> String {
    let lower = name.to_lowercase();
    if lower.ends_with(".tar.gz") {
        return "tar.gz".to_string();
    }
    if lower.ends_with(".pkg.tar.zst") {
        return "pkg.tar.zst".to_string();
    }
    if lower.ends_with(".tar.zst") {
        return "tar.zst".to_string();
    }
    if lower.ends_with(".tar.xz") {
        return "tar.xz".to_string();
    }
    std::path::Path::new(name)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("file")
        .to_lowercase()
}

pub fn blob_to_raw_url(url: &Url) -> Option<Url> {
    let host = url.host_str()?.to_lowercase();
    if host != "github.com" && host != "www.github.com" {
        return None;
    }
    let segs: Vec<&str> = url.path_segments()?.filter(|s| !s.is_empty()).collect();
    if segs.len() >= 5 && segs[2] == "blob" {
        let owner = segs[0];
        let repo = segs[1];
        let rest = segs[3..].join("/");
        let raw = format!("https://raw.githubusercontent.com/{}/{}/{}", owner, repo, rest);
        return Url::parse(&raw).ok();
    }
    None
}

async fn fetch_github_json(client: &reqwest::Client, api_url: &str, timeout_secs: u64) -> Option<Value> {
    let res = client
        .get(api_url)
        .header("Accept", "application/vnd.github+json")
        .header("User-Agent", "Grabit-Download-Manager/2.5")
        .timeout(Duration::from_secs(timeout_secs.min(15)))
        .send()
        .await
        .ok()?;
    if !res.status().is_success() {
        return None;
    }
    let text = res.text().await.ok()?;
    serde_json::from_str::<Value>(&text).ok()
}

fn append_release_assets(release: &Value, formats: &mut Vec<ResourceFormat>) {
    let tag_name = release
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("release");

    if let Some(assets) = release.get("assets").and_then(|v| v.as_array()) {
        for (idx, asset) in assets.iter().enumerate() {
            let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let dl_url = asset
                .get("browser_download_url")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if name.is_empty() || dl_url.is_empty() {
                continue;
            }
            let size = asset.get("size").and_then(|v| v.as_u64());
            formats.push(ResourceFormat {
                id: format!("gh_asset_{}", idx),
                group: group_for_filename(name),
                label: name.to_string(),
                container: ext_of(name),
                size_bytes: size,
                size_is_estimate: false,
                tag: Some(if idx == 0 {
                    format!("Release {}", tag_name)
                } else {
                    tag_name.to_string()
                }),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: dl_url.to_string(),
                },
            });
        }
    }
}

impl Resolver for GitHubResolver {
    fn can_resolve(&self, input: &AnalyzeInput) -> bool {
        if !is_github_url(input.url) {
            return false;
        }
        // Let DirectResolver handle direct release download/archive links directly
        let path = input.url.path().to_lowercase();
        if path.contains("/releases/download/") || path.contains("/archive/") || path.contains("/raw/") {
            return false;
        }
        true
    }

    async fn resolve(&self, input: &AnalyzeInput<'_>) -> Result<ResourceInfo> {
        let host = input.url.host_str().unwrap_or("").to_lowercase();

        // 1. Gist URL
        if host == "gist.github.com" {
            let segs: Vec<&str> = input
                .url
                .path_segments()
                .map(|s| s.filter(|x| !x.is_empty()).collect())
                .unwrap_or_default();
            let gist_id = segs.last().copied().unwrap_or("");
            if !gist_id.is_empty() {
                let api_url = format!("https://api.github.com/gists/{}", gist_id);
                if let Some(json) = fetch_github_json(input.client, &api_url, input.timeout_secs).await {
                    let mut formats = Vec::new();
                    if let Some(files) = json.get("files").and_then(|v| v.as_object()) {
                        for (idx, (fname, info)) in files.iter().enumerate() {
                            if let Some(raw_url) = info.get("raw_url").and_then(|v| v.as_str()) {
                                let size = info.get("size").and_then(|v| v.as_u64());
                                formats.push(ResourceFormat {
                                    id: format!("gist_file_{}", idx),
                                    group: group_for_filename(fname),
                                    label: fname.clone(),
                                    container: ext_of(fname),
                                    size_bytes: size,
                                    size_is_estimate: false,
                                    tag: Some("Gist File".to_string()),
                                    duration_seconds: None,
                                    source: FormatSource::Direct {
                                        url: raw_url.to_string(),
                                    },
                                });
                            }
                        }
                    }
                    if !formats.is_empty() {
                        let desc = json
                            .get("description")
                            .and_then(|v| v.as_str())
                            .filter(|s| !s.is_empty())
                            .unwrap_or(gist_id);
                        let filename = formats[0].label.clone();
                        return Ok(ResourceInfo {
                            title: desc.to_string(),
                            filename: sanitize_filename(&filename),
                            mime_type: Some("text/plain".to_string()),
                            final_url: input.url.to_string(),
                            duration_seconds: None,
                            formats,
                        });
                    }
                }
            }
        }

        // 2. Blob URL -> Direct raw file
        if let Some(raw_url) = blob_to_raw_url(input.url) {
            let probe = super::probe_url(input.client, &raw_url, input.timeout_secs).await?;
            let sub_input = AnalyzeInput {
                url: &raw_url,
                probe: &probe,
                client: input.client,
                timeout_secs: input.timeout_secs,
            };
            return DirectResolver.resolve(&sub_input).await;
        }

        // 3. Repository / Release / Tree URL
        let segs: Vec<&str> = input
            .url
            .path_segments()
            .map(|s| s.filter(|x| !x.is_empty()).collect())
            .unwrap_or_default();

        if segs.len() < 2 {
            return Err(GrabitError::UnsupportedResource(
                "GitHub URL must point to a repository, release, file, or gist.".to_string(),
            ));
        }

        let owner = segs[0];
        let repo = segs[1].trim_end_matches(".git");
        let mut formats: Vec<ResourceFormat> = Vec::new();
        let mut title = format!("{}/{}", owner, repo);

        // 3a. Specific release tag: /releases/tag/{tag}
        if segs.len() >= 5 && segs[2] == "releases" && segs[3] == "tag" {
            let tag = segs[4];
            let api_url = format!(
                "https://api.github.com/repos/{}/{}/releases/tags/{}",
                owner, repo, tag
            );
            if let Some(rel) = fetch_github_json(input.client, &api_url, input.timeout_secs).await {
                if let Some(name) = rel.get("name").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                    title = format!("{} - {}", repo, name);
                }
                append_release_assets(&rel, &mut formats);
            }
            formats.push(ResourceFormat {
                id: "gh_tag_zip".to_string(),
                group: FormatGroup::Archive,
                label: format!("Source code ({}.zip)", tag),
                container: "zip".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Source Archive".to_string()),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://github.com/{}/{}/archive/refs/tags/{}.zip", owner, repo, tag),
                },
            });
            formats.push(ResourceFormat {
                id: "gh_tag_tar".to_string(),
                group: FormatGroup::Archive,
                label: format!("Source code ({}.tar.gz)", tag),
                container: "tar.gz".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some("Source Archive".to_string()),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!("https://github.com/{}/{}/archive/refs/tags/{}.tar.gz", owner, repo, tag),
                },
            });
        } else {
            // 3b. /releases, /releases/latest, /tree/{branch}, or repo root
            let is_releases_page = segs.len() >= 3 && segs[2] == "releases";
            let branch_override = if segs.len() >= 4 && segs[2] == "tree" {
                Some(segs[3].to_string())
            } else {
                None
            };

            // Try latest release assets
            let latest_api = format!("https://api.github.com/repos/{}/{}/releases/latest", owner, repo);
            if let Some(rel) = fetch_github_json(input.client, &latest_api, input.timeout_secs).await {
                if is_releases_page {
                    if let Some(name) = rel.get("name").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                        title = format!("{} - {}", repo, name);
                    }
                }
                append_release_assets(&rel, &mut formats);
            }

            // Determine default branch for source archive
            let branch = if let Some(b) = branch_override {
                b
            } else {
                let repo_api = format!("https://api.github.com/repos/{}/{}", owner, repo);
                fetch_github_json(input.client, &repo_api, input.timeout_secs)
                    .await
                    .and_then(|j| {
                        j.get("default_branch")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                    })
                    .unwrap_or_else(|| "main".to_string())
            };

            let zip_tag = if formats.is_empty() {
                Some("Recommended".to_string())
            } else {
                Some(format!("Branch: {}", branch))
            };

            formats.push(ResourceFormat {
                id: "gh_source_zip".to_string(),
                group: FormatGroup::Archive,
                label: format!("{}-{}.zip (Source Code)", repo, branch),
                container: "zip".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: zip_tag,
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!(
                        "https://github.com/{}/{}/archive/refs/heads/{}.zip",
                        owner, repo, branch
                    ),
                },
            });

            formats.push(ResourceFormat {
                id: "gh_source_tar".to_string(),
                group: FormatGroup::Archive,
                label: format!("{}-{}.tar.gz (Source Code)", repo, branch),
                container: "tar.gz".to_string(),
                size_bytes: None,
                size_is_estimate: false,
                tag: Some(format!("Branch: {}", branch)),
                duration_seconds: None,
                source: FormatSource::Direct {
                    url: format!(
                        "https://github.com/{}/{}/archive/refs/heads/{}.tar.gz",
                        owner, repo, branch
                    ),
                },
            });
        }

        if let Some(first) = formats.first_mut() {
            if first.tag.is_none() {
                first.tag = Some("Recommended".to_string());
            }
        }

        let default_filename = formats
            .first()
            .map(|f| {
                if f.label.contains(" (Source Code)") {
                    format!("{}.zip", sanitize_filename(repo))
                } else {
                    sanitize_filename(&f.label)
                }
            })
            .unwrap_or_else(|| format!("{}.zip", sanitize_filename(repo)));

        Ok(ResourceInfo {
            title,
            filename: default_filename,
            mime_type: Some("application/zip".to_string()),
            final_url: input.url.to_string(),
            duration_seconds: None,
            formats,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_github_url() {
        assert!(is_github_url(&Url::parse("https://github.com/yt-dlp/yt-dlp").unwrap()));
        assert!(is_github_url(&Url::parse("https://gist.github.com/user/12345").unwrap()));
        assert!(!is_github_url(&Url::parse("https://example.com").unwrap()));
    }

    #[test]
    fn test_blob_to_raw_url() {
        let u = Url::parse("https://github.com/owner/repo/blob/main/README.md").unwrap();
        let raw = blob_to_raw_url(&u).unwrap();
        assert_eq!(
            raw.as_str(),
            "https://raw.githubusercontent.com/owner/repo/main/README.md"
        );
    }
}

