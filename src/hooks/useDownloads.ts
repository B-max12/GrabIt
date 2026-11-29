import { useMemo } from "react";
import { useDownloadStore } from "@/stores/downloadStore";
import type { CategoryId, Download } from "@/types/download";

export function percentOf(d: Download): number {
  if (d.status === "completed") return 100;
  if (d.totalBytes && d.totalBytes > 0) {
    return Math.min(100, (d.downloadedBytes / d.totalBytes) * 100);
  }
  if (typeof d.progressPercent === "number" && Number.isFinite(d.progressPercent)) {
    return Math.min(100, Math.max(0, d.progressPercent));
  }
  return 0;
}

export function etaOf(d: Download): number | null {
  if (d.status !== "downloading") return null;
  if (typeof d.etaSeconds === "number" && d.etaSeconds >= 0) return d.etaSeconds;
  if (!d.totalBytes || d.speedBps <= 0) return null;
  return Math.max(0, Math.round((d.totalBytes - d.downloadedBytes) / d.speedBps));
}

export function useDownloads() {
  const downloads = useDownloadStore((s) => s.downloads);
  return useMemo(() => {
    const active = downloads.filter((d) =>
      ["downloading", "retrying", "verifying", "merging"].includes(d.status)
    );
    const queued = downloads.filter((d) => d.status === "queued" || d.status === "waiting");
    const completed = downloads.filter((d) => d.status === "completed");
    const failed = downloads.filter((d) => d.status === "failed");
    const totalSpeed = downloads.reduce((sum, d) => sum + (d.status === "downloading" ? d.speedBps : 0), 0);
    const today = new Date().toISOString().slice(0, 10);
    const todayBytes = downloads
      .filter((d) => d.status === "completed" && d.completedAt?.startsWith(today))
      .reduce((sum, d) => sum + (d.totalBytes ?? 0), 0);
    const categoryCounts = {} as Record<CategoryId, number>;
    for (const d of downloads) categoryCounts[d.categoryId] = (categoryCounts[d.categoryId] ?? 0) + 1;
    return { downloads, active, queued, completed, failed, totalSpeed, todayBytes, categoryCounts };
  }, [downloads]);
}
