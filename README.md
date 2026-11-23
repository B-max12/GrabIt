<div align="center">
  <img src="https://github.com/B-max12/GrabIt/blob/9ca471d7cc69df8ec1832cde9c3fb742f99a28eb/images/GrabIt.png" alt="Grabit Logo" width="128" height="128" />
  <h1>Grabit</h1>
  <p><strong>Downloads, refined. Modern, local-first download manager.</strong></p>
  <p>Engineered with Tauri 2, React, TypeScript, and high-performance Rust.</p>
  <p>
    <a href="https://github.com/B-max12/GrabIt">GitHub</a> •
    <a href="https://aurlabs.online/">Documentation</a> •
    <a href="https://github.com/B-max12/GrabIt/issues">Report Issue</a>
  </p>
</div>

---

## ✦ Core Philosophy

- **Zero Telemetry Guarantee**: No tracking, no phone-home pings, no analytics, no external third-party calls. Ever.
- **Local-First Reliability**: Complete offline-first state persistence in SQLite with Write-Ahead Logging (WAL) and strict ACID durability.
- **Ultra-Fast Multi-Chunk Engine**: Multi-connection parallel chunk downloading, adaptive work-stealing, and IDM-style fragment acceleration.
- **Universal 1,800+ Site Support**: Deep media extraction for YouTube, TikTok, Reddit, Vimeo, Scribd, GitHub, Google Drive, HuggingFace, and hundreds more.
- **Refined Aesthetics**: Thoughtful dark-first UI crafted with custom HSL design tokens, micro-interactions, responsive typography, and curated palettes (*Aureate, Celadon, Fjord, Dusk*).

---

## ✦ Features

- **Multi-Part & Resumable Downloads**: Chunk-based streaming with automatic HTTP range resume and atomic finalization.
- **Dynamic Bandwidth Limiter**: Throttling controls that keep your network responsive during heavy downloads.
- **Intelligent Category Organization**: Automatic detection and destination routing for Archives, Audio, Documents, Images, Software, and Video.
- **Checksum Verification**: On-the-fly and post-download hash validation (SHA-256, SHA-1, MD5) with visual status indicators.
- **Command Palette & Keyboard First**: Global hotkey navigation (`Ctrl+K` / `Cmd+K`, `Ctrl+N` / `Cmd+N`, `Space`, `Delete`, `?`).
- **Configurable App Shell**: Customizable sidebar collapse, compact density, proxy support (HTTP & SOCKS5), custom user agents, and exportable JSON settings.

---

## ✦ Architecture

```text
Aurelis/
├── src/                          # Frontend Application
│   ├── components/               # Atomic UI components, domain cards & dialogs
│   │   ├── common/               # App layout, header, metric cards, command palette
│   │   ├── dialogs/              # Add download modal, confirmation dialogs
│   │   ├── downloads/            # Download rows, cards, badges, progress bars
│   │   └── ui/                   # Accessible shadcn-style primitives
│   ├── hooks/                    # Custom hooks (downloads, queue, settings, theme)
│   ├── pages/                    # Overview, Downloads, Queue, Completed, Failed, Settings, Stats
│   ├── services/                 # Tauri IPC invocations, web fallback, settings persistence
│   ├── stores/                   # Reactive state stores (Zustand)
│   ├── styles/                   # Design tokens (tokens.css) & global utilities (globals.css)
│   └── utils/                    # Validators, byte & speed formatters
├── src-tauri/                    # Rust Desktop Core
│   ├── migrations/               # Versioned SQLite migrations (001_initial, 002_indexes, 003_settings)
│   ├── src/
│   │   ├── commands/             # Typed Tauri 2 IPC commands (downloads, settings, system)
│   │   ├── database/             # SQLite connection pool (WAL), models, repository
│   │   ├── downloader/           # Streaming download engine, progress tracking, task manager
│   │   ├── errors/               # Domain errors & normalized error codes
│   │   ├── filesystem/           # Path sanitization, atomic .part file handling, disk checks
│   │   ├── network/              # Range requests, proxy configuration, URL validation
│   │   ├── settings/             # Settings manager & schema synchronization
│   │   └── lib.rs                # App entrypoint and IPC handler registry
└── public/icons/                 # Official light & dark brand assets
```

---

## ✦ Getting Started

### Prerequisites

- **Node.js**: >= 20
- **pnpm**: >= 9
- **Rust**: >= 1.77 (`rustup`)
- **Platform Dependencies**: Standard Tauri 2 dependencies (`libwebkit2gtk-4.1-dev`, `build-essential`, `curl`, `wget`, `file`, `libxdo-dev`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev` on Linux)

### Installation

```bash
# Clone and enter the repository
cd Aurelis

# Install Node dependencies
pnpm install

# Run frontend preview dev server
pnpm dev

# Run unit tests
pnpm test

# Build production bundle
pnpm build
```

### Desktop Application

```bash
# Run full desktop app in development
pnpm tauri dev

# Run Rust engine tests
cd src-tauri && cargo test
```

---

## ✦ Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+N` / `Cmd+N` | Open Add Download Dialog |
| `Ctrl+K` / `Cmd+K` | Open Command Palette / Quick Search |
| `Space` | Pause or Resume Selected Download |
| `Delete` / `Backspace` | Remove Selected Download |
| `Ctrl+,` / `Cmd+,` | Navigate to Settings |
| `?` | Show Keyboard Shortcuts Help |

---

## ✦ Documentation & Guides

- [System Architecture](docs/ARCHITECTURE.md) — Comprehensive technical design of the Rust engine, chunk streaming, and SQLite storage.
- [User Guide](docs/USER_GUIDE.md) — Walkthrough on managing downloads, scheduling queues, and stream quality extraction.
- [Browser Extension Guide](docs/EXTENSION_GUIDE.md) — Integration instructions for Chrome, Edge, and Firefox.
- [Privacy Policy](PRIVACY.md) — Complete details on our local-first, zero-telemetry architecture.

---

## ✦ Privacy Pledge

Aurelis is engineered with zero telemetry.
- No network requests are made other than the URLs you explicitly download.
- All download metadata, history, and preferences remain local in your SQLite database.
- Settings exports and imports are plain JSON files stored on your local drive.
- Full details available in [PRIVACY.md](PRIVACY.md).

---

## ✦ License & Repository

- **Repository**: [https://github.com/B-max12/Aurelis](https://github.com/B-max12/Aurelis)
- **License**: MIT License. See [LICENSE](LICENSE) for details. © 2026 B-max12 and Aurelis Contributors.
