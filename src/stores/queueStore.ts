import { create } from "zustand";
import {
  listQueue,
  reorderQueue,
  setQueueItemPriority,
  removeFromQueue,
  moveDownloadToQueue,
  pauseQueue as pauseQueueCommand,
  startQueue as startQueueCommand,
  setQueueSchedule,
  type QueueEntry,
} from "@/services/queueService";
import type { QueuePriority } from "@/types/queue";
import { toast } from "./notificationStore";
import { useDownloadStore } from "./downloadStore";
import { hhmmSchema } from "@/utils/validators";
import { isTauri } from "@/services/tauri";

import type { ScheduleGrid } from "@/types/schedule";
import { setScheduleGrid, setAltSpeedLimit } from "@/services/scheduleService";

function fail(err: unknown, fallback: string) {
  const msg = err instanceof Error ? err.message : fallback;
  toast({ title: fallback, description: msg, variant: "error" });
}

interface QueueStore {
  status: "running" | "paused" | "idle";
  maxConcurrent: number;
  scheduledStartAt: string | null;
  scheduledStopAt: string | null;
  scheduleGrid: ScheduleGrid | null;
  altSpeedLimitBytes: number;
  items: QueueEntry[];
  hydrated: boolean;
  hydrate: () => Promise<void>;
  refresh: () => Promise<void>;
  reorder: (orderedDownloadIds: string[]) => Promise<void>;
  setPriority: (downloadId: string, priority: QueuePriority) => Promise<void>;
  remove: (downloadId: string) => Promise<void>;
  pauseQueue: () => Promise<void>;
  startQueue: () => Promise<void>;
  moveToQueue: (downloadId: string) => Promise<void>;
  setSchedule: (start: string | null, stop: string | null) => Promise<void>;
  updateScheduleGrid: (grid: ScheduleGrid | null) => Promise<void>;
  updateAltSpeedLimit: (bytes: number) => Promise<void>;
}

export const useQueueStore = create<QueueStore>()((set, get) => ({
  status: "running",
  maxConcurrent: 3,
  scheduledStartAt: null,
  scheduledStopAt: null,
  scheduleGrid: null,
  altSpeedLimitBytes: 0,
  items: [],
  hydrated: false,

  hydrate: async () => {
    if (!isTauri()) {
      set({ hydrated: true });
      return;
    }
    await get().refresh();
    set({ hydrated: true });
  },

  refresh: async () => {
    if (!isTauri()) return;
    try {
      const q = await listQueue();
      set({
        status: q.status,
        maxConcurrent: q.maxConcurrent,
        scheduledStartAt: q.scheduledStartAt,
        scheduledStopAt: q.scheduledStopAt,
        scheduleGrid: q.scheduleGrid ?? null,
        altSpeedLimitBytes: q.altSpeedLimitBytes ?? 0,
        items: q.items,
      });
    } catch {
      // Keep existing state on transient error
    }
  },

  updateScheduleGrid: async (grid) => {
    try {
      await setScheduleGrid(grid);
      set({ scheduleGrid: grid });
      toast({ title: "Bandwidth schedule updated" });
    } catch (err) {
      fail(err, "Failed to update bandwidth schedule");
    }
  },

  updateAltSpeedLimit: async (bytes) => {
    try {
      await setAltSpeedLimit(bytes);
      set({ altSpeedLimitBytes: bytes });
      toast({ title: "Alternate speed limit updated" });
    } catch (err) {
      fail(err, "Failed to update alternate speed limit");
    }
  },

  reorder: async (orderedDownloadIds) => {
    const prev = get().items;
    // Optimistic reorder
    const byId = new Map(prev.map((i) => [i.downloadId, i]));
    const next: QueueEntry[] = [];
    for (let pos = 0; pos < orderedDownloadIds.length; pos++) {
      const it = byId.get(orderedDownloadIds[pos]);
      if (it) next.push({ ...it, position: pos });
    }
    set({ items: next });
    try {
      await reorderQueue(orderedDownloadIds);
    } catch (err) {
      set({ items: prev });
      fail(err, "Could not reorder queue");
    }
  },

  setPriority: async (downloadId, priority) => {
    try {
      await setQueueItemPriority(downloadId, priority);
      void get().refresh();
    } catch (err) {
      fail(err, "Could not change priority");
    }
  },

  remove: async (downloadId) => {
    try {
      await removeFromQueue(downloadId);
      set((s) => ({ items: s.items.filter((i) => i.downloadId !== downloadId) }));
      toast({ title: "Removed from queue" });
    } catch (err) {
      fail(err, "Could not remove from queue");
    }
  },

  pauseQueue: async () => {
    try {
      await pauseQueueCommand();
      set({ status: "paused" });
      toast({ title: "Queue paused" });
    } catch (err) {
      fail(err, "Could not pause the queue");
    }
  },

  startQueue: async () => {
    try {
      await startQueueCommand();
      set({ status: "running" });
      toast({ title: "Queue started" });
    } catch (err) {
      fail(err, "Could not start the queue");
    }
  },

  moveToQueue: async (downloadId) => {
    const row = useDownloadStore.getState().downloads.find((d) => d.id === downloadId);
    try {
      await moveDownloadToQueue(downloadId);
      // Patch the row locally — the engine's late cancelled event is ignored
      // by the store guard, but nothing else marks it queued in the UI.
      useDownloadStore.setState((s) => ({
        downloads: s.downloads.map((d) =>
          d.id === downloadId
            ? {
                ...d,
                status: "queued" as const,
                speedBps: 0,
                etaSeconds: null,
                errorCode: undefined,
                errorMessage: undefined,
              }
            : d
        ),
      }));
      toast({ title: "Moved to queue", description: row?.filename });
      void get().refresh();
    } catch (err) {
      fail(err, "Could not move to the queue");
    }
  },

  setSchedule: async (start, stop) => {
    if (start && stop) {
      const startOk = hhmmSchema.safeParse(start).success;
      const stopOk = hhmmSchema.safeParse(stop).success;
      if (!startOk || !stopOk || start === stop) {
        toast({ title: "Use two different 24-hour times, like 02:00 and 08:00", variant: "error" });
        return;
      }
    } else if (start || stop) {
      toast({ title: "Set both a start and a stop time, or clear both", variant: "error" });
      return;
    }
    try {
      await setQueueSchedule(start, stop);
      set({ scheduledStartAt: start, scheduledStopAt: stop });
      toast({
        title: start ? `Scheduled ${start}–${stop} daily` : "Schedule cleared",
      });
      void get().refresh();
    } catch (err) {
      fail(err, "Could not set the schedule");
    }
  },
}));
