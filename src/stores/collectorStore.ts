import { create } from "zustand";

export type CollectorItemKind = "video" | "audio" | "playlist" | "torrent" | "file";

export interface CollectorItem {
  id: string;
  url: string;
  filename: string;
  host: string;
  kind: CollectorItemKind;
  selected: boolean;
  addedAt: number;
}

const STORAGE_KEY = "grabit-link-collector-v1";

interface PersistedCollector {
  items: CollectorItem[];
  autoCollectClipboard: boolean;
}

function loadPersisted(): PersistedCollector {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedCollector>;
      return {
        items: Array.isArray(parsed.items) ? parsed.items : [],
        autoCollectClipboard: parsed.autoCollectClipboard ?? true,
      };
    }
  } catch {
    /* ignore */
  }
  return { items: [], autoCollectClipboard: true };
}

function savePersisted(data: PersistedCollector) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

export function classifyCollectedUrl(rawUrl: string): {
  host: string;
  kind: CollectorItemKind;
  filename: string;
} {
  const trimmed = rawUrl.trim();
  if (/^magnet:\?/i.test(trimmed)) {
    const dnMatch = trimmed.match(/[?&]dn=([^&]+)/i);
    const name = dnMatch?.[1] ? decodeURIComponent(dnMatch[1].replace(/\+/g, " ")) : "Magnet Torrent";
    return { host: "magnet", kind: "torrent", filename: name };
  }

  let host = "web";
  let filename = "download";
  try {
    const u = new URL(trimmed);
    host = u.hostname.replace(/^www\./i, "");
    const seg = u.pathname.split("/").filter(Boolean).pop();
    if (seg) {
      filename = decodeURIComponent(seg).replace(/[?#].*$/, "") || host;
    } else {
      filename = host;
    }
  } catch {
    /* ignore */
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.includes("list=") ||
    lower.includes("/playlist") ||
    lower.includes("/sets/") ||
    lower.includes("/album/") ||
    /youtube\.com\/(@|channel\/|c\/|user\/)/i.test(lower)
  ) {
    return { host, kind: "playlist", filename };
  }

  if (/\.(mp3|m4a|flac|opus|wav|aac|ogg)(\?|$)/i.test(lower) || /soundcloud\.com|bandcamp\.com/i.test(host)) {
    return {
      host,
      kind: "audio",
      filename: /\.[a-z0-9]{2,5}$/i.test(filename) ? filename : `${filename}.mp3`,
    };
  }

  const isVideoHost =
    /youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com|twitter\.com|x\.com|reddit\.com|twitch\.tv|facebook\.com|dailymotion\.com|bilibili\.com|rumble\.com/i.test(
      host
    );
  if (isVideoHost || /\.(mp4|mkv|webm|mov|avi|m3u8|mpd)(\?|$)/i.test(lower)) {
    return {
      host,
      kind: "video",
      filename: /\.[a-z0-9]{2,5}$/i.test(filename) ? filename : `${filename}.mp4`,
    };
  }

  return { host, kind: "file", filename };
}

export function extractUrlsFromBulkText(rawText: string): string[] {
  const matches = rawText.match(/(?:https?:\/\/[^\s"'<>)\]}]+|magnet:\?[^\s"'<>)\]}]+)/gi) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const clean = m.replace(/&amp;/g, "&").replace(/[.,;]+$/, "");
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

interface CollectorState {
  items: CollectorItem[];
  drawerOpen: boolean;
  autoCollectClipboard: boolean;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  setAutoCollectClipboard: (enabled: boolean) => void;
  addUrls: (rawText: string) => number;
  toggleItem: (id: string) => void;
  selectAll: (selected: boolean) => void;
  updateFilename: (id: string, filename: string) => void;
  removeItem: (id: string) => void;
  removeItems: (ids: string[]) => void;
  clearAll: () => void;
}

const initial = loadPersisted();

export const useCollectorStore = create<CollectorState>()((set, get) => ({
  items: initial.items,
  drawerOpen: false,
  autoCollectClipboard: initial.autoCollectClipboard,
  setDrawerOpen: (open) => set({ drawerOpen: open }),
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen })),
  setAutoCollectClipboard: (enabled) => {
    set({ autoCollectClipboard: enabled });
    savePersisted({ items: get().items, autoCollectClipboard: enabled });
  },
  addUrls: (rawText) => {
    const urls = extractUrlsFromBulkText(rawText);
    if (urls.length === 0) return 0;
    const existing = new Set(get().items.map((i) => i.url));
    const added: CollectorItem[] = [];
    const now = Date.now();
    for (const url of urls) {
      if (existing.has(url)) continue;
      existing.add(url);
      const meta = classifyCollectedUrl(url);
      added.push({
        id: `${now}-${Math.random().toString(36).slice(2, 9)}`,
        url,
        filename: meta.filename,
        host: meta.host,
        kind: meta.kind,
        selected: true,
        addedAt: now,
      });
    }
    if (added.length === 0) return 0;
    const next = [...added, ...get().items].slice(0, 250);
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
    return added.length;
  },
  toggleItem: (id) => {
    const next = get().items.map((it) => (it.id === id ? { ...it, selected: !it.selected } : it));
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
  },
  selectAll: (selected) => {
    const next = get().items.map((it) => ({ ...it, selected }));
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
  },
  updateFilename: (id, filename) => {
    const next = get().items.map((it) => (it.id === id ? { ...it, filename } : it));
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
  },
  removeItem: (id) => {
    const next = get().items.filter((it) => it.id !== id);
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
  },
  removeItems: (ids) => {
    const drop = new Set(ids);
    const next = get().items.filter((it) => !drop.has(it.id));
    set({ items: next });
    savePersisted({ items: next, autoCollectClipboard: get().autoCollectClipboard });
  },
  clearAll: () => {
    set({ items: [] });
    savePersisted({ items: [], autoCollectClipboard: get().autoCollectClipboard });
  },
}));
