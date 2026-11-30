use super::progress::ProgressPayload;
use crate::database::models::DownloadRecord;
use crate::database::Repository;
use crate::errors::{GrabitError, Result};
use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncBufReadExt;
use tokio_util::sync::CancellationToken;

pub fn parse_size_str(s: &str) -> Option<u64> {
    let clean = s.trim();
    let num_part: String = clean
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    let val: f64 = num_part.parse().ok()?;
    let unit = clean[num_part.len()..].trim().to_lowercase();

    let bytes = match unit.as_str() {
        "kib" | "kb" | "k" => val * 1024.0,
        "mib" | "mb" | "m" => val * 1024.0 * 1024.0,
        "gib" | "gb" | "g" => val * 1024.0 * 1024.0 * 1024.0,
        "tib" | "tb" | "t" => val * 1024.0 * 1024.0 * 1024.0 * 1024.0,
        "b" | "" => val,
        _ => val,
    };
    Some(bytes as u64)
}

pub fn parse_eta_str(s: &str) -> Option<u64> {
    let parts: Vec<&str> = s.trim().split(':').collect();
    match parts.len() {
        2 => {
            let mins: u64 = parts[0].parse().ok()?;
            let secs: u64 = parts[1].parse().ok()?;
            Some(mins * 60 + secs)
        }
        3 => {
            let hours: u64 = parts[0].parse().ok()?;
            let mins: u64 = parts[1].parse().ok()?;
            let secs: u64 = parts[2].parse().ok()?;
            Some(hours * 3600 + mins * 60 + secs)
        }
        _ => None,
    }
}

struct YtdlpRunOptions<'a> {
    ytdlp_bin: &'a Path,
    target_url: &'a str,
    dest_str: &'a str,
    fmt_spec: &'a str,
    convert_to_audio: bool,
    audio_format: &'a str,
    extract_subtitles: bool,
    subtitle_langs: &'a str,
    embed_thumbnails: bool,
    embed_metadata: bool,
    sponsorblock_enabled: bool,
    cookies_browser: Option<&'a str>,
    archive_path: Option<&'a Path>,
    clip_start: Option<&'a str>,
    clip_end: Option<&'a str>,
    extra_headers: &'a HashMap<String, String>,
    use_aria2: bool,
}

enum PassOutcome {
    Success { current_bytes: u64 },
    Failed { raw_error: String, current_bytes: u64 },
}

