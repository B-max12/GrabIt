use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use aes::cipher::{block_padding::Pkcs7, BlockDecryptMut, KeyIvInit};
use futures_util::StreamExt;
use reqwest::{Client, Url};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;

use super::progress::{ProgressPayload, SpeedTracker};
use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use crate::filesystem::{finalize_part_file, part_file_path};
use crate::network::build_client_with_headers;
use crate::settings::AppSettings;

type Aes128CbcDec = cbc::Decryptor<aes::Aes128>;

const HLS_CONCURRENCY: usize = 16;

#[derive(Debug, Clone)]
pub struct HlsSegment {
    pub index: usize,
    pub seq: u64,
    pub url: String,
    pub key_uri: Option<String>,
    pub iv: Option<[u8; 16]>,
}

#[derive(Debug, Clone)]
pub struct ParsedMediaPlaylist {
    pub init_map_url: Option<String>,
    pub segments: Vec<HlsSegment>,
}

pub fn extract_hls_playlist_url(raw: &str) -> String {
    if let Some(query) = raw.strip_prefix("hls://stream?") {
        for pair in query.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                if k == "url" {
                    return percent_encoding::percent_decode_str(v)
                        .decode_utf8_lossy()
                        .to_string();
                }
            }
        }
    }
    raw.to_string()
}

pub fn parse_attr(line: &str, key: &str) -> Option<String> {
    let needle = format!("{}=", key);
    let pos = line.find(&needle)?;
    let rest = &line[pos + needle.len()..];
    if let Some(stripped) = rest.strip_prefix('"') {
        let end = stripped.find('"')?;
        Some(stripped[..end].to_string())
    } else {
        let end = rest.find(',').unwrap_or(rest.len());
        Some(rest[..end].trim().to_string())
    }
}

pub fn parse_aes_iv(hex_str: &str) -> Option<[u8; 16]> {
    let clean = hex_str
        .trim()
        .trim_start_matches("0x")
        .trim_start_matches("0X");
    if clean.is_empty() || clean.len() > 32 {
        return None;
    }
    let padded = format!("{:0>32}", clean);
    let mut out = [0u8; 16];
    for i in 0..16 {
        let byte = u8::from_str_radix(&padded[i * 2..i * 2 + 2], 16).ok()?;
        out[i] = byte;
    }
    Some(out)
}

pub fn select_best_master_variant(base_url: &Url, manifest: &str) -> Option<Url> {
    let lines: Vec<&str> = manifest.lines().collect();
    let mut best_bw = 0u64;
    let mut best_url: Option<Url> = None;

    for (i, raw_line) in lines.iter().enumerate() {
        let line = raw_line.trim();
        if let Some(attrs) = line.strip_prefix("#EXT-X-STREAM-INF:") {
            let bw = parse_attr(attrs, "BANDWIDTH")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0);
            // Scan forward for the URI line
            for next_line in lines.iter().skip(i + 1) {
                let uri = next_line.trim();
                if uri.is_empty() {
                    continue;
                }
                if uri.starts_with('#') {
                    continue;
                }
                if let Ok(resolved) = base_url.join(uri) {
                    if best_url.is_none() || bw >= best_bw {
                        best_bw = bw;
                        best_url = Some(resolved);
                    }
                }
                break;
            }
        }
    }
    best_url
}

