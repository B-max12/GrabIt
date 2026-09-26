use std::path::{Path, PathBuf};

pub fn sanitize_filename(name: &str) -> String {
    let forbidden = ['/', '\\', '?', '%', '*', ':', '|', '"', '<', '>', '\0'];
    let mut cleaned: String = name
        .chars()
        .filter(|c| !forbidden.contains(c) && !c.is_control())
        .collect();

    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return "download".to_string();
    }

    // Limit length to 255 bytes
    if cleaned.len() > 255 {
        cleaned.truncate(255);
    }

    cleaned
}

pub fn resolve_unique_path(dir: &Path, filename: &str) -> PathBuf {
    let clean = sanitize_filename(filename);
    let mut target = dir.join(&clean);

    if !target.exists() {
        return target;
    }

    let stem = Path::new(&clean)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download");
    let ext = Path::new(&clean)
        .extension()
        .and_then(|s| s.to_str())
        .map(|e| format!(".{}", e))
        .unwrap_or_default();

    let mut counter = 1;
    loop {
        let candidate_name = format!("{} ({}){}", stem, counter, ext);
        target = dir.join(&candidate_name);
        if !target.exists() {
            return target;
        }
        counter += 1;
    }
}
