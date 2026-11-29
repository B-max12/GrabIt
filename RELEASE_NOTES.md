# Release Notes - Grabit v2.7.1

> **Modern, IDM-Grade, Local-First Download Manager & Universal Media Engine**  
> GitHub: [https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)  
> Documentation: [https://aurlabs.online/](https://aurlabs.online/)  
> Version: `v2.7.1` | Release Date: November 2026

---

## What's New in Grabit v2.7.1

### IDM-Grade Turbo Download Engine
- **256 KB Write Coalescing & Lock-Free Hot Loop**: Parallel chunk workers and single-stream downloads now buffer incoming TCP packets into 256 KB bursts before writing to disk, reducing syscalls and lock contention by ~40x–60x across 16–32 connections.
- **Early Parallel Splitting & Aggressive Work-Stealing**: Multi-connection splitting activates at **256 KB** and dynamic straggler stealing subdivides remaining segments down to **512 KB**.
- **Self-Healing Workers & Stall Recovery**: Fixed the 30-second total-request timeout killer (now uses per-read idle stall timeout + TCP keepalive + nodelay), added up to 5 per-chunk automatic retries from the exact written byte, and added automatic fallback to single-stream when servers reject Range headers.
- **Native 16-Connection HLS (`.m3u8`) Engine**: Parallel segment downloads with AES-128 CBC decryption and `ffmpeg` remuxing.

### Bulletproof YouTube, Playlist & 1,800+ Site Engine
- **Self-Healing Multi-Pass `yt-dlp` Engine**: Automatically recovers from YouTube subtitle HTTP 429 rate limits, thumbnail errors, and strict format selectors without failing your download.
- **Playlist Auth-Check & Audio Fixes**: Added `--extractor-args "youtubetab:skip=authcheck"` across extraction and playlist analysis, enforced strict audio-only extraction for `.mp3`/`.m4a`/`.flac`/`.opus`/`.wav` targets, and blocked accidental YouTube homepage downloads.
- **Safe OS Filename Capping**: Caps filename stems at 120 UTF-8 bytes while preserving extensions so `[Errno 36] File name too long` never occurs.
- **Video/Audio Clip Trimmer & Pro Playlist Picker**: Trim exact timestamp ranges (`Start` -> `End`), search/filter playlist tracks, select ranges (`1-10`), and auto-organize into subfolders.

### Zero-Config Browser Extension & Real-Time Detection
- **Real-Time Installed Browser Detection**: **Settings > Browser** detects only browsers actually installed on your computer (Google Chrome native & Flatpak, Brave / Brave Nightly, Chromium, Edge, Firefox) and shows live connection status.
- **Visible Extension Files & Interactive 1-Click Setup**: Automatically unpacks to `~/Downloads/GrabitExtension/chrome` (and `firefox`) and opens both your file manager and an interactive browser setup guide (`http://127.0.0.1:49876/setup`).
- **Cookie, Referer & User-Agent Forwarding**: Seamlessly forwards authenticated browser headers to both `yt-dlp` and direct HTTP downloads.

### Complete Grabit Rebrand & Polish
- Unified **Grabit** branding everywhere (`app.grabit.desktop`, `grabit.db`, `grabit`, `grabit-host`, desktop entry, notifications, and extension).
- Live app version in sidebar footer and real disk space reporting in both the bottom Status Bar and the Overview Storage card.