pub fn parse_m3u8_media_playlist(base_url: &Url, manifest: &str) -> ParsedMediaPlaylist {
    let mut seq = 0u64;
    let mut init_map_url: Option<String> = None;
    let mut cur_key_uri: Option<String> = None;
    let mut cur_iv: Option<[u8; 16]> = None;
    let mut segments = Vec::new();

    for raw_line in manifest.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if let Some(val) = line.strip_prefix("#EXT-X-MEDIA-SEQUENCE:") {
            if let Ok(n) = val.trim().parse::<u64>() {
                seq = n;
            }
            continue;
        }
        if let Some(attrs) = line.strip_prefix("#EXT-X-MAP:") {
            if let Some(uri) = parse_attr(attrs, "URI") {
                if let Ok(u) = base_url.join(&uri) {
                    init_map_url = Some(u.to_string());
                }
            }
            continue;
        }
        if let Some(attrs) = line.strip_prefix("#EXT-X-KEY:") {
            let method = parse_attr(attrs, "METHOD").unwrap_or_default().to_uppercase();
            if method == "NONE" {
                cur_key_uri = None;
                cur_iv = None;
            } else if method == "AES-128" {
                cur_key_uri = parse_attr(attrs, "URI")
                    .and_then(|u| base_url.join(&u).ok())
                    .map(|u| u.to_string());
                cur_iv = parse_attr(attrs, "IV").and_then(|s| parse_aes_iv(&s));
            }
            continue;
        }
        if line.starts_with('#') {
            continue;
        }

        if let Ok(seg_url) = base_url.join(line) {
            let index = segments.len();
            segments.push(HlsSegment {
                index,
                seq,
                url: seg_url.to_string(),
                key_uri: cur_key_uri.clone(),
                iv: cur_iv,
            });
            seq += 1;
        }
    }

    ParsedMediaPlaylist {
        init_map_url,
        segments,
    }
}

fn decrypt_aes128_cbc(data: &[u8], key: &[u8; 16], iv: &[u8; 16]) -> Result<Vec<u8>> {
    if data.is_empty() || data.len() % 16 != 0 {
        return Ok(data.to_vec());
    }
    let mut buf = data.to_vec();
    let cipher = Aes128CbcDec::new(key.into(), iv.into());
    match cipher.decrypt_padded_mut::<Pkcs7>(&mut buf) {
        Ok(decrypted) => Ok(decrypted.to_vec()),
        Err(_) => {
            // Retry without unpadding if sender used raw/zero padding
            let mut raw = data.to_vec();
            let cipher2 = Aes128CbcDec::new(key.into(), iv.into());
            if let Ok(decrypted) = cipher2.decrypt_padded_mut::<cbc::cipher::block_padding::NoPadding>(&mut raw) {
                Ok(decrypted.to_vec())
            } else {
                Err(GrabitError::Custom {
                    code: "ERR_HLS_DECRYPT".into(),
                    message: "Failed to decrypt AES-128 HLS segment.".into(),
                })
            }
        }
    }
}

async fn download_segment_with_retries(
    client: &Client,
    url: &str,
    downloaded_counter: &AtomicU64,
    cancel: &CancellationToken,
) -> Result<Vec<u8>> {
    let mut last_err = None;
    for attempt in 0..3u32 {
        if cancel.is_cancelled() {
            return Err(GrabitError::Cancelled);
        }
        match client.get(url).send().await {
            Ok(resp) => {
                if !resp.status().is_success() {
                    last_err = Some(GrabitError::Custom {
                        code: format!("ERR_HTTP_{}", resp.status().as_u16()),
                        message: format!("Segment HTTP error {}", resp.status()),
                    });
                } else {
                    let mut data = Vec::new();
                    let mut stream = resp.bytes_stream();
                    let mut stream_ok = true;
                    while let Some(chunk_res) = stream.next().await {
                        if cancel.is_cancelled() {
                            return Err(GrabitError::Cancelled);
                        }
                        match chunk_res {
                            Ok(chunk) => {
                                downloaded_counter.fetch_add(chunk.len() as u64, Ordering::Relaxed);
                                data.extend_from_slice(&chunk);
                            }
                            Err(e) => {
                                last_err = Some(GrabitError::Network(e));
                                stream_ok = false;
                                break;
                            }
                        }
                    }
                    if stream_ok {
                        return Ok(data);
                    }
                }
            }
            Err(e) => {
                last_err = Some(GrabitError::Network(e));
            }
        }
        tokio::time::sleep(Duration::from_millis(300 * (attempt as u64 + 1))).await;
    }

    Err(last_err.unwrap_or_else(|| GrabitError::Custom {
        code: "ERR_HLS_SEGMENT".into(),
        message: format!("Failed to fetch HLS segment {}", url),
    }))
}

