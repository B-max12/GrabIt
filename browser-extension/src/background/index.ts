import { ext, storageGet } from "../messaging/webext";
import { bridge } from "../messaging/bridge";

const DETECTION_KEY = "grabit_detections";
const INTERCEPT_COOLDOWN_MS = 5_000;

interface StoredDetection {
  url: string;
  title: string;
  resources: { url: string; kind: string; ext: string; filename: string }[];
  tabId: number;
}

export interface TabStreamEntry {
  url: string;
  kind: "video" | "audio";
  type: "hls" | "dash" | "direct";
  label: string;
  ext: string;
  filename: string;
  sizeBytes?: number;
  frameId: number;
  referrer?: string;
  timestamp: number;
}

const tabDetections = new Map<string, StoredDetection>();
const tabStreams = new Map<number, Map<string, TabStreamEntry>>();
const recentHandedOffUrls = new Map<string, number>();
const bypassUrls = new Map<string, number>();

const INTERCEPT_EXTENSIONS = new Set([
  "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "zst", "tgz",
  "iso", "img", "dmg", "pkg", "exe", "msi", "deb", "rpm", "appimage", "apk",
  "mp4", "mkv", "webm", "mov", "avi", "flv", "wmv",
  "mp3", "flac", "m4a", "aac", "opus", "wav",
  "pdf", "epub", "mobi", "docx", "xlsx", "pptx",
  "torrent",
]);

function markHandedOff(url: string) {
  recentHandedOffUrls.set(url, Date.now());
}

function wasRecentlyHandled(url: string): boolean {
  const now = Date.now();
  const handoff = recentHandedOffUrls.get(url);
  if (handoff && now - handoff < INTERCEPT_COOLDOWN_MS) return true;
  const bypass = bypassUrls.get(url);
  if (bypass && now - bypass < INTERCEPT_COOLDOWN_MS) return true;
  return false;
}

function extractExtension(urlOrPath: string): string {
  try {
    const clean = urlOrPath.split("?")[0].split("#")[0];
    const last = clean.split("/").pop() || "";
    const idx = last.lastIndexOf(".");
    if (idx > 0 && idx < last.length - 1) {
      return last.slice(idx + 1).toLowerCase();
    }
  } catch {
    /* ignore */
  }
  return "";
}

