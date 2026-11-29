# Publishing the Grabit Browser Extension (Chrome Web Store & Firefox Add-ons)

Grabit includes a dedicated store-packaging pipeline that strips development-only manifest keys and outputs store-compliant archives.

## 1. Build Store-Ready Packages

```bash
pnpm --dir browser-extension package:stores
```

This generates:
- `browser-extension/dist-store/grabit-chrome-webstore-v2.8.0.zip` (Chrome Web Store / Edge Add-ons — `key` field automatically stripped)
- `browser-extension/dist-store/grabit-firefox-amo-v2.8.0.zip` (Mozilla Add-ons — includes `gecko.id` and `data_collection_permissions: { required: ["none"] }`)

## 2. Store Listing Copy

- **Name**: `Grabit`
- **Short Summary**: `Downloads, refined. Auto-catch downloads, universal HLS/DASH stream sniffer & 1,800+ sites with Grabit.`
- **Category**: Productivity / Tools
- **Homepage**: `https://aurlabs.online/`
- **Support / Issues**: `https://github.com/B-max12/GrabIt/issues`
- **Privacy Policy URL**: `https://github.com/B-max12/GrabIt/blob/main/PRIVACY.md`

## 3. Permission Justifications (Copy-Paste for Store Review)

| Permission | Justification |
| --- | --- |
| `nativeMessaging` | Communicates strictly with the local Grabit desktop application on the user's machine to hand off downloads and query active transfer status. |
| `downloads` | Intercepts browser file downloads when the user enables Auto-Catch and hands them off to the local Grabit desktop engine. Never cancels a download unless Grabit Desktop is running and confirms receipt. |
| `webRequest` | Passively inspects response headers (read-only, non-blocking) to detect HLS (`.m3u8`), DASH (`.mpd`), and direct video/audio streams for the floating Grab Bar and popup. |
| `cookies` | Reads session cookies only when the user explicitly triggers a download so Grabit Desktop can download authenticated/private files on the user's own machine. Never sent to any third-party server. |
| `contextMenus` | Adds "Download with Grabit" and "Download Media with Grabit" right-click menu entries. |
| `storage` | Persists local user preferences (auto-catch toggle, minimum file size threshold, per-tab stream cache). |
| `activeTab` | Reads the active tab's URL and title when the user clicks the extension icon or triggers a download. |
| `alarms` | Sends a lightweight local heartbeat ping to `127.0.0.1:49876` every 30 seconds to keep the connection status indicator accurate. |
| `<all_urls>` | Required so the universal stream sniffer, floating Grab Bar, and download auto-catch work on any website the user visits. Zero data leaves the user's machine. |

## 4. Chrome Web Store Submission Steps

1. Open [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
2. Upload `browser-extension/dist-store/grabit-chrome-webstore-v2.8.0.zip`.
3. Paste the privacy justifications above and select **"This extension does not collect or use user data"**.
4. Upload screenshots from `docs/media/` (`overview.png`, `downloads.png`, `extension-setup.png`).
5. Submit for review. Once approved, copy your permanent Chrome Web Store Extension ID into `src-tauri/src/browser/authentication.rs` if it differs from the dev key ID.

## 5. Firefox Add-ons (AMO) Submission Steps

1. Open [Firefox Add-on Developer Hub](https://addons.mozilla.org/developers/).
2. Upload `browser-extension/dist-store/grabit-firefox-amo-v2.8.0.zip`.
3. When prompted for source code (because `esbuild` bundles TypeScript), upload a clean zip of `browser-extension/` (excluding `node_modules` and `dist*`) with build instructions: `pnpm install && pnpm build:firefox`.
4. Confirm `data_collection_permissions` is set to `none` and submit.