pub async fn execute_hls_download(
    app: Option<AppHandle>,
    repo: Repository,
    record: DownloadRecord,
    settings: AppSettings,
    cancel_token: CancellationToken,
) -> Result<()> {
    let extra_headers = repo.get_download_headers(&record.id).await;
    let client = build_client_with_headers(&settings, &extra_headers)?;

    let raw_url = extract_hls_playlist_url(&record.url);
    let mut playlist_url = Url::parse(&raw_url).map_err(|e| GrabitError::InvalidUrl(e.to_string()))?;

    let mut manifest_text = client
        .get(playlist_url.clone())
        .send()
        .await?
        .error_for_status()?
        .text()
        .await?;

    // Check true DRM markers
    let upper = manifest_text.to_uppercase();
    if upper.contains("#EXT-X-KEY:")
        && (upper.contains("SAMPLE-AES")
            || upper.contains("URN:UUID:")
            || upper.contains("COM.APPLE.STREAMINGKEYDELIVERY"))
    {
        return Err(GrabitError::ResourceProtected(
            "DRM-protected HLS stream cannot be downloaded by Grabit.".into(),
        ));
    }

    // If master playlist, follow highest bandwidth variant
    if manifest_text.contains("#EXT-X-STREAM-INF:") {
        if let Some(best_url) = select_best_master_variant(&playlist_url, &manifest_text) {
            playlist_url = best_url;
            manifest_text = client
                .get(playlist_url.clone())
                .send()
                .await?
                .error_for_status()?
                .text()
                .await?;
        }
    }

    let parsed = parse_m3u8_media_playlist(&playlist_url, &manifest_text);
    if parsed.segments.is_empty() {
        return Err(GrabitError::UnsupportedResource(
            "HLS playlist contained no downloadable media segments.".into(),
        ));
    }

    // Fetch all unique AES-128 keys ahead of segment workers
    let mut keys: HashMap<String, [u8; 16]> = HashMap::new();
    for seg in &parsed.segments {
        if let Some(ref key_uri) = seg.key_uri {
            if !keys.contains_key(key_uri) {
                let key_bytes = client
                    .get(key_uri)
                    .send()
                    .await?
                    .error_for_status()?
                    .bytes()
                    .await?;
                if key_bytes.len() == 16 {
                    let mut arr = [0u8; 16];
                    arr.copy_from_slice(&key_bytes);
                    keys.insert(key_uri.clone(), arr);
                } else {
                    return Err(GrabitError::Custom {
                        code: "ERR_HLS_KEY".into(),
                        message: format!("Invalid AES-128 key length ({} bytes).", key_bytes.len()),
                    });
                }
            }
        }
    }

    let mut dest_buf = PathBuf::from(&record.destination);
    let current_ext = dest_buf
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if current_ext.is_empty() || current_ext == "m3u8" || current_ext == "html" {
        dest_buf = dest_buf.with_extension("mp4");
        let _ = repo
            .update_download_destination(&record.id, &dest_buf.to_string_lossy())
            .await;
    }

    if let Some(parent) = dest_buf.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    let part_path = part_file_path(&dest_buf);
    let mut file = tokio::fs::File::create(&part_path).await?;

    let downloaded_counter = Arc::new(AtomicU64::new(0));
    let keys = Arc::new(keys);

    // Write init map segment (#EXT-X-MAP) if present (fMP4 HLS)
    if let Some(ref init_url) = parsed.init_map_url {
        let init_bytes =
            download_segment_with_retries(&client, init_url, &downloaded_counter, &cancel_token).await?;
        file.write_all(&init_bytes).await?;
    }

    if let Some(ref handle) = app {
        let _ = handle.emit(
            "download-status",
            serde_json::json!({ "id": record.id, "status": "downloading" }),
        );
    }

    let total_segments = parsed.segments.len();
    let mut join_set: JoinSet<Result<(usize, Vec<u8>)>> = JoinSet::new();
    let mut next_spawn = 0usize;
    let mut next_write = 0usize;
    let mut completed_segments = 0usize;
    let mut pending: BTreeMap<usize, Vec<u8>> = BTreeMap::new();
    let mut tracker = SpeedTracker::new(0);
    let mut tick = tokio::time::interval(Duration::from_millis(150));
    let mut last_db_sync = std::time::Instant::now();

    while next_write < total_segments {
        while next_spawn < total_segments
            && join_set.len() < HLS_CONCURRENCY
            && pending.len() < HLS_CONCURRENCY * 4
        {
            let seg = parsed.segments[next_spawn].clone();
            next_spawn += 1;
            let seg_client = client.clone();
            let seg_counter = Arc::clone(&downloaded_counter);
            let seg_cancel = cancel_token.clone();
            let seg_keys = Arc::clone(&keys);

            join_set.spawn(async move {
                let raw =
                    download_segment_with_retries(&seg_client, &seg.url, &seg_counter, &seg_cancel)
                        .await?;
                if let Some(ref key_uri) = seg.key_uri {
                    if let Some(key) = seg_keys.get(key_uri) {
                        let iv = seg.iv.unwrap_or_else(|| (seg.seq as u128).to_be_bytes());
                        let dec = decrypt_aes128_cbc(&raw, key, &iv)?;
                        return Ok((seg.index, dec));
                    }
                }
                Ok((seg.index, raw))
            });
        }

        tokio::select! {
            _ = cancel_token.cancelled() => {
                join_set.abort_all();
                let _ = file.flush().await;
                let _ = repo.update_download_status(&record.id, "paused").await;
                return Err(GrabitError::Cancelled);
            }
            res = join_set.join_next(), if !join_set.is_empty() => {
                match res {
                    Some(Ok(Ok((idx, buf)))) => {
                        completed_segments += 1;
                        pending.insert(idx, buf);
                        while let Some(ordered_buf) = pending.remove(&next_write) {
                            file.write_all(&ordered_buf).await?;
                            next_write += 1;
                        }
                    }
                    Some(Ok(Err(e))) => {
                        join_set.abort_all();
                        return Err(e);
                    }
                    Some(Err(e)) => {
                        join_set.abort_all();
                        return Err(GrabitError::Custom {
                            code: "ERR_HLS_WORKER".into(),
                            message: e.to_string(),
                        });
                    }
                    None => {}
                }
            }
            _ = tick.tick() => {
                let dl = downloaded_counter.load(Ordering::Relaxed);
                let speed = tracker.update(dl);
                let est_total = if completed_segments > 0 {
                    Some((dl / completed_segments as u64).saturating_mul(total_segments as u64))
                } else {
                    None
                };
                let eta = tracker.calculate_eta(dl, est_total);
                let percent = ((completed_segments as f64 / total_segments as f64) * 98.0).clamp(0.0, 98.0);

                let payload = ProgressPayload {
                    id: record.id.clone(),
                    downloaded_bytes: dl,
                    total_bytes: est_total,
                    speed,
                    eta,
                    percent,
                    active_connections: join_set.len().max(1) as u8,
                    chunks: Vec::new(),
                };
                if let Some(ref handle) = app {
                    let _ = handle.emit("download-progress", &payload);
                }

                if last_db_sync.elapsed() >= Duration::from_millis(1500) {
                    let _ = repo
                        .update_download_progress(
                            &record.id,
                            dl as i64,
                            speed as i64,
                            eta.map(|v| v as i64),
                        )
                        .await;
                    last_db_sync = std::time::Instant::now();
                }
            }
        }
    }

    file.flush().await?;
    drop(file);

    if let Some(ref handle) = app {
        let _ = handle.emit(
            "download-status",
            serde_json::json!({ "id": record.id, "status": "merging" }),
        );
    }

    // Remux via ffmpeg if available for clean MP4 timestamps; otherwise atomic rename
    remux_or_finalize(&part_path, &dest_buf).await?;

    let final_size = std::fs::metadata(&dest_buf)
        .map(|m| m.len())
        .unwrap_or_else(|_| downloaded_counter.load(Ordering::Relaxed));

    repo.complete_download(&record.id, final_size, false).await?;
    crate::automation::executor::run_post_download_hooks(&app, &repo, &record, &settings).await;

    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let _ = repo.record_daily_stats(&today, final_size as i64, 1, 0).await;

    if let Some(ref handle) = app {
        let final_payload = ProgressPayload {
            id: record.id.clone(),
            downloaded_bytes: final_size,
            total_bytes: Some(final_size),
            speed: 0,
            eta: Some(0),
            percent: 100.0,
            active_connections: 0,
            chunks: Vec::new(),
        };
        let _ = handle.emit("download-progress", &final_payload);
        let _ = handle.emit("download-complete", &record.id);
    }

    Ok(())
}

