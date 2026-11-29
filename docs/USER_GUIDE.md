# Grabit User Guide

**Repository:** [https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)

Welcome to Grabit! This guide covers adding downloads, using the queue, extracting media qualities, and configuring the browser extension.

---

## 1. Adding a Download

1. Click **+ Add Download** in the sidebar or top navigation bar (or press `Ctrl+N`).
2. Paste any file URL, video link, or manifest (e.g., YouTube, Vimeo, direct zip, ISO).
3. Click **Analyze**:
   - For video/audio links: Grabit lists all available qualities (1080p, 720p, 480p, MP3 320k, M4A, Lossless WAV).
   - For direct files: Grabit inspects file size, content-type, and server range support.
4. Select your preferred format, customize the destination folder if needed, and click **Download Now** or **Add to Queue**.

---

## 2. Managing the Queue & Concurrency

- **Queue Scheduling:** Set maximum concurrent downloads in `Settings → Transfer` (e.g. 3 active downloads at a time).
- **Priorities:** In the Queue tab, adjust priorities or drag items to reorganize the download sequence.
- **Start / Pause:** Start or pause the entire queue with a single click.

---

## 3. Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + K` | Focus Global Search |
| `Ctrl + N` | Open Add Download Dialog |
| `Ctrl + ,` | Open Settings |
| `Space` | Pause / Resume selected item |
| `Delete` | Remove item from list |

---

## 4. Browser Integration

Connect your Chrome, Edge, or Firefox browser to automatically capture download links and video streams with one click. See [Extension Guide](./EXTENSION_GUIDE.md) for step-by-step setup.
