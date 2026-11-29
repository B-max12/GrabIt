use std::path::{Path, PathBuf};

const MAX_STEM_BYTES: usize = 120;

fn truncate_utf8_bytes(s: &str, max_bytes: usize) -> &str {
    if s.len() <= max_bytes {
        return s;
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    s[..end].trim_end()
}

pub fn sanitize_filename(name: &str) -> String {
    let forbidden = ['/', '\\', '?', '%', '*', ':', '|', '"', '<', '>', '\0'];
    let cleaned: String = name
        .chars()
        .filter(|c| !forbidden.contains(c) && !c.is_control())
        .collect();

    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return "download".to_string();
    }

    // Preserve extension while capping stem length safely under OS 255-byte limits
    // (leaving headroom for .f401.mp4.part / .grabit.part / " (1)" suffixes).
    let path = Path::new(trimmed);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .filter(|e| !e.is_empty() && e.len() <= 12);

    if let Some(ext_str) = ext {
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("download")
            .trim();
        let short_stem = truncate_utf8_bytes(stem, MAX_STEM_BYTES);
        let safe_stem = if short_stem.is_empty() { "download" } else { short_stem };
        format!("{}.{}", safe_stem, ext_str)
    } else {
        let short = truncate_utf8_bytes(trimmed, MAX_STEM_BYTES);
        if short.is_empty() {
            "download".to_string()
        } else {
            short.to_string()
        }
    }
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
