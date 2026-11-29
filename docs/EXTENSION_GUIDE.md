# Grabit Browser Extension Guide

**Repository:** [https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)

The Grabit Browser Extension lets you detect streaming media, capture video links, and send downloads to Grabit with a single click.

---

## 1. How It Works

- **Native Messaging Host:** Grabit registers a secure native messaging manifest on your operating system.
- **Direct IPC:** When you click "Download with Grabit" or right-click any link/video, the extension forwards the target URL to the desktop app via `stdin`/`stdout`.
- **Zero Cloud Intermediaries:** Everything is transferred locally between Chrome and the Grabit desktop daemon.

---

## 2. Installation & Connecting

1. Open Grabit Settings (`Settings → Browser Integration`).
2. Click **Connect Browser** next to Google Chrome, Microsoft Edge, or Mozilla Firefox.
3. In your browser's extension manager (`chrome://extensions`), enable Developer Mode and click **Load unpacked**.
4. Select the `browser-extension/dist` directory from the Grabit folder.
5. Click the extension puzzle icon in your browser toolbar:
   - Status will show `• Connected · Grabit 1.0.0`.
   - On any video page (such as YouTube, Vimeo, Twitch), click the extension icon to see detected media and click **Download with Grabit**.
