# Grabit v3.0.0

A major leap beyond traditional download managers: Grabit v3.0.0 introduces a **Headless CDP Stream Sniffer**, a **JDownloader-style Link Collector Drawer**, and a **Built-In FFmpeg Media Converter & Smart Compressor**.

## What's New in v3.0.0

### 1. Headless CDP Stream Sniffer (`Deep Sniff`)
- Paste **any JavaScript-rendered streaming webpage** into **Add Download** and click **Deep Sniff (Headless Browser)** (or the radar icon beside Analyze).
- Grabit launches your locally installed Chromium-family browser (Chrome, Brave, Edge, or Chromium) silently in `--headless=new` mode over Chrome DevTools Protocol, auto-attaches to cross-origin embedded player iframes (`Target.setAutoAttach`), nudges click-to-play players, intercepts live **HLS (`.m3u8`)**, **DASH (`.mpd`)**, and direct **MP4/WebM/MP3** streams, unpacks HLS master playlist resolutions (`1080p`, `720p`, `480p`), and cleans up the headless session automatically.

### 2. Link Collector Drawer (`Ctrl+Shift+L`)
- Lightweight JDownloader-style **Link Collector** accessible from the TopBar (with live badge counter) or `Ctrl+Shift+L`.
- Automatically collects and deduplicates copied links in the background (toggleable), classifies videos, audio, playlists, magnets, and files, supports bulk pasting 50+ URLs at once, inline filename editing, category filtering, destination folder selection, and 1-click **Queue** or **Download All**.

### 3. Built-In FFmpeg Converter & Smart Compressor
- Open **Convert / Compress...** from the action menu on any completed download:
  - **Extract Audio**: MP3 320k, M4A AAC 256k, Lossless FLAC, WAV PCM
  - **Convert Video**: Universal MP4 (H.264 + AAC faststart), WebM (VP9 + Opus), Lossless MKV Remux
  - **Smart Target-Size Compression**: Auto-calculates exact video bitrate to fit **Discord Mini (≤ 8 MB)**, **Discord / Email (≤ 25 MB)**, or **WhatsApp / Share (≤ 50 MB)**
  - **Optional Trim Clip** (`Start` → `End` timestamps) with live FFmpeg progress bar and 1-click **Open Output** / **Show in Folder**.

## Verification
- Browser Extension (`v3.0.0`): Typecheck, unit tests, and Chrome Web Store / Firefox AMO store zips passing.
- Frontend: `tsc --noEmit`, Vite production build, and all Vitest tests (including `collectorStore` tests) passing.
- Rust Backend: All release unit tests (including new CDP sniffer & FFmpeg converter tests) passing.
