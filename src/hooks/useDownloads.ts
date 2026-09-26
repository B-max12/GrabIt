import { useMemo } from "react";
import { useDownloadStore } from "@/stores/downloadStore";
import type { CategoryId, Download } from "@/types/download";

export function percentOf(d: Download): number {
  if (!d.totalBytes) return 0;
  return Math.min(100, (d.downloadedBytes / d.totalBytes) * 100);
}

export function etaOf(d: Download): number | null {
  if (d.status !== "downloading" || !d.totalBytes || d.speedBps <= 0) return null;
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