function cleanNameFromUrl(rawUrl: string, fallback: string): string {
  try {
    const u = new URL(rawUrl);
    const seg = u.pathname.split("/").filter(Boolean).pop();
    if (seg) {
      return decodeURIComponent(seg)
        .replace(/[|\\/?%*:|"<>_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim() || fallback;
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

function isLocalUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]";
  } catch {
    return false;
  }
}

async function gatherHeaders(targetUrl: string, referrer?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (typeof navigator !== "undefined" && navigator.userAgent) {
    headers["User-Agent"] = navigator.userAgent;
  }
  if (referrer && /^https?:\/\//i.test(referrer)) {
    headers["Referer"] = referrer;
    try {
      headers["Origin"] = new URL(referrer).origin;
    } catch {
      /* ignore */
    }
  }
  try {
    if (ext.cookies && /^https?:\/\//i.test(targetUrl)) {
      const cookies = await new Promise<chrome.cookies.Cookie[]>((resolve) => {
        try {
          ext.cookies.getAll({ url: targetUrl }, (list) => {
            void chrome.runtime.lastError;
            resolve(Array.isArray(list) ? list : []);
          });
        } catch {
          resolve([]);
        }
      });
      if (cookies.length > 0) {
        headers["Cookie"] = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
      }
    }
  } catch {
    /* cookies API optional */
  }
  return headers;
}

function storeDetection(item: StoredDetection): Promise<void> {
  tabDetections.set(String(item.tabId), item);
  return new Promise((resolve) => {
    try {
      const storageArea = chrome.storage.session ?? chrome.storage.local;
      storageArea.get([DETECTION_KEY], (result) => {
        void chrome.runtime.lastError;
        const store = ((result as Record<string, unknown>)[DETECTION_KEY] ?? {}) as Record<
          string,
          StoredDetection
        >;
        store[String(item.tabId)] = item;
        storageArea.set({ [DETECTION_KEY]: store }, () => resolve());
      });
    } catch {
      resolve();
    }
  });
}

function getDetection(tabId: number): Promise<StoredDetection | null> {
  const inMemory = tabDetections.get(String(tabId));
  if (inMemory) {
    return Promise.resolve(inMemory);
  }
  return new Promise((resolve) => {
    try {
      const storageArea = chrome.storage.session ?? chrome.storage.local;
      storageArea.get([DETECTION_KEY], (result) => {
        void chrome.runtime.lastError;
        const store = (result as Record<string, unknown>)[DETECTION_KEY] as
          | Record<string, StoredDetection>
          | undefined;
        resolve(store?.[String(tabId)] ?? null);
      });
    } catch {
      resolve(null);
    }
  });
}

function updateBadge(tabId: number) {
  if (tabId < 0 || !ext.action?.setBadgeText) return;
  const count = tabStreams.get(tabId)?.size ?? 0;
  try {
    void ext.action.setBadgeBackgroundColor({ tabId, color: "#06b6d4" });
    void ext.action.setBadgeText({
      tabId,
      text: count > 0 ? (count > 99 ? "99+" : String(count)) : "",
    });
  } catch {
    /* ignore */
  }
}

const parsedHlsMasters = new Set<string>();

function addCapturedTabStream(tabId: number, entry: TabStreamEntry) {
  if (tabId < 0) return;
  let map = tabStreams.get(tabId);
  if (!map) {
    map = new Map<string, TabStreamEntry>();
    tabStreams.set(tabId, map);
  }
  if (!map.has(entry.url) && map.size >= 40) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(entry.url, entry);
  updateBadge(tabId);
  try {
    ext.tabs?.sendMessage?.(tabId, { type: "ext.streamDetected", count: map.size, stream: entry }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    /* content script may not be ready */
  }
}

async function parseHlsMasterVariants(
  tabId: number,
  masterUrl: string,
  frameId: number,
  referrer?: string
): Promise<void> {
  if (parsedHlsMasters.has(masterUrl)) return;
  parsedHlsMasters.add(masterUrl);
  if (parsedHlsMasters.size > 200) parsedHlsMasters.clear();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(masterUrl, { signal: controller.signal, credentials: "include" });
    clearTimeout(timer);
    if (!res.ok) return;
    const text = await res.text();
    if (!text.includes("#EXT-X-STREAM-INF")) return;

    const lines = text.split(/\r?\n/);
    const variants: Array<{ url: string; height: number; bandwidth: number; label: string }> = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith("#EXT-X-STREAM-INF:")) continue;
      let nextUri = "";
      for (let j = i + 1; j < lines.length; j++) {
        const candidate = lines[j].trim();
        if (candidate && !candidate.startsWith("#")) {
          nextUri = candidate;
          break;
        }
      }
      if (!nextUri) continue;
      let resolvedUrl: string;
      try {
        resolvedUrl = new URL(nextUri, masterUrl).href;
      } catch {
        continue;
      }
      const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/i);
      const bwMatch = line.match(/BANDWIDTH=(\d+)/i);
      const height = resMatch ? parseInt(resMatch[2], 10) : 0;
      const bandwidth = bwMatch ? parseInt(bwMatch[1], 10) : 0;
      const qualityTag = height > 0 ? `${height}p` : bandwidth > 0 ? `${Math.round(bandwidth / 1000)}k` : "Stream";
      variants.push({
        url: resolvedUrl,
        height,
        bandwidth,
        label: `HLS ${qualityTag}`,
      });
    }

    variants.sort((a, b) => (b.height - a.height) || (b.bandwidth - a.bandwidth));
    for (const v of variants.slice(0, 4)) {
      addCapturedTabStream(tabId, {
        url: v.url,
        kind: "video",
        type: "hls",
        label: v.label,
        ext: "mp4",
        filename: cleanNameFromUrl(v.url, `Video ${v.label}.mp4`),
        frameId,
        referrer,
        timestamp: Date.now(),
      });
    }
  } catch {
    /* ignore CORS or transient fetch errors on master playlist */
  }
}

// 1. Setup context menus + heartbeat alarm
function ensureMenusAndHeartbeat() {
  try {
    ext.contextMenus.removeAll(() => {
      void chrome.runtime.lastError;
      ext.contextMenus.create({
        id: "grabit-download-link",
        title: "Download with Grabit",
        contexts: ["link"],
      });
      ext.contextMenus.create({
        id: "grabit-download-media",
        title: "Download Media with Grabit",
        contexts: ["video", "audio", "image"],
      });
    });
  } catch {
    /* ignore */
  }

  try {
    ext.alarms?.create("grabit-heartbeat", { periodInMinutes: 0.5 });
  } catch {
    /* ignore */
  }
  void bridge.ping();
}