async fn run_ytdlp_pass(
    app: &Option<AppHandle>,
    repo: &Repository,
    record: &DownloadRecord,
    cancel_token: &CancellationToken,
    opts: &YtdlpRunOptions<'_>,
) -> Result<PassOutcome> {
    let mut cmd = tokio::process::Command::new(opts.ytdlp_bin);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    cmd.arg(opts.target_url);
    cmd.arg("-o").arg(opts.dest_str);
    cmd.arg("--newline");
    cmd.arg("--no-playlist");
    cmd.arg("--continue");
    cmd.arg("--no-mtime");
    cmd.arg("--extractor-args").arg("youtubetab:skip=authcheck");

    // Turbo parallel fragment & chunked HTTP acceleration (IDM-style multi-connection speed)
    cmd.arg("--concurrent-fragments").arg("16");
    cmd.arg("--http-chunk-size").arg("10M");
    cmd.arg("--buffer-size").arg("64K");
    cmd.arg("--socket-timeout").arg("15");
    cmd.arg("--retries").arg("5");
    cmd.arg("--fragment-retries").arg("10");
    cmd.arg("--extractor-retries").arg("3");
    cmd.arg("--progress-delta").arg("0.15");
    cmd.arg("--progress-template").arg(
        "download:GRABIT_PROG|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s|%(progress._percent_str)s"
    );

    if opts.use_aria2 && opts.clip_start.is_none() && opts.clip_end.is_none() {
        if let Some(aria2_bin) = super::aria2c::find_aria2c(None) {
            cmd.arg("--downloader").arg(&aria2_bin);
            cmd.arg("--downloader-args").arg(
                "aria2c:-x 16 -s 16 -k 1M --min-split-size=1M --max-connection-per-server=16 --file-allocation=none"
            );
        }
    }

    if let Some(browser) = opts.cookies_browser {
        let trimmed = browser.trim();
        if !trimmed.is_empty() && !trimmed.eq_ignore_ascii_case("none") {
            cmd.arg("--cookies-from-browser").arg(trimmed);
        }
    } else if let Ok(cookie_browser) = std::env::var("GRABIT_COOKIE_BROWSER") {
        if !cookie_browser.trim().is_empty() {
            cmd.arg("--cookies-from-browser").arg(&cookie_browser);
        }
    }

    if let Some(archive) = opts.archive_path {
        cmd.arg("--download-archive").arg(archive);
    }

    // Apply per-download browser session headers (Cookie, Referer, User-Agent)
    for (k, v) in opts.extra_headers {
        let trimmed = v.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower_k = k.to_lowercase();
        if lower_k == "referer" {
            cmd.arg("--referer").arg(trimmed);
        } else if lower_k == "user-agent" {
            cmd.arg("--user-agent").arg(trimmed);
        } else if lower_k == "cookie" {
            cmd.arg("--add-header").arg(format!("Cookie: {}", trimmed));
        }
    }

    // Video/Audio clip section trimming (e.g. "*00:30-02:15")
    if opts.clip_start.is_some() || opts.clip_end.is_some() {
        let start = opts.clip_start.unwrap_or("0");
        let end = opts.clip_end.unwrap_or("inf");
        cmd.arg("--download-sections").arg(format!("*{}-{}", start, end));
        cmd.arg("--force-keyframes-at-cuts");
    }

    if opts.convert_to_audio {
        cmd.arg("-x");
        cmd.arg("--audio-format").arg(opts.audio_format);
        cmd.arg("-f").arg("ba/b");
    } else {
        cmd.arg("-f").arg(opts.fmt_spec);
        cmd.arg("--merge-output-format").arg("mp4");
    }

    let ffmpeg_bin = crate::resolver::media::ffmpeg_path();
    if ffmpeg_bin.is_file() {
        cmd.arg("--ffmpeg-location").arg(&ffmpeg_bin);
    }

    if opts.extract_subtitles {
        cmd.arg("--write-subs");
        cmd.arg("--sub-langs").arg(opts.subtitle_langs);
        cmd.arg("--sleep-subtitles").arg("1");
        cmd.arg("--convert-subs").arg("srt");
    }

    if opts.embed_thumbnails {
        cmd.arg("--embed-thumbnail");
        cmd.arg("--write-thumbnail");
    }

    if opts.embed_metadata {
        cmd.arg("--embed-metadata");
        cmd.arg("--embed-chapters");
    }

    if opts.sponsorblock_enabled {
        cmd.arg("--sponsorblock-remove")
            .arg("sponsor,selfpromo,interaction");
    }

    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    if let Some(ref handle) = app {
        let _ = handle.emit(
            "download-status",
            serde_json::json!({ "id": record.id, "status": "downloading" }),
        );
    }

    let mut child = cmd.spawn().map_err(|e| GrabitError::Custom {
        code: "ERR_SPAWN".into(),
        message: format!("Failed to spawn yt-dlp: {}", e),
    })?;

    let stderr_handle = child.stderr.take();
    let stderr_task = tokio::spawn(async move {
        let mut err_lines = Vec::new();
        if let Some(stderr) = stderr_handle {
            let mut err_reader = tokio::io::BufReader::new(stderr).lines();
            while let Ok(Some(line)) = err_reader.next_line().await {
                err_lines.push(line);
            }
        }
        err_lines
    });

    let stdout = child.stdout.take().ok_or_else(|| GrabitError::Custom {
        code: "ERR_PIPE".into(),
        message: "Failed to open stdout pipe".into(),
    })?;

    let mut reader = tokio::io::BufReader::new(stdout).lines();
    let mut last_progress_emit = std::time::Instant::now()
        .checked_sub(Duration::from_millis(200))
        .unwrap_or_else(std::time::Instant::now);
    let mut last_db_update = std::time::Instant::now();
    let mut current_bytes: u64 = 0;
    let mut total_bytes: Option<u64> = record.file_size.filter(|&s| s > 0).map(|s| s as u64);
    let mut last_speed: u64 = 0;
    let mut last_eta: Option<u64> = None;
    let mut percent: f64 = 0.0;

    loop {
        tokio::select! {
            _ = cancel_token.cancelled() => {
                let _ = child.kill().await;
                let _ = repo.update_download_status(&record.id, "paused").await;
                return Err(GrabitError::Cancelled);
            }
            line_res = reader.next_line() => {
                match line_res {
                    Ok(Some(line)) => {
                        let trimmed = line.trim();
                        let mut got_progress = false;

                        if let Some(rest) = trimmed.strip_prefix("GRABIT_PROG|") {
                            let parts: Vec<&str> = rest.split('|').collect();
                            if parts.len() >= 6 {
                                if let Ok(dl) = parts[0].trim().parse::<f64>() {
                                    current_bytes = dl.max(0.0) as u64;
                                }
                                let exact_tot = parts[1].trim().parse::<f64>().ok().filter(|&v| v > 0.0);
                                let est_tot = parts[2].trim().parse::<f64>().ok().filter(|&v| v > 0.0);
                                if let Some(t) = exact_tot.or(est_tot) {
                                    total_bytes = Some(t as u64);
                                }
                                if let Ok(spd) = parts[3].trim().parse::<f64>() {
                                    last_speed = spd.max(0.0) as u64;
                                }
                                if let Ok(eta_f) = parts[4].trim().parse::<f64>() {
                                    last_eta = Some(eta_f.max(0.0) as u64);
                                }
                                let pct_clean = parts[5].trim().trim_end_matches('%').trim();
                                if let Ok(p) = pct_clean.parse::<f64>() {
                                    percent = p.clamp(0.0, 100.0);
                                } else if let Some(tot) = total_bytes {
                                    if tot > 0 {
                                        percent = ((current_bytes as f64 / tot as f64) * 100.0).clamp(0.0, 100.0);
                                    }
                                }
                                got_progress = true;
                            }
                        } else if trimmed.starts_with("[Merger]") || trimmed.starts_with("[ExtractAudio]") || trimmed.starts_with("[Fixup") {
                            if let Some(ref handle) = app {
                                let _ = handle.emit(
                                    "download-status",
                                    serde_json::json!({ "id": record.id, "status": "merging" }),
                                );
                            }
                        } else if trimmed.starts_with("[download]") {
                            if let Some(pct_idx) = trimmed.find('%') {
                                let pct_str = trimmed[10..pct_idx].trim();
                                if let Ok(p) = pct_str.parse::<f64>() {
                                    percent = p.clamp(0.0, 100.0);
                                    got_progress = true;
                                }

                                if let Some(of_idx) = trimmed.find(" of ") {
                                    let rest = trimmed[of_idx + 4..].trim_start().trim_start_matches('~').trim_start();
                                    let tokens: Vec<&str> = rest.split_whitespace().collect();
                                    if let Some(size_tok) = tokens.first() {
                                        let clean_tok = size_tok.trim_start_matches('~');
                                        if let Some(tot) = parse_size_str(clean_tok) {
                                            total_bytes = Some(tot);
                                            current_bytes = ((percent / 100.0) * tot as f64) as u64;
                                        }
                                    }

                                    if let Some(at_idx) = rest.find(" at ") {
                                        let at_rest = &rest[at_idx + 4..];
                                        let at_tokens: Vec<&str> = at_rest.split_whitespace().collect();
                                        if let Some(speed_tok) = at_tokens.first() {
                                            let speed_clean = speed_tok.trim_end_matches("/s");
                                            if let Some(spd) = parse_size_str(speed_clean) {
                                                last_speed = spd;
                                            }
                                        }
                                    }

                                    if let Some(eta_idx) = rest.find(" ETA ") {
                                        let eta_rest = &rest[eta_idx + 5..];
                                        let eta_tokens: Vec<&str> = eta_rest.split_whitespace().collect();
                                        if let Some(eta_tok) = eta_tokens.first() {
                                            last_eta = parse_eta_str(eta_tok);
                                        }
                                    }
                                }
                            }
                        }

                        if got_progress && last_progress_emit.elapsed() >= Duration::from_millis(120) {
                            let payload = ProgressPayload {
                                id: record.id.clone(),
                                downloaded_bytes: current_bytes,
                                total_bytes,
                                speed: last_speed,
                                eta: last_eta,
                                percent,
                                active_connections: 16,
                                chunks: Vec::new(),
                            };
                            if let Some(ref handle) = app {
                                let _ = handle.emit("download-progress", &payload);
                            }
                            last_progress_emit = std::time::Instant::now();
                        }

                        if last_db_update.elapsed() >= Duration::from_millis(1500) {
                            let _ = repo
                                .update_download_progress(
                                    &record.id,
                                    current_bytes as i64,
                                    last_speed as i64,
                                    last_eta.map(|v| v as i64),
                                )
                                .await;
                            last_db_update = std::time::Instant::now();
                        }
                    }
                    Ok(None) => break,
                    Err(_) => break,
                }
            }
        }
    }

    let status = child.wait().await.map_err(|e| GrabitError::Custom {
        code: "ERR_WAIT".into(),
        message: format!("yt-dlp process error: {}", e),
    })?;

    let stderr_lines = stderr_task.await.unwrap_or_default();

    if status.success() {
        return Ok(PassOutcome::Success { current_bytes });
    }

    let raw_error = stderr_lines
        .iter()
        .find(|l| l.contains("ERROR:"))
        .map(|l| l.trim_start_matches("ERROR:").trim().to_string())
        .unwrap_or_else(|| {
            stderr_lines
                .into_iter()
                .rev()
                .find(|l| !l.trim().is_empty())
                .unwrap_or_else(|| format!("yt-dlp exited with status {}", status))
        });

    Ok(PassOutcome::Failed {
        raw_error,
        current_bytes,
    })
}

