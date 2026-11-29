import { describe, it, expect } from "vitest";
import { createDefaultScheduleGrid } from "@/types/schedule";
import { queueStateSchema } from "@/utils/validators";

describe("Schedule and Queue Validation", () => {
  it("creates a 7x24 default schedule grid with full speed", () => {
    const grid = createDefaultScheduleGrid();
    expect(grid.mon).toHaveLength(24);
    expect(grid.sun).toHaveLength(24);
    expect(grid.mon.every((m) => m === "full")).toBe(true);
  });

  it("validates queue state with schedule grid and alt speed limit", () => {
    const grid = createDefaultScheduleGrid();
    grid.mon[8] = "limited";
    grid.mon[9] = "paused";

    const mockPayload = {
      status: "running",
      maxConcurrent: 3,
      scheduledStartAt: "02:00",
      scheduledStopAt: "08:00",
      scheduleGrid: grid,
      altSpeedLimitBytes: 1048576,
      items: [],
    };

    const parsed = queueStateSchema.safeParse(mockPayload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.altSpeedLimitBytes).toBe(1048576);
      expect(parsed.data.scheduleGrid?.mon[8]).toBe("limited");
    }
  });
});
