# Grabit v2.8.0

The full cross-platform & IDM-grade upgrade release: automated multi-OS CI/CD builds, in-app GitHub release updater, universal HLS/DASH stream sniffer with master playlist quality parsing, Windows silent-subprocess hardening, and Chrome Web Store / Firefox AMO store-ready packaging.

## What's New in v2.8.0

### Automated Multi-OS Releases & CI
- Added `.github/workflows/release.yml` to automatically build and publish **Windows (NSIS `.exe` installer, `.msi`, and portable `.zip`)**, **Linux (`.deb`, `.AppImage`, `.tar.gz`)**, **macOS (`.dmg`)**, browser extension packages, and `SHA256SUMS.txt` on every tag push.
- Added `.github/workflows/ci.yml` running frontend, extension, and native Rust tests on both Ubuntu and Windows runners.

### In-App Auto-Updater
- Added a built-in **Check for Updates** command (`check_for_updates`) in **About** that queries GitHub Releases, compares semantic versions, selects the matching OS installer, and lets you download the update directly inside Grabit in 1 click.

### Universal HLS / DASH Stream Sniffer (Extension v2.8.0)
- Upgraded the cross-iframe `webRequest` sniffer to parse `#EXT-X-STREAM-INF` master playlists and surface individual HLS quality variants (`1080p`, `720p`, `480p`, etc.) directly in the floating Grab Bar on any website.
- Captures `Origin` alongside `Referer` and `Cookie` headers for protected streams and filters out DASH/HLS micro-segments and byte-range chunks.
- Always merges live sniffed HLS, DASH, and direct streams into the Grab Bar dropdown for both video and audio players.

### Chrome Web Store & Firefox AMO Store-Ready Packaging
- Added `npm --prefix browser-extension run package:stores` (`build.mjs --store`), which automatically strips the dev-only `key` field for Chrome Web Store and includes Mozilla AMO `data_collection_permissions: { required: ["none"] }`.
- Added [docs/STORE_PUBLISHING.md](docs/STORE_PUBLISHING.md) with store listing copy, permission justifications, and submission steps.

### Windows Hardening
- Applied `CREATE_NO_WINDOW` (`0x08000000`) to all background `yt-dlp`, `ffmpeg`, and `aria2c` spawns on Windows so downloads and media probes never flash console windows.

## Verification
- Browser Extension: Typecheck + 5/5 tests + store zip packaging passing.
- Frontend: `tsc --noEmit` + 82/82 Vitest tests passing.
- Rust Backend: 71/71 release tests passing.