ext.runtime.onInstalled.addListener(() => ensureMenusAndHeartbeat());
ext.runtime.onStartup?.addListener(() => ensureMenusAndHeartbeat());
ext.alarms?.onAlarm.addListener((alarm) => {
  if (alarm.name === "grabit-heartbeat") {
    void bridge.ping();
  }
});
// Ping immediately when service worker wakes
void bridge.ping();

ext.contextMenus.onClicked.addListener((info, tab) => {
  const targetUrl = info.linkUrl || info.srcUrl;
  if (!targetUrl) return;
  markHandedOff(targetUrl);
  void (async () => {
    const headers = await gatherHeaders(targetUrl, info.pageUrl || tab?.url);
    const res = await bridge.download({ url: targetUrl, headers, autoStart: true });
    if (!res.ok) {
      console.warn("[grabit] download request failed", res.message);
    }
  })();
});

// 2. IDM-Style Browser Download Auto-Takeover
if (ext.downloads?.onCreated) {
  ext.downloads.onCreated.addListener((item) => {
    const targetUrl = item.finalUrl || item.url;
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl) || isLocalUrl(targetUrl)) return;
    if (wasRecentlyHandled(targetUrl)) return;

    void (async () => {
      const prefs = await storageGet<{ autoIntercept: boolean; minSizeMb: number }>(
        { autoIntercept: true, minSizeMb: 1 },
        "local"
      );
      if (!prefs.autoIntercept) return;

      const extFromUrl = extractExtension(targetUrl);
      const extFromName = extractExtension(item.filename || "");
      const extMatch = INTERCEPT_EXTENSIONS.has(extFromUrl) || INTERCEPT_EXTENSIONS.has(extFromName);
      const thresholdBytes = Math.max(0.1, prefs.minSizeMb || 1) * 1024 * 1024;
      const sizeMatch = item.totalBytes > 0 && item.totalBytes >= thresholdBytes;

      if (!extMatch && !sizeMatch) return;

      const isAlive = await bridge.ping();
      if (!isAlive) return; // Never cancel browser download if Grabit desktop isn't running!

      markHandedOff(targetUrl);
      const headers = await gatherHeaders(targetUrl, item.referrer);
      const chosenName = item.filename
        ? item.filename.split(/[\\/]/).pop() || undefined
        : undefined;

      const res = await bridge.download({
        url: targetUrl,
        filename: chosenName,
        headers,
        autoStart: true,
      });

      if (res.ok) {
        try {
          chrome.downloads.cancel(item.id, () => {
            void chrome.runtime.lastError;
            chrome.downloads.erase({ id: item.id }, () => {
              void chrome.runtime.lastError;
            });
          });
        } catch {
          /* ignore */
        }
      }
    })();
  });
}

