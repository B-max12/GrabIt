import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauri, tauriInvoke } from "./tauri";
import { queueStateSchema } from "@/utils/validators";
import type { QueuePriority } from "@/types/queue";
import type { DownloadStatus } from "@/types/download";

export interface QueueEntry {
  itemId: string;
  downloadId: string;
  position: number;
  priority: QueuePriority;
  filename: string;
  totalBytes: number | null;
  status: DownloadStatus;
}

import type { ScheduleGrid } from "@/types/schedule";

export interface QueueState {
  status: "running" | "paused" | "idle";
  maxConcurrent: number;
  scheduledStartAt: string | null;
  scheduledStopAt: string | null;
  scheduleGrid?: ScheduleGrid | null;
  altSpeedLimitBytes?: number;
  items: QueueEntry[];
}

export async function listQueue(): Promise<QueueState> {
  const raw = await tauriInvoke<unknown>("list_queue");
  const parsed = queueStateSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid queue data returned.");
  return {
    status: parsed.data.status,
    maxConcurrent: parsed.data.maxConcurrent,
    scheduledStartAt: parsed.data.scheduledStartAt ?? null,
    scheduledStopAt: parsed.data.scheduledStopAt ?? null,
    scheduleGrid: (parsed.data.scheduleGrid as ScheduleGrid | null) ?? null,
    altSpeedLimitBytes: parsed.data.altSpeedLimitBytes ?? 0,
    items: parsed.data.items as QueueEntry[],
  };
}

export function reorderQueue(orderedDownloadIds: string[]): Promise<void> {
  return tauriInvoke<void>("reorder_queue", { orderedDownloadIds });
}

export function setQueueItemPriority(
  downloadId: string,
  priority: QueuePriority
): Promise<void> {
  return tauriInvoke<void>("set_queue_item_priority", { downloadId, priority });
}

export function removeFromQueue(downloadId: string): Promise<void> {
  return tauriInvoke<void>("remove_from_queue", { downloadId });
}

export function moveDownloadToQueue(downloadId: string): Promise<void> {
  return tauriInvoke<void>("move_to_queue", { downloadId });
}

export function pauseQueue(): Promise<void> {
  return tauriInvoke<void>("pause_queue");
}

export function startQueue(): Promise<void> {
  return tauriInvoke<void>("start_queue");
}

/** Daily schedule window: "HH:MM" local times, both set or both null. */
export function setQueueSchedule(start: string | null, stop: string | null): Promise<void> {
  return tauriInvoke<void>("set_queue_schedule", { start, stop });
}

export function subscribeQueueEvents(onChange: () => void): () => void {
  if (!isTauri()) return () => {};
  let unlistenFn: UnlistenFn | undefined;
  listen("queue:update", () => onChange()).then((fn) => {
    unlistenFn = fn;
  });
  return () => {
    if (unlistenFn) unlistenFn();
  };
}
