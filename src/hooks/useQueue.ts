import { useQueueStore } from "@/stores/queueStore";
import { useDownloads } from "./useDownloads";

/** Queue aggregation: real queue entries + the live active count for slots. */
export function useQueue() {
  const queueItems = useQueueStore((s) => s.items);
  const status = useQueueStore((s) => s.status);
  const maxConcurrent = useQueueStore((s) => s.maxConcurrent);
  const { active } = useDownloads();
  return {
    queueItems,
    status,
    maxConcurrent,
    activeCount: active.length,
    running: status !== "paused",
  };
}
