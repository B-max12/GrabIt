import { useDownloadStore } from "@/stores/downloadStore";
import { useDownloads } from "./useDownloads";

export function useQueue() {
  const { queued } = useDownloads();
  const moveQueueItem = useDownloadStore((s) => s.moveQueueItem);
  const remove = useDownloadStore((s) => s.remove);
  const resumeAll = useDownloadStore((s) => s.resumeAll);
  const pauseAll = useDownloadStore((s) => s.pauseAll);
  return { queueItems: queued, moveQueueItem, remove, resumeAll, pauseAll };
}