async fn remux_or_finalize(part_path: &Path, dest_path: &Path) -> Result<()> {
    let ffmpeg = crate::resolver::media::ffmpeg_path();
    let has_ffmpeg = ffmpeg.is_file()
        || crate::toolchain::find_in_path(&crate::toolchain::binary_filename("ffmpeg")).is_some();

    if has_ffmpeg {
        if dest_path.exists() {
            let _ = tokio::fs::remove_file(dest_path).await;
        }
        let status1 = tokio::process::Command::new(&ffmpeg)
            .arg("-y")
            .arg("-i")
            .arg(part_path)
            .arg("-c")
            .arg("copy")
            .arg("-bsf:a")
            .arg("aac_adtstoasc")
            .arg(dest_path)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .await;

        if matches!(status1, Ok(s) if s.success()) && dest_path.exists() {
            let _ = tokio::fs::remove_file(part_path).await;
            return Ok(());
        }

        // Fallback without bitstream filter (e.g., fMP4 segments)
        let status2 = tokio::process::Command::new(&ffmpeg)
            .arg("-y")
            .arg("-i")
            .arg(part_path)
            .arg("-c")
            .arg("copy")
            .arg(dest_path)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .await;

        if matches!(status2, Ok(s) if s.success()) && dest_path.exists() {
            let _ = tokio::fs::remove_file(part_path).await;
            return Ok(());
        }
    }

    finalize_part_file(part_path, dest_path).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_hls_uri() {
        let encoded = "hls://stream?url=https%3A%2F%2Fcdn.example.com%2Fmaster.m3u8";
        assert_eq!(
            extract_hls_playlist_url(encoded),
            "https://cdn.example.com/master.m3u8"
        );
    }

    #[test]
    fn test_parse_aes_iv_and_attributes() {
        let iv = parse_aes_iv("0x0000000000000000000000000000000f").unwrap();
        assert_eq!(iv[15], 15);
        assert_eq!(iv[0], 0);
        let line = r#"METHOD=AES-128,URI="https://keys.test/k.bin",IV=0x01"#;
        assert_eq!(parse_attr(line, "METHOD").as_deref(), Some("AES-128"));
        assert_eq!(
            parse_attr(line, "URI").as_deref(),
            Some("https://keys.test/k.bin")
        );
    }

    #[test]
    fn test_parse_media_playlist_and_master_selection() {
        let base = Url::parse("https://cdn.example.com/video/master.m3u8").unwrap();
        let master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080\nhigh/index.m3u8\n";
        let best = select_best_master_variant(&base, master).unwrap();
        assert_eq!(best.as_str(), "https://cdn.example.com/video/high/index.m3u8");

        let media = "#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:10\n#EXT-X-MAP:URI=\"init.mp4\"\n#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\"\n#EXTINF:4.0,\nseg0.ts\n#EXTINF:4.0,\nseg1.ts\n#EXT-X-ENDLIST\n";
        let parsed = parse_m3u8_media_playlist(&best, media);
        assert_eq!(
            parsed.init_map_url.as_deref(),
            Some("https://cdn.example.com/video/high/init.mp4")
        );
        assert_eq!(parsed.segments.len(), 2);
        assert_eq!(parsed.segments[0].seq, 10);
        assert_eq!(parsed.segments[1].seq, 11);
        assert_eq!(
            parsed.segments[0].key_uri.as_deref(),
            Some("https://cdn.example.com/video/high/key.bin")
        );
    }
}
