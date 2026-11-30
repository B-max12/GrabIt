# Grabit v2.9.0

Pro media extraction upgrade: 1-click browser cookie sync, self-healing `yt-dlp` auto-update on anti-bot/403 errors, SponsorBlock & metadata/chapter embedding, multi-URL batch & channel downloading with archive deduplication, and complete Chrome Web Store / Firefox AMO submission packages.

## What's New in v2.9.0

### 1-Click Browser Cookie Sync (`yt-dlp`)
- Added **Browser Cookie Sync** in **Settings → Media Engine** (`Chrome`, `Brave`, `Firefox`, `Edge`, `Chromium`) to unlock private, age-restricted, Instagram, TikTok, and logged-in videos across 1,800+ sites.
- Includes automatic Pass 2 recovery: if a browser cookie database is locked or unavailable, Grabit retries cleanly without failing the download.

### Self-Healing `yt-dlp` Auto-Update on Extractor Errors
- Added **Auto-Update yt-dlp on Extractor Error** (enabled by default): if YouTube or another site triggers an extractor/anti-bot/HTTP 403/SABR error, Grabit automatically updates its managed `yt-dlp` binary and retries once.

### Pro Media Controls
- **SponsorBlock**: Automatically cut sponsor & self-promo segments from YouTube videos (`--sponsorblock-remove sponsor,selfpromo,interaction`).
- **Embed Metadata & Chapters**: Automatically embeds title, artist, album tags, and chapter markers (`--embed-metadata --embed-chapters`) alongside cover art/thumbnails and subtitles.

### Multi-URL Batch, Channel & Duplicate Archive Support
- Paste multiple URLs at once in **Add Download** to reveal a 1-click **Queue All (N)** batch bar.
- Added YouTube Channel (`/@handle`, `/channel/`, `/c/`, `/user/`) and TikTok profile detection in the Playlist/Batch downloader.
- Added **Skip Already Downloaded Videos (Archive)** (`--download-archive`) so re-running playlists or channels only grabs new uploads.

### Chrome Web Store & Firefox AMO Store Packages
- Updated extension to `v2.9.0` and generated ready-to-upload store packages (`grabit-chrome-webstore-v2.9.0.zip`, `grabit-firefox-amo-v2.9.0.zip`, and `grabit-firefox-amo-source-v2.9.0.zip`).