pub async fn execute_ytdlp_download(
    app: Option<AppHandle>,
    repo: Repository,
    record: DownloadRecord,
    cancel_token: CancellationToken,
) -> Result<()> {
    let ytdlp = crate::resolver::media::ytdlp_path();
    if !ytdlp.is_file()
        && crate::toolchain::find_in_path(&crate::toolchain::binary_filename("yt-dlp")).is_none()
    {
        return Err(GrabitError::Custom {
            code: "ERR_YTDLP_NOT_FOUND".into(),
            message: "yt-dlp binary is required for media extraction. Install it via Settings > Media Tools.".into(),
        });
    }

    let settings: Option<crate::settings::AppSettings> = repo
        .get_setting("app_settings")
        .await
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str(&raw).ok());

    let mut extract_subtitles = settings.as_ref().map(|s| s.extract_subtitles).unwrap_or(false);
    let mut subtitle_langs = settings
        .as_ref()
        .map(|s| s.subtitle_languages.clone())
        .unwrap_or_else(|| "en".into());
    let mut embed_thumbnails = settings.as_ref().map(|s| s.embed_thumbnails).unwrap_or(false);

    let mut target_url = record.url.clone();
    let mut fmt_spec = "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b".to_string();
    let mut convert_to_audio = false;
    let mut audio_format = "mp3".to_string();
    let mut clip_start: Option<String> = None;
    let mut clip_end: Option<String> = None;

    if let Some(url_query) = record.url.strip_prefix("ytdlp://extract?") {
        for pair in url_query.split('&') {
            let mut kv = pair.splitn(2, '=');
            let k = kv.next().unwrap_or("");
            let v = kv.next().unwrap_or("");
            let decoded = percent_encoding::percent_decode_str(v).decode_utf8_lossy().to_string();
            match k {
                "url" => target_url = decoded,
                "fmt" => fmt_spec = decoded,
                "audio" => convert_to_audio = decoded == "true",
                "afmt" => audio_format = decoded,
                "subs" => extract_subtitles = decoded == "true",
                "sub_langs" => subtitle_langs = decoded,
                "thumb" => embed_thumbnails = decoded == "true",
                "start" => {
                    if !decoded.trim().is_empty() {
                        clip_start = Some(decoded.trim().to_string());
                    }
                }
                "end" => {
                    if !decoded.trim().is_empty() {
                        clip_end = Some(decoded.trim().to_string());
                    }
                }
                _ => {}
            }
        }
    }

    // Normalize YouTube embed, youtu.be, and shorts URLs to canonical watch URLs
    if target_url.contains("youtube.com/embed/") {
        if let Some(vid_part) = target_url.split("youtube.com/embed/").nth(1) {
            let vid = vid_part.split(['?', '&', '/', '#']).next().unwrap_or(vid_part);
            target_url = format!("https://www.youtube.com/watch?v={}", vid);
        }
    } else if target_url.contains("youtu.be/") {
        if let Some(vid_part) = target_url.split("youtu.be/").nth(1) {
            let vid = vid_part.split(['?', '&', '/', '#']).next().unwrap_or(vid_part);
            target_url = format!("https://www.youtube.com/watch?v={}", vid);
        }
    } else if target_url.contains("youtube.com/shorts/") {
        if let Some(vid_part) = target_url.split("youtube.com/shorts/").nth(1) {
            let vid = vid_part.split(['?', '&', '/', '#']).next().unwrap_or(vid_part);
            target_url = format!("https://www.youtube.com/watch?v={}", vid);
        }
    }

    // Guard against accidentally downloading the YouTube homepage/feed as a giant video
    if let Ok(parsed) = reqwest::Url::parse(&target_url) {
        let host = parsed.host_str().unwrap_or("").to_lowercase();
        let path = parsed.path().trim_end_matches('/');
        if (host == "www.youtube.com" || host == "youtube.com" || host == "m.youtube.com")
            && (path.is_empty() || path == "/results" || path.starts_with("/feed"))
        {
            return Err(GrabitError::InvalidUrl(
                "Please open a specific YouTube video or playlist before downloading.".into(),
            ));
        }
    }

    let dest_buf = std::path::PathBuf::from(&record.destination);
    let dest_buf = if let (Some(parent), Some(fname)) = (
        dest_buf.parent(),
        dest_buf.file_name().and_then(|f| f.to_str()),
    ) {
        parent.join(crate::filesystem::sanitize_filename(fname))
    } else {
        dest_buf
    };
    // If destination is explicitly an audio file (.mp3/.m4a/.flac/.opus/.wav/.aac),
    // enforce audio-only extraction so a 4-minute song never downloads a 500 MB video stream.
    if let Some(ext) = dest_buf.extension().and_then(|e| e.to_str()) {
        let ext_lower = ext.to_lowercase();
        if matches!(ext_lower.as_str(), "mp3" | "m4a" | "flac" | "opus" | "wav" | "aac") {
            convert_to_audio = true;
            audio_format = ext_lower;
        }
    }

    let target_dest = if convert_to_audio {
        dest_buf.with_extension(&audio_format)
    } else {
        let ext = dest_buf.extension().and_then(|e| e.to_str()).unwrap_or("");
        if ext.is_empty() || ext.eq_ignore_ascii_case("html") || ext.eq_ignore_ascii_case("htm") {
            dest_buf.with_extension("mp4")
        } else {
            dest_buf
        }
    };
    let dest_str = target_dest.to_string_lossy().to_string();
    let extra_headers = repo.get_download_headers(&record.id).await;

    let embed_metadata = settings.as_ref().map(|s| s.embed_metadata).unwrap_or(true);
    let sponsorblock_enabled = settings.as_ref().map(|s| s.sponsorblock_enabled).unwrap_or(false);
    let auto_update_ytdlp = settings
        .as_ref()
        .map(|s| s.auto_update_ytdlp_on_error)
        .unwrap_or(true);
    let cookies_browser_owned = settings
        .as_ref()
        .map(|s| s.cookies_browser.trim().to_string())
        .filter(|b| !b.is_empty() && !b.eq_ignore_ascii_case("none"));
    let archive_path_owned = if settings.as_ref().map(|s| s.use_download_archive).unwrap_or(false) {
        app.as_ref()
            .and_then(|h| h.path().app_data_dir().ok())
            .map(|d| d.join("ytdlp-archive.txt"))
    } else {
        None
    };

    // Pass 1: Full requested options (with aria2c acceleration if installed)
    let pass1_opts = YtdlpRunOptions {
        ytdlp_bin: &ytdlp,
        target_url: &target_url,
        dest_str: &dest_str,
        fmt_spec: &fmt_spec,
        convert_to_audio,
        audio_format: &audio_format,
        extract_subtitles,
        subtitle_langs: &subtitle_langs,
        embed_thumbnails,
        embed_metadata,
        sponsorblock_enabled,
        cookies_browser: cookies_browser_owned.as_deref(),
        archive_path: archive_path_owned.as_deref(),
        clip_start: clip_start.as_deref(),
        clip_end: clip_end.as_deref(),
        extra_headers: &extra_headers,
        use_aria2: true,
    };

    let mut outcome = run_ytdlp_pass(&app, &repo, &record, &cancel_token, &pass1_opts).await?;

    // Smart Zero-Failure Recovery (Pass 2):
    // If subtitles (YouTube HTTP 429), thumbnail/metadata embedding, cookies DB lock, SponsorBlock,
    // aria2c, or a strict format selector failed, automatically retry cleanly so the video STILL downloads!
    if let PassOutcome::Failed { ref raw_error, .. } = outcome {
        let lower = raw_error.to_lowercase();
        let cookie_err = cookies_browser_owned.is_some()
            && (lower.contains("cookie")
                || lower.contains("could not copy")
                || lower.contains("keyring")
                || lower.contains("dpapi")
                || lower.contains("sqlite"));
        let subtitle_or_thumb_err = extract_subtitles
            || embed_thumbnails
            || sponsorblock_enabled
            || lower.contains("subtitle")
            || lower.contains("429")
            || lower.contains("too many requests")
            || lower.contains("thumbnail")
            || lower.contains("sponsorblock")
            || lower.contains("postprocessing");
        let format_err = lower.contains("requested format is not available");
        let downloader_err = lower.contains("aria2c");

        if cookie_err || subtitle_or_thumb_err || format_err || downloader_err {
            tracing::warn!(
                "Download {} hit recoverable yt-dlp error ({}), auto-retrying cleanly",
                record.id,
                raw_error
            );
            let fallback_fmt = if format_err { "bv*+ba/b" } else { fmt_spec.as_str() };
            let pass2_opts = YtdlpRunOptions {
                ytdlp_bin: &ytdlp,
                target_url: &target_url,
                dest_str: &dest_str,
                fmt_spec: fallback_fmt,
                convert_to_audio,
                audio_format: &audio_format,
                extract_subtitles: false,
                subtitle_langs: "",
                embed_thumbnails: false,
                embed_metadata: false,
                sponsorblock_enabled: false,
                cookies_browser: if cookie_err {
                    None
                } else {
                    cookies_browser_owned.as_deref()
                },
                archive_path: archive_path_owned.as_deref(),
                clip_start: clip_start.as_deref(),
                clip_end: clip_end.as_deref(),
                extra_headers: &extra_headers,
                use_aria2: !downloader_err,
            };
            outcome = run_ytdlp_pass(&app, &repo, &record, &cancel_token, &pass2_opts).await?;
        }
    }

    // Self-Healing Pass 3: Auto-update managed yt-dlp on known YouTube/extractor/anti-bot errors and retry once
    if auto_update_ytdlp {
        if let PassOutcome::Failed { ref raw_error, .. } = outcome {
            let lower = raw_error.to_lowercase();
            let extractor_outdated = lower.contains("unable to extract")
                || lower.contains("http error 403")
                || lower.contains("403: forbidden")
                || lower.contains("nsig")
                || lower.contains("sabr")
                || lower.contains("jsinterp")
                || lower.contains("po token")
                || lower.contains("sign in to confirm");

            if extractor_outdated && !cancel_token.is_cancelled() {
                if let Some(app_data_dir) = app.as_ref().and_then(|h| h.path().app_data_dir().ok()) {
                    tracing::info!(
                        "Download {} hit extractor/403 error; auto-updating managed yt-dlp and retrying once",
                        record.id
                    );
                    let client = reqwest::Client::new();
                    let mgr = crate::toolchain::ToolchainManager::new(app_data_dir);
                    if mgr.install_tool("yt-dlp", &client, app.as_ref()).await.is_ok() {
                        let refreshed_bin = crate::resolver::media::ytdlp_path();
                        let pass3_opts = YtdlpRunOptions {
                            ytdlp_bin: &refreshed_bin,
                            target_url: &target_url,
                            dest_str: &dest_str,
                            fmt_spec: &fmt_spec,
                            convert_to_audio,
                            audio_format: &audio_format,
                            extract_subtitles: false,
                            subtitle_langs: "",
                            embed_thumbnails: false,
                            embed_metadata,
                            sponsorblock_enabled: false,
                            cookies_browser: cookies_browser_owned.as_deref(),
                            archive_path: archive_path_owned.as_deref(),
                            clip_start: clip_start.as_deref(),
                            clip_end: clip_end.as_deref(),
                            extra_headers: &extra_headers,
                            use_aria2: false,
                        };
                        outcome = run_ytdlp_pass(&app, &repo, &record, &cancel_token, &pass3_opts).await?;
                    }
                }
            }
        }
    }

    let current_bytes = match outcome {
        PassOutcome::Success { current_bytes } => current_bytes,
        PassOutcome::Failed { raw_error, current_bytes } => {
            // Disk-verified guard: if the video itself already finished on disk despite a minor post-step warning
            let existing_size = std::fs::metadata(&dest_str).map(|m| m.len()).unwrap_or(0);
            if existing_size > 10_000 && !raw_error.to_lowercase().contains("private video") {
                tracing::warn!(
                    "Download {} wrote {} bytes to disk despite non-fatal yt-dlp warning: {}",
                    record.id,
                    existing_size,
                    raw_error
                );
                existing_size.max(current_bytes)
            } else {
                let lower = raw_error.to_lowercase();
                let user_friendly = if lower.contains("confirm you're not a bot")
                    || lower.contains("human verification")
                    || lower.contains("captcha")
                {
                    format!("Provider verification required (bot check). Try importing browser cookies in Settings. ({})", raw_error)
                } else if lower.contains("is not available in your country")
                    || lower.contains("geo-restricted")
                    || lower.contains("geolocation")
                {
                    format!("Media is geo-restricted in your region. Configure a proxy in Settings > Proxy. ({})", raw_error)
                } else if lower.contains("private video")
                    || lower.contains("members-only")
                    || lower.contains("sign in to confirm your age")
                    || lower.contains("login required")
                {
                    format!("Video is private, members-only, or age-restricted. Please sign in in your browser. ({})", raw_error)
                } else if lower.contains("http error 403") || lower.contains("403: forbidden") {
                    format!("Access forbidden (HTTP 403). Streaming URL expired or requires cookies. ({})", raw_error)
                } else if lower.contains("requested format is not available") {
                    format!("Requested format not available for this stream. Please choose a different resolution. ({})", raw_error)
                } else {
                    raw_error
                };

                return Err(GrabitError::Custom {
                    code: "ERR_YTDLP_FAIL".into(),
                    message: user_friendly,
                });
            }
        }
    };

    // Determine final file size on disk
    let final_size = std::fs::metadata(&dest_str)
        .or_else(|_| std::fs::metadata(&record.destination))
        .map(|m| m.len())
        .unwrap_or(current_bytes);

    // Detect generated subtitle or thumbnail files
    let mut found_subtitle = None;
    let mut found_thumbnail = None;

    let target_path = Path::new(&dest_str);
    if let Some(parent) = target_path.parent() {
        if let Some(stem) = target_path.file_stem().and_then(|s| s.to_str()) {
            if let Ok(entries) = std::fs::read_dir(parent) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if let Some(file_name) = path.file_name().and_then(|n| n.to_str()) {
                        if file_name.starts_with(stem) {
                            let ext = path
                                .extension()
                                .and_then(|e| e.to_str())
                                .unwrap_or("")
                                .to_lowercase();
                            if (ext == "srt" || ext == "vtt") && found_subtitle.is_none() {
                                found_subtitle = Some(path.to_string_lossy().to_string());
                            } else if (ext == "jpg" || ext == "jpeg" || ext == "webp" || ext == "png")
                                && path != target_path
                                && found_thumbnail.is_none()
                            {
                                found_thumbnail = Some(path.to_string_lossy().to_string());
                            }
                        }
                    }
                }
            }
        }
    }

    if found_subtitle.is_some() || found_thumbnail.is_some() {
        let _ = repo
            .update_media_paths(&record.id, found_subtitle.as_deref(), found_thumbnail.as_deref())
            .await;
    }

    repo.complete_download(&record.id, final_size, false).await?;

    if let Some(ref s) = settings {
        crate::automation::executor::run_post_download_hooks(&app, &repo, &record, s).await;
    }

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
