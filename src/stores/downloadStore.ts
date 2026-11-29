import { create } from "zustand";
import type { Download, DownloadStatus } from "@/types/download";
import type { FormatSource } from "@/types/media";
import { formatSourceUrl } from "@/types/media";
import {
  startDownload,
  createQueuedDownload,
  restartDownload,
  pauseDownload,
  resumeDownload,
  deleteDownload,
  listDownloads,
  setDownloadSpeedLimit,
  type ProgressEventPayload,
  type StatusChangeEventPayload,
} from "@/services/downloadService";
import { isTauri } from "@/services/tauri";
import { guessCategoryId } from "@/utils/validators";
import { useSettingsStore } from "./settingsStore";
import { toast } from "./notificationStore";

const MB = 1024 * 1024;
const GB = 1024 * MB;

const MOCK_INITIAL_DOWNLOADS: Download[] = [
  {
    id: "dl-1",
    url: "https://releases.ubuntu.com/24.04/ubuntu-24.04-desktop-amd64.iso",
    filename: "ubuntu-24.04-desktop-amd64.iso",
    destinationPath: "~/Downloads/Software",
    categoryId: "software",
    status: "downloading",
    mimeType: "application/x-iso9660-image",
    fileExtension: ".iso",
    totalBytes: 5.7 * GB,
    downloadedBytes: 3.2 * GB,
    speedBps: 18.4 * MB,
    etaSeconds: 135,
    supportsResume: true,
    connectionCount: 8,
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    startedAt: new Date(Date.now() - 1200000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "dl-2",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    filename: "BigBuckBunny.mp4",
    destinationPath: "~/Downloads/Videos",
    categoryId: "videos",
    status: "downloading",
    mimeType: "video/mp4",
    fileExtension: ".mp4",
    totalBytes: 245 * MB,
    downloadedBytes: 180 * MB,
    speedBps: 8.2 * MB,
    etaSeconds: 8,
    supportsResume: true,
    connectionCount: 6,
    createdAt: new Date(Date.now() - 1800000).toISOString(),
    startedAt: new Date(Date.now() - 600000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "dl-3",
    url: "https://example.org/audio/podcast-ep-42.flac",
    filename: "podcast-ep-42.flac",
    destinationPath: "~/Downloads/Audio",
    categoryId: "audio",
    status: "paused",
    mimeType: "audio/flac",
    fileExtension: ".flac",
    totalBytes: 85 * MB,
    downloadedBytes: 34 * MB,
    speedBps: 0,
    etaSeconds: null,
    supportsResume: true,
    connectionCount: 4,
    createdAt: new Date(Date.now() - 7200000).toISOString(),
    startedAt: new Date(Date.now() - 7100000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

interface DownloadStore {
  downloads: Download[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  resync: () => Promise<void>;
  start: (params: {
    url?: string;
    source?: FormatSource;
    destinationDir?: string;
    filename?: string;
    checksum?: { algorithm: string; expected: string };
  }) => Promise<string>;
  queue: (params: {
    url?: string;
    source?: FormatSource;
    destinationDir?: string;
    filename?: string;
  }) => Promise<string>;
  pause: (id: string) => Promise<void>;
  resume: (id: string) => Promise<void>;
  retry: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  pauseAll: () => Promise<void>;
  resumeAll: () => Promise<void>;
  setSpeedLimit: (id: string, limitKBs: number | null) => Promise<void>;
  moveQueueItem: (id: string, delta: number) => void;
  applyProgress: (payload: ProgressEventPayload) => void;
  applyStatusChange: (payload: StatusChangeEventPayload) => void;
  applyComplete: (id: string) => void;
}

export const useDownloadStore = create<DownloadStore>()((set, get) => ({
  downloads: isTauri() ? [] : MOCK_INITIAL_DOWNLOADS,
  hydrated: false,

  hydrate: async () => {
    if (!isTauri()) {
      set({ hydrated: true });
      return;
    }
    await get().resync();
    set({ hydrated: true });
  },

  resync: async () => {
    if (!isTauri()) return;
    try {
      const realDownloads = await listDownloads();
      const current = get().downloads;
      // Preserve any local state if newer, or replace with db state
      const ids = new Set(realDownloads.map((d) => d.id));
      const transient = current.filter((d) => !ids.has(d.id));
      set({ downloads: [...realDownloads, ...transient] });
    } catch {
      // Keep existing state
    }
  },

  start: async (params) => {
    const url = params.source ? formatSourceUrl(params.source) : params.url;
    if (!url) throw new Error("A URL or source is required.");

    const id = isTauri()
      ? await startDownload({
          url,
          destinationDir: params.destinationDir,
          filename: params.filename,
          checksum: params.checksum,
          source: params.source,
        })
      : `dl-${Date.now()}`;

    const now = new Date().toISOString();
    const row: Download = {
      id,
      url,
      filename: params.filename ?? "download",
      destinationPath: params.destinationDir ?? useSettingsStore.getState().defaultPath,
      categoryId: guessCategoryId(params.filename ?? ""),
      status: "analyzing",
      downloadedBytes: 0,
      totalBytes: undefined,
      speedBps: 0,
      etaSeconds: null,
      supportsResume: true,
      connectionCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => ({ downloads: [row, ...s.downloads] }));
    return id;
  },

  queue: async (params) => {
    const url = params.source ? formatSourceUrl(params.source) : params.url;
    if (!url) throw new Error("A URL or source is required.");

    const id = isTauri()
      ? await createQueuedDownload({
          url,
          destinationDir: params.destinationDir,
          filename: params.filename,
          source: params.source,
        })
      : `dl-${Date.now()}`;

    const now = new Date().toISOString();
    const row: Download = {
      id,
      url,
      filename: params.filename ?? "download",
      destinationPath: params.destinationDir ?? useSettingsStore.getState().defaultPath,
      categoryId: guessCategoryId(params.filename ?? ""),
      status: "queued",
      downloadedBytes: 0,
      speedBps: 0,
      etaSeconds: null,
      supportsResume: true,
      connectionCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    set((s) => ({ downloads: [row, ...s.downloads] }));
    return id;
  },

  pause: async (id) => {
    if (isTauri()) {
      try {
        await pauseDownload(id);
      } catch {
        /* handled by status events */
      }
    }
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, status: "paused" as const, speedBps: 0, etaSeconds: null } : d
      ),
    }));
  },

  resume: async (id) => {
    if (isTauri()) {
      try {
        await resumeDownload(id);
      } catch {
        /* handled by status events */
      }
    }
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, status: "downloading" as const } : d
      ),
    }));
  },

  retry: async (id) => {
    if (isTauri()) {
      try {
        const fresh = await restartDownload(id);
        set((s) => ({
          downloads: s.downloads.map((d) => (d.id === id ? fresh : d)),
        }));
        return;
      } catch {
        /* surfaced by events */
      }
    }
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id
          ? {
              ...d,
              status: "downloading" as const,
              errorCode: undefined,
              errorMessage: undefined,
              downloadedBytes: 0,
            }
          : d
      ),
    }));
  },

  remove: async (id) => {
    if (isTauri()) {
      try {
        await deleteDownload(id);
      } catch {
        /* handled */
      }
    }
    set((s) => ({
      downloads: s.downloads.filter((d) => d.id !== id),
    }));
  },

  pauseAll: async () => {
    for (const d of get().downloads) {
      if (d.status === "downloading") {
        void get().pause(d.id);
      }
    }
  },

  resumeAll: async () => {
    // Paused downloads resume directly; queued items are handled by the queue scheduler.
    for (const d of get().downloads) {
      if (d.status === "paused") {
        void get().resume(d.id);
      }
    }
  },

  setSpeedLimit: async (id, limitKBs) => {
    if (isTauri()) {
      try {
        await setDownloadSpeedLimit(id, limitKBs);
      } catch (e) {
        console.error("Failed to set speed limit:", e);
      }
    }
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, speedLimitBytes: limitKBs ? limitKBs * 1024 : null } : d
      ),
    }));
  },

  moveQueueItem: (id, delta) => {
    set((s) => {
      const queued = s.downloads.filter((d) => d.status === "queued" || d.status === "waiting");
      const idx = queued.findIndex((d) => d.id === id);
      if (idx < 0) return s;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= queued.length) return s;

      const newQueued = [...queued];
      const [item] = newQueued.splice(idx, 1);
      newQueued.splice(targetIdx, 0, item);

      let qPos = 0;
      const nextDownloads = s.downloads.map((d) => {
        if (d.status === "queued" || d.status === "waiting") {
          return newQueued[qPos++];
        }
        return d;
      });
      return { downloads: nextDownloads };
    });
  },

  applyProgress: (payload) => {
    set((s) => {
      const index = s.downloads.findIndex((d) => d.id === payload.id);
      if (index < 0) return s;
      const prev = s.downloads[index];

      // A queued row has no live engine task; a late event is stale
      if (prev.status === "queued") return s;

      const downloaded =
        payload.downloadedBytes ?? payload.downloaded_bytes ?? prev.downloadedBytes;
      const total = payload.totalBytes ?? payload.total_bytes ?? prev.totalBytes;
      const activeConns =
        payload.activeConnections ?? payload.active_connections ?? prev.activeConnections;

      const next = [...s.downloads];
      next[index] = {
        ...prev,
        status: "downloading",
        downloadedBytes: downloaded,
        totalBytes: total,
        progressPercent: typeof payload.percent === "number" ? payload.percent : prev.progressPercent,
        speedBps: payload.speed,
        etaSeconds: payload.eta,
        activeConnections: activeConns,
        chunks: payload.chunks ?? prev.chunks,
        updatedAt: new Date().toISOString(),
      };
      return { downloads: next };
    });
  },

  applyStatusChange: (payload) => {
    set((s) => {
      const index = s.downloads.findIndex((d) => d.id === payload.id);
      if (index < 0) return s;
      const prev = s.downloads[index];

      // Stale event guard: queued row ignores late cancelled/paused events
      if (
        prev.status === "queued" &&
        (payload.status === "cancelled" || payload.status === "paused")
      ) {
        return s;
      }

      const next = [...s.downloads];
      next[index] = {
        ...prev,
        status: payload.status as DownloadStatus,
        speedBps:
          payload.status === "completed" ||
          payload.status === "paused" ||
          payload.status === "retrying"
            ? 0
            : prev.speedBps,
        retryInSec: payload.retryInSec ?? prev.retryInSec,
        retryAttempt: payload.attempt ?? prev.retryAttempt,
        maxRetries: payload.maxRetries ?? prev.maxRetries,
        updatedAt: new Date().toISOString(),
      };
      return { downloads: next };
    });
  },

  applyComplete: (id) => {
    set((s) => {
      const index = s.downloads.findIndex((d) => d.id === id);
      if (index < 0) return s;
      const prev = s.downloads[index];
      const now = new Date().toISOString();
      const next = [...s.downloads];
      next[index] = {
        ...prev,
        status: "completed",
        downloadedBytes: prev.totalBytes ?? prev.downloadedBytes,
        speedBps: 0,
        etaSeconds: 0,
        completedAt: now,
        updatedAt: now,
      };
      toast({ title: "Download completed", description: prev.filename, variant: "success" });
      return { downloads: next };
    });
  },
}));