// 3. Cross-Iframe Deep Network Stream Sniffer (webRequest)
if (ext.webRequest?.onHeadersReceived) {
  ext.webRequest.onHeadersReceived.addListener(
    (details) => {
      if (details.tabId < 0) return;
      const url = details.url;
      if (!url || !/^https?:\/\//i.test(url) || isLocalUrl(url)) return;

      const lowerUrl = url.toLowerCase().split("?")[0];
      const lowerFullUrl = url.toLowerCase();
      // Skip HLS/DASH micro-segments & byte-range chunks
      if (/\.(ts|m4s|vtt|key|srt|cmfv|cmfa)$/i.test(lowerUrl)) return;
      if (/[?&](range|sq|seg|chunk)=/i.test(lowerFullUrl) && !lowerUrl.endsWith(".m3u8") && !lowerUrl.endsWith(".mpd")) return;
      if (/\/(seg|chunk|fragment|init)[-_]?\d*\.(mp4|m4a|webm)$/i.test(lowerUrl)) return;

      let contentType = "";
      let contentLength = 0;
      for (const h of details.responseHeaders || []) {
        const name = h.name.toLowerCase();
        if (name === "content-type" && h.value) {
          contentType = h.value.toLowerCase();
        } else if (name === "content-length" && h.value) {
          const parsed = parseInt(h.value, 10);
          if (!Number.isNaN(parsed)) contentLength = parsed;
        }
      }

      let type: TabStreamEntry["type"] | null = null;
      let kind: TabStreamEntry["kind"] = "video";
      let label = "Media Stream";
      let fileExt = "mp4";

      if (lowerUrl.endsWith(".m3u8") || contentType.includes("mpegurl")) {
        type = "hls";
        label = "HLS Stream (.m3u8)";
        fileExt = "mp4";
      } else if (lowerUrl.endsWith(".mpd") || contentType.includes("dash+xml")) {
        type = "dash";
        label = "DASH Stream (.mpd)";
        fileExt = "mp4";
      } else if (
        contentType.startsWith("video/") ||
        /\.(mp4|webm|mkv|mov)$/i.test(lowerUrl)
      ) {
        if (contentLength > 0 && contentLength < 350_000) return;
        if (contentLength === 0 && !/\.(mp4|webm|mkv|mov)$/i.test(lowerUrl)) return;
        type = "direct";
        fileExt = extractExtension(url) || contentType.split("/")[1]?.split(";")[0] || "mp4";
        label = `Video (${fileExt.toUpperCase()})`;
      } else if (
        contentType.startsWith("audio/") ||
        /\.(mp3|m4a|flac|opus|wav|aac|ogg)$/i.test(lowerUrl)
      ) {
        if (lowerUrl.includes("youtube.com/s/") || lowerUrl.includes("/search/audio/")) return;
        if (contentLength > 0 && contentLength < 150_000) return;
        type = "direct";
        kind = "audio";
        fileExt = extractExtension(url) || "mp3";
        label = `Audio (${fileExt.toUpperCase()})`;
      }

      if (!type) return;

      const meta = details as unknown as { initiator?: string; documentUrl?: string };
      const referrer = meta.documentUrl || meta.initiator;
      addCapturedTabStream(details.tabId, {
        url,
        kind,
        type,
        label,
        ext: fileExt,
        filename: cleanNameFromUrl(url, `Stream ${Date.now()}.${fileExt}`),
        sizeBytes: contentLength > 0 ? contentLength : undefined,
        frameId: details.frameId,
        referrer,
        timestamp: Date.now(),
      });

      if (type === "hls") {
        void parseHlsMasterVariants(details.tabId, url, details.frameId, referrer);
      }
    },
    { urls: ["<all_urls>"] },
    ["responseHeaders"]
  );
}

ext.tabs?.onActivated?.addListener(() => {
  void bridge.ping();
});

ext.tabs?.onRemoved.addListener((tabId) => {
  tabStreams.delete(tabId);
  tabDetections.delete(String(tabId));
});

ext.tabs?.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) {
    tabStreams.delete(tabId);
    tabDetections.delete(String(tabId));
    updateBadge(tabId);
  }
});

// 4. Message dispatcher
/* eslint-disable @typescript-eslint/no-explicit-any */
ext.runtime.onMessage.addListener((message: any, sender, sendResponse: (response?: any) => void) => {
  const run = (async (): Promise<any> => {
    switch (message?.type) {
      case "ext.status": {
        return bridge.status();
      }
      case "ext.analyze": {
        const headers = await gatherHeaders(message.url, sender.tab?.url);
        return bridge.analyze(message.url, headers);
      }
      case "ext.download": {
        const url = message.url as string;
        if (url) markHandedOff(url);
        const headers = await gatherHeaders(url, message.referrer || sender.tab?.url);
        return bridge.download({
          url,
          filename: message.filename ?? undefined,
          formatSource: message.formatSource ?? undefined,
          headers,
          autoStart: message.autoStart ?? true,
        });
      }
      case "ext.batch": {
        const items = Array.isArray(message.items) ? message.items : [];
        const enriched = await Promise.all(
          items.map(async (it: { url: string; filename?: string }) => {
            markHandedOff(it.url);
            return {
              url: it.url,
              filename: it.filename,
              headers: await gatherHeaders(it.url, sender.tab?.url),
            };
          })
        );
        return bridge.batch(enriched);
      }
      case "ext.control": {
        return bridge.control(message.action, message.id);
      }
      case "ext.openApp": {
        return bridge.control("focus");
      }
      case "ext.bypassUrl": {
        if (typeof message.url === "string") {
          bypassUrls.set(message.url, Date.now());
        }
        return { ok: true };
      }
      case "ext.getTabStreams": {
        const requestedTabId = typeof message.tabId === "number" ? message.tabId : sender.tab?.id;
        if (typeof requestedTabId !== "number" || requestedTabId < 0) return { streams: [] };
        const entries = Array.from(tabStreams.get(requestedTabId)?.values() ?? []).sort(
          (a, b) => b.timestamp - a.timestamp
        );
        return { streams: entries };
      }
      case "detect.found": {
        await storeDetection({ ...message, tabId: sender.tab?.id ?? -1 });
        return { stored: true };
      }
      case "detection.get": {
        return getDetection(message.tabId);
      }
      default:
        return undefined;
    }
  })();
  run.then(sendResponse);
  return true; // async sendResponse
});
