# Grabit Architecture & Technical Design

**Repository:** [https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)

Grabit is built on a modern hybrid architecture combining **Rust** for kernel-level speed and persistence, **Tauri v2** for secure IPC, **React 18 + Vite** for a responsive UI, and **Python yt-dlp** for media extraction.

```
┌────────────────────────────────────────────────────────┐
│                   React 18 + Vite UI                   │
│   (Zustand Stores, Lucide Icons, Modern Dark/Gold)     │
└───────────────────────────▲────────────────────────────┘
                            │ Tauri IPC (Commands & Events)
┌───────────────────────────▼────────────────────────────┐
│                    Rust Core (Tauri 2)                 │
│  ├── Multi-Part Downloader Engine (Tokio async)        │
│  ├── Dynamic Chunk Range Allocator & Preallocation     │
│  ├── Atomic File Writes & Stream Defragmentation       │
│  ├── SQLite Persistence Layer (sqlx / WAL mode)       │
│  ├── Native Messaging Host (stdin/stdout IPC)          │
│  └── Stream Resolver Pipeline                          │
│        ├── Direct HTTP/HTTPS Resolver                  │
│        ├── HLS (.m3u8) & DASH (.mpd) Resolvers         │
│        └── Python yt-dlp Media Worker Subprocess       │
└────────────────────────────────────────────────────────┘
```

---

## 1. Rust High-Performance Engine

- **Concurrent Chunk Streaming:** When a target server supports `Accept-Ranges: bytes`, Grabit divides the file into dynamic chunks based on user settings (up to 32 parallel connections). Each chunk is streamed asynchronously using `reqwest` and written concurrently to disk.
- **Sparse File Preallocation:** File sizes are preallocated upfront using POSIX `posix_fallocate` or standard file truncation to avoid disk fragmentation and ensure sufficient drive capacity.
- **Zero Memory Bloat:** Streams buffer directly into chunk file descriptors and merge atomically upon completion. Memory footprint remains below ~60 MB even during gigabit throughput.

---

## 2. Media Extraction Pipeline (yt-dlp Integration)

When downloading from complex platforms like YouTube, Vimeo, Twitch, and TikTok:
- Grabit initiates a specialized `yt-dlp -J --no-playlist` metadata inspection subprocess.
- Available audio/video streams (1080p, 720p, 480p, MP3, M4A, WAV) are parsed into standardized `ResourceFormat` objects.
- At download time, `yt-dlp` acts as the dedicated stream extraction worker while Rust monitors speed, updates progress payloads at 100ms intervals, and records SQLite statistics.

---

## 3. Local Persistence & State

- **Database:** SQLite with Write-Ahead Logging (WAL) enabled for instant writes without locking the UI.
- **Storage Location:** Standard OS application data paths (`app.grabit.desktop/grabit.db`).
- **Telemetry:** None. Everything is local to your machine.
