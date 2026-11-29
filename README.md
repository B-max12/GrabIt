<div align="center">
  <img src="public/icons/grabit-logo.png" alt="Grabit Logo" width="128" height="128" />
  <h1>Grabit</h1>
  <p><strong>Downloads, refined. Modern, IDM-grade, local-first download manager.</strong></p>
  <p>Engineered with Tauri 2, React, TypeScript, and high-performance Rust.</p>
  <p>
    <a href="https://github.com/B-max12/GrabIt/releases/latest">
      <img src="https://img.shields.io/badge/release-v2.7.1-22d3ee?style=for-the-badge" alt="Release v2.7.1" />
    </a>
    <img src="https://img.shields.io/badge/Tauri%202-Rust-f97316?style=for-the-badge" alt="Tauri 2 + Rust" />
    <img src="https://img.shields.io/badge/Telemetry-Zero-10b981?style=for-the-badge" alt="Zero Telemetry" />
    <img src="https://img.shields.io/badge/License-MIT-3b82f6?style=for-the-badge" alt="MIT License" />
  </p>
  <p>
    <a href="https://github.com/B-max12/GrabIt/releases/latest">Download Latest</a> •
    <a href="https://aurlabs.online/">Documentation</a> •
    <a href="https://github.com/B-max12/GrabIt/issues">Report Issue</a>
  </p>
</div>

---

## Demo & Walkthrough

<div align="center">
  <a href="docs/media/grabit-demo.mp4">
    <img src="docs/media/grabit-demo.gif" alt="Grabit v2.7.1 Showcase Demo" width="100%" />
  </a>
  <p><em>Click the preview above or open <a href="docs/media/grabit-demo.mp4">grabit-demo.mp4</a> to watch the full 1280×800 HD demo video.</em></p>
</div>

---

## Screenshots

| Overview Dashboard | High-Speed Downloads |
| :---: | :---: |
| ![Grabit Overview](docs/media/overview.png) | ![Grabit Downloads](docs/media/downloads.png) |

| Zero-Config Browser Extension Setup | Settings & Real-Time Browser Detection |
| :---: | :---: |
| ![Grabit Extension Setup](docs/media/extension-setup.png) | ![Grabit Settings](docs/media/settings.png) |

| Transfer Analytics & Statistics | About & Privacy Promise |
| :---: | :---: |
| ![Grabit Statistics](docs/media/statistics.png) | ![Grabit About](docs/media/about.png) |

---

## Core Philosophy & Highlights

- **Zero Telemetry Guarantee**: No tracking, no analytics, no accounts, no cloud sync. Everything stays in your local SQLite database (`grabit.db`).
- **IDM-Grade 16x–32x Turbo Chunk Engine**:
  - Multi-connection parallel downloading kicking in at **256 KB** with **512 KB dynamic straggler work-stealing**.
  - **256 KB buffered write coalescing** cuts disk syscalls and lock contention by ~40x–60x.
  - **Self-healing per-chunk workers** retry transient drops/HTTP 429/5xx from the exact byte written and fall back cleanly to buffered single-stream when servers reject parallel ranges.
- **Native 16-Connection HLS (`.m3u8`) Engine**: Downloads up to 16 segments in parallel with in-memory **AES-128 CBC decryption**, `#EXT-X-MAP` init handling, and `ffmpeg` remuxing.
- **Universal 1,800+ Site Media & Playlist Engine**:
  - Deep media extraction for YouTube, Vimeo, TikTok, Reddit, SoundCloud, GitHub, Google Drive, Dropbox, OneDrive, HuggingFace, Pixeldrain, Gofile, Scribd, and 1,800+ more sites.
  - **Self-healing multi-pass extraction**: automatically recovers from YouTube subtitle HTTP 429 limits and auth checks (`youtubetab:skip=authcheck`), enforces audio-only extraction for `.mp3`/`.m4a`/`.flac`, and includes a **Video/Audio Clip Trimmer** + **Pro Playlist Picker** (search, range `1-10`, `4K`/`1440p`/`1080p`/`MP3` presets, subfolders).
- **Zero-Config Companion Browser Extension**:
  - Automatic localhost loopback bridge (`http://127.0.0.1:49876`) + Native Messaging backup — works seamlessly across **Google Chrome (native & Flatpak), Brave / Brave Nightly, Chromium, Microsoft Edge, and Firefox**.
  - Real-time OS browser detection in **Settings > Browser** with visible extension files at `~/Downloads/GrabitExtension/chrome` and interactive 1-click setup page.
  - Auto-catch browser downloads (`Alt+Click` bypass), automatic Cookie/Referer/User-Agent forwarding, cross-iframe `.m3u8`/`.mpd`/video sniffer, floating video Grab-Bar, and live popup queue controls.

---

## Quick Install

### From GitHub Releases
Download the latest release assets from **[Releases](https://github.com/B-max12/GrabIt/releases/latest)**:
- **Linux (`x86_64`)**: Extract `grabit-v2.7.1-linux-x86_64.tar.gz` and run `./install-linux.sh` (or copy `grabit` and `grabit-host` to `~/.local/bin/`).
- **Browser Extension**: Unpacked automatically to `~/Downloads/GrabitExtension/chrome` (and `firefox`) on first launch, or download `grabit-extension-v2.7.1-chrome.zip` / `grabit-extension-v2.7.1-firefox.xpi` from the release page.

---

## Building from Source

### Prerequisites
- **Node.js** >= 20 & **pnpm** >= 9
- **Rust** >= 1.77 (`rustup`)
- **Linux Tauri 2 deps**: `libwebkit2gtk-4.1-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`

### Build Commands

```bash
# Clone the repository
git clone https://github.com/B-max12/GrabIt.git
cd GrabIt

# 1. Install dependencies & build browser extensions
pnpm install
cd browser-extension && node build.mjs && cd ..

# 2. Run tests & build frontend
pnpm test
pnpm build

# 3. Run Rust tests & build release binaries
cargo test --release --manifest-path src-tauri/Cargo.toml
pnpm prepare:host
cargo build --release --manifest-path src-tauri/Cargo.toml --bin grabit

# 4. Install on Linux
./scripts/install-linux.sh
```

---

## Architecture

```text
GrabIt/
├── src/                    # React 18 + TypeScript + Tailwind UI
├── browser-extension/      # MV3 Chrome/Brave/Edge & Firefox Companion Extension
├── src-tauri/              # Rust Core (Tauri 2, ChunkEngine, HLS, yt-dlp, SQLite WAL)
├── docs/                   # Guides, Architecture & Media Assets
└── scripts/                # Host staging & Linux installation scripts
```

---

## License

Released under the **MIT License**. See [LICENSE](LICENSE) and [PRIVACY.md](PRIVACY.md).
