# Grabit Privacy Policy

**Effective Date:** November 2026  
**Repository:** [https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)

At Grabit, we believe download management should be **private, local-first, and completely under your control**. Grabit is engineered from the ground up with zero telemetry, zero analytics tracking, and no external account requirements.

---

## 1. Principles of Our Privacy Architecture

1. **Local-First Processing:**
   All download state, queue management, chunk verification, speed history, and user settings are stored locally on your device in a local SQLite database (`grabit.db`). No database records or metadata are synchronized to remote servers or third-party cloud services.

2. **Zero Telemetry & Tracking:**
   Grabit does not collect, log, or transmit any analytics, crash reports, behavioral events, hardware telemetry, or usage statistics.

3. **No Account Required:**
   You do not need to register, log in, or provide an email address or credentials to use Grabit.

---

## 2. Browser Extension & Integration

The optional Grabit browser extension (available for Chrome, Brave, Chromium, Edge, and Firefox) communicates directly with the desktop application using local loopback (`http://127.0.0.1:49876`) and OS-level **Native Messaging**:

- **Local Communication Only:** The extension exchanges JSON messages strictly on localhost (`127.0.0.1`) or via standard input/output (`stdin`/`stdout`) with the local `grabit-host` process. Nothing leaves your browser or your computer.
- **Resource Detection:** DOM detection for videos, audio streams, and downloadable files runs strictly on the active tab within the client's browser sandbox.
- **No Browsing History Sent:** The extension only transfers a URL to the desktop application when:
  1. You click the extension popup and grab media,
  2. You right-click a link/media element and select "Download with Grabit", or
  3. You enable Auto-Catch for browser file downloads.
  Your general browsing activity and search history are never collected or transmitted externally.

---

## 3. Network Requests & Third-Party Platforms

When you initiate a download or format probe:

- **Direct Connections:** Grabit connects directly from your computer to the target host to download the requested file or stream manifest (HTTP/HTTPS, HLS, DASH).
- **yt-dlp Media Extractor:** When resolving complex media streams (e.g. YouTube, Vimeo, Soundcloud), Grabit executes the local `yt-dlp` tool on your machine. All connections go directly between `yt-dlp` and the respective media provider.
- **Proxies & Custom Headers:** If configured in Grabit Settings, proxy settings (HTTP, HTTPS, SOCKS5) and custom HTTP headers are applied strictly to outgoing requests according to your preferences.

---

## 4. Local Data Storage & Control

All application data is stored in standard user-accessible directories on your operating system:

- **Linux:** `~/.local/share/app.grabit.desktop/`
- **macOS:** `~/Library/Application Support/app.grabit.desktop/`
- **Windows:** `%APPDATA%\app.grabit.desktop\`

You can clear your download history, reset database statistics, or delete the entire configuration at any time from within Grabit or by deleting the directory.

---

## 5. Open Source & Transparency

Grabit is free and open-source software licensed under the **MIT License**. The complete source code is publicly accessible and auditable at:
**[https://github.com/B-max12/GrabIt](https://github.com/B-max12/GrabIt)**

---

## 6. Questions & Security Disclosures

If you have questions regarding this Privacy Policy or wish to report a security vulnerability, please open an issue or security advisory on GitHub:
**[https://github.com/B-max12/GrabIt/issues](https://github.com/B-max12/GrabIt/issues)**
