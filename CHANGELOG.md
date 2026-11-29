# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.5.0] - 2026-11-29

### Fixed & Improved
- Complete **Grabit** rebranding across frontend, Rust backend (`grabit`, `grabit-host`, `app.grabit.desktop`, `grabit.db`), browser extension, and packaging.
- Real-time OS browser detection (`Settings -> Browser` shows only browsers actually installed on this computer with live extension connection status).
- Visible, Flatpak-friendly extension extraction to `~/Downloads/GrabitExtension/` plus interactive setup page (`http://127.0.0.1:49876/setup`) launched directly in the chosen browser alongside the file manager folder.
- Dynamic live app version in sidebar footer and real disk free space reporting in the status bar.

## [1.0.0] - 2026-09-27

### Added
- **Phase 1: Foundation & Application Shell**:
  - Full modern toolchain setup (Tauri 2 + React 18 + TypeScript + Vite + Tailwind CSS).
  - Design token system (`tokens.css`, `globals.css`) with light & dark themes and 4 accent palettes (*Aureate, Celadon, Fjord, Dusk*).
  - App shell with responsive sidebar, top bar with breadcrumbs and speed summary, status bar with storage indicators.
  - Complete route structure: Overview, Downloads, Queue, Completed, Failed, Categories, Statistics, Settings, and About.
  - Command palette (`Ctrl+K` / `Cmd+K`) and global keyboard shortcuts.
  - Official brand identity integration with scalable SVG and multi-resolution PNG/ICO app icons.
- **Phase 2: Persistence & Settings**:
  - Versioned SQLite migrations (001 initial schema, 002 performance indexes, 003 default settings snapshot).
  - Repository layer with connection pooling, WAL mode, foreign key enforcement, and query helpers.
  - Typed settings manager with in-memory caching, atomic serialization, JSON export/import, and factory reset.
  - Guaranteed zero-telemetry policy enforced at database and application levels.
- **Phase 3: Download Engine**:
  - Resumable streaming HTTP range downloader with `.grabit.part` staging.
  - Concurrency management with token-based semaphore scheduling.
  - Checksum computation and verification engine supporting SHA-256, SHA-1, and MD5.
  - Dynamic bandwidth throttler and speed tracker.
  - System commands for disk space checks and native file/folder opening.
