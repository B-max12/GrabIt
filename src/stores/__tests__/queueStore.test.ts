import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();
vi.mock("@/services/tauri", () => ({
  isTauri: () => true,
  tauriInvoke: (cmd: string, args?: Record<string, unknown>) =>
    args !== undefined ? invokeMock(cmd, args) : invokeMock(cmd),
}));

import { useQueueStore } from "../queueStore";

const state = (overrides: Record<string, unknown> = {}) => ({
  status: "running",
  maxConcurrent: 3,
  scheduledStartAt: null,
  scheduledStopAt: null,
  items: [
    { itemId: "qi1", downloadId: "d1", position: 1, priority: "normal", filename: "a.zip", totalBytes: 100, status: "queued" },
    { itemId: "qi2", downloadId: "d2", position: 2, priority: "normal", filename: "b.zip", totalBytes: 200, status: "queued" },
    { itemId: "qi3", downloadId: "d3", position: 3, priority: "high", filename: "c.zip", totalBytes: 300, status: "queued" },
  ],
  ...overrides,
});

describe("queueStore", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    useQueueStore.setState({
      status: "running",
      maxConcurrent: 3,
      scheduledStartAt: null,
      scheduledStopAt: null,
      items: state().items as unknown as import("@/services/queueService").QueueEntry[],
      hydrated: false,
    });
  });

  it("hydrates from list_queue", async () => {
    invokeMock.mockResolvedValueOnce(state());
    await useQueueStore.getState().hydrate();
    expect(invokeMock).toHaveBeenCalledWith("list_queue");
    expect(useQueueStore.getState().items).toHaveLength(3);
    expect(useQueueStore.getState().hydrated).toBe(true);
  });

  it("reorder invokes reorder_queue", async () => {
    invokeMock.mockResolvedValueOnce(undefined);
    await useQueueStore.getState().reorder(["d2", "d1", "d3"]);
    expect(invokeMock).toHaveBeenCalledWith("reorder_queue", { orderedDownloadIds: ["d2", "d1", "d3"] });
  });

  it("pause and start invoke commands", async () => {
    invokeMock.mockResolvedValueOnce(undefined);
    await useQueueStore.getState().pauseQueue();
    expect(invokeMock).toHaveBeenCalledWith("pause_queue");
    expect(useQueueStore.getState().status).toBe("paused");

    invokeMock.mockResolvedValueOnce(undefined);
    await useQueueStore.getState().startQueue();
    expect(invokeMock).toHaveBeenCalledWith("start_queue");
    expect(useQueueStore.getState().status).toBe("running");
  });

  it("setSchedule validates and invokes the command", async () => {
    invokeMock.mockResolvedValueOnce(undefined);
    invokeMock.mockResolvedValueOnce(state({ scheduledStartAt: "02:00", scheduledStopAt: "08:00" }));
    await useQueueStore.getState().setSchedule("02:00", "08:00");
    expect(invokeMock).toHaveBeenCalledWith("set_queue_schedule", { start: "02:00", stop: "08:00" });
  });

  it("setSchedule rejects equal or malformed times without invoking", async () => {
    await useQueueStore.getState().setSchedule("02:00", "02:00");
    await useQueueStore.getState().setSchedule("25:00", "08:00");
    await useQueueStore.getState().setSchedule("02:00", null);
    expect(invokeMock).not.toHaveBeenCalledWith("set_queue_schedule", expect.anything());
  });
});
