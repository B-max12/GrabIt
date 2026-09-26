import { create } from "zustand";
import type { CategoryId, Download } from "@/types/download";
import { toast } from "./notificationStore";

const MB = 1024 * 1024;
const GB = 1024 * MB;

const INITIAL_DOWNLOADS: Download[] = [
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
  {
    id: "dl-4",
    url: "https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.10.tar.xz",
    filename: "linux-6.10.tar.xz",
    destinationPath: "~/Downloads/Archives",
    categoryId: "archives",
    status: "queued",
    mimeType: "application/x-xz",
    fileExtension: ".tar.xz",
    totalBytes: 145 * MB,
    downloadedBytes: 0,
    speedBps: 0,
    etaSeconds: null,
    supportsResume: true,
    connectionCount: 0,
    createdAt: new Date(Date.now() - 500000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "dl-5",
    url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    filename: "quarterly-report-2026.pdf",
    destinationPath: "~/Downloads/Documents",
    categoryId: "documents",
    status: "completed",
    mimeType: "application/pdf",
    fileExtension: ".pdf",
    totalBytes: 42 * MB,
    downloadedBytes: 42 * MB,
    speedBps: 0,
    etaSeconds: 0,
    supportsResume: true,
    connectionCount: 4,
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    startedAt: new Date(Date.now() - 86300000).toISOString(),
    completedAt: new Date(Date.now() - 86200000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "dl-6",
    url: "https://wallpapers.internal/nature/aurora-borealis-4k.png",
    filename: "aurora-borealis-4k.png",
    destinationPath: "~/Downloads/Images",
    categoryId: "images",
    status: "completed",
    mimeType: "image/png",
    fileExtension: ".png",
    totalBytes: 28 * MB,
    downloadedBytes: 28 * MB,
    speedBps: 0,
    etaSeconds: 0,
    supportsResume: true,
    connectionCount: 4,
    createdAt: new Date(Date.now() - 43200000).toISOString(),
    startedAt: new Date(Date.now() - 43100000).toISOString(),
    completedAt: new Date(Date.now() - 43000000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "dl-7",
    url: "https://broken-mirror.net/corrupt-archive.zip",
    filename: "corrupt-archive.zip",
    destinationPath: "~/Downloads/Archives",
    categoryId: "archives",
    status: "failed",
    mimeType: "application/zip",
    fileExtension: ".zip",
    totalBytes: 520 * MB,
    downloadedBytes: 120 * MB,
    speedBps: 0,
    etaSeconds: null,
    supportsResume: false,
    connectionCount: 0,
    errorCode: "NETWORK_TIMEOUT",
    errorMessage: "Connection timed out after 30 seconds.",
    createdAt: new Date(Date.now() - 14400000).toISOString(),
    startedAt: new Date(Date.now() - 14300000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const mockSpeeds: Record<string, number> = {
  "dl-1": 18 * MB,
  "dl-2": 8 * MB,
};

interface DownloadStore {
  downloads: Download[];
  pause: (id: string) => void;
  resume: (id: string) => void;
  retry: (id: string) => void;
  remove: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  moveQueueItem: (id: string, delta: number) => void;
  addMockDownload: (params: {
    url: string;
    filename: string;
    totalBytes: number;
    categoryId: CategoryId;
    startNow: boolean;
  }) => void;
}

export const useDownloadStore = create<DownloadStore>()((set) => ({
  downloads: INITIAL_DOWNLOADS,

  pause: (id) =>
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, status: "paused" as const, speedBps: 0, etaSeconds: null } : d
      ),
    })),

  resume: (id) =>
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.id === id ? { ...d, status: "downloading" as const } : d
      ),
    })),

  retry: (id) =>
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
    })),

  remove: (id) =>
    set((s) => ({
      downloads: s.downloads.filter((d) => d.id !== id),
    })),

  pauseAll: () =>
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.status === "downloading" ? { ...d, status: "paused" as const, speedBps: 0, etaSeconds: null } : d
      ),
    })),

  resumeAll: () =>
    set((s) => ({
      downloads: s.downloads.map((d) =>
        d.status === "paused" || d.status === "queued" ? { ...d, status: "downloading" as const } : d
      ),
    })),

  moveQueueItem: (id, delta) =>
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
    }),

  addMockDownload: ({ url, filename, totalBytes, categoryId, startNow }) =>
    set((s) => {
      const now = new Date().toISOString();
      const id = `dl-${Date.now()}`;
      const d: Download = {
        id,
        url,
        filename,
        destinationPath: "~/Downloads",
        categoryId,
        status: startNow ? "downloading" : "queued",
        totalBytes,
        downloadedBytes: 0,
        speedBps: startNow ? 5 * MB : 0,
        etaSeconds: startNow && totalBytes ? Math.round(totalBytes / (5 * MB)) : null,
        supportsResume: true,
        connectionCount: startNow ? 4 : 0,
        createdAt: now,
        startedAt: startNow ? now : undefined,
        updatedAt: now,
      };
      if (startNow) {
        mockSpeeds[id] = 5 * MB;
      }
      return { downloads: [d, ...s.downloads] };
    }),
}));

// PHASE 1 MOCK — ticks downloading items so progress/speed/ETA behave realistically.
let simTimer: number | undefined;

export function startMockSimulation() {
  if (simTimer !== undefined) window.clearInterval(simTimer);
  simTimer = window.setInterval(() => {
    const st = useDownloadStore.getState();
    const now = new Date().toISOString();
    let changed = false;
    const next = st.downloads.map((d) => {
      if (d.status !== "downloading" || !d.totalBytes) return d;
      const target = mockSpeeds[d.id] ?? 4 * MB;
      const speed = Math.round(target * (0.75 + Math.random() * 0.5));
      const done = Math.min(d.totalBytes, d.downloadedBytes + Math.round(speed * 0.7));
      changed = true;
      if (done >= d.totalBytes) {
        return {
          ...d,
          downloadedBytes: d.totalBytes,
          speedBps: 0,
          etaSeconds: 0,
          status: "completed" as const,
          completedAt: now,
          updatedAt: now,
        };
      }
      return {
        ...d,
        downloadedBytes: done,
        speedBps: speed,
        etaSeconds: Math.round((d.totalBytes - done) / speed),
        updatedAt: now,
      };
    });
    if (changed) {
      st.downloads.forEach((old, i) => {
        if (old.status === "downloading" && next[i].status === "completed") {
          toast({ title: "Download completed", description: old.filename, variant: "success" });
        }
      });
      useDownloadStore.setState({ downloads: next });
    }
  }, 700);
}
