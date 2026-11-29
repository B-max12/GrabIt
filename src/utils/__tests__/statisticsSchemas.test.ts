import { describe, expect, it } from "vitest";
import { hhmmSchema, queueStateSchema, statisticsSchema } from "../validators";

describe("hhmmSchema", () => {
  it("accepts valid 24-hour times", () => {
    expect(hhmmSchema.safeParse("02:00").success).toBe(true);
    expect(hhmmSchema.safeParse("23:59").success).toBe(true);
    expect(hhmmSchema.safeParse("00:00").success).toBe(true);
  });
  it("rejects invalid times", () => {
    expect(hhmmSchema.safeParse("24:00").success).toBe(false);
    expect(hhmmSchema.safeParse("2:00").success).toBe(false);
    expect(hhmmSchema.safeParse("02:60").success).toBe(false);
    expect(hhmmSchema.safeParse("ab:cd").success).toBe(false);
  });
});

describe("statisticsSchema", () => {
  const day = {
    date: "2025-11-20",
    downloadedBytes: 1000,
    completed: 2,
    failed: 1,
    averageSpeed: 5_000_000,
    peakSpeed: 9_000_000,
  };
  it("validates a full payload", () => {
    const parsed = statisticsSchema.safeParse({
      days: [day],
      totalBytes: 1000,
      completed: 2,
      failed: 1,
      averageSpeed: 5_000_000,
      peakSpeed: 9_000_000,
    });
    expect(parsed.success).toBe(true);
  });
  it("rejects payloads with missing summary fields", () => {
    expect(statisticsSchema.safeParse({ days: [day], totalBytes: 1 }).success).toBe(false);
  });
});

describe("queueStateSchema", () => {
  it("accepts schedule fields", () => {
    const parsed = queueStateSchema.safeParse({
      status: "running",
      maxConcurrent: 3,
      scheduledStartAt: "02:00",
      scheduledStopAt: "08:00",
      items: [],
    });
    expect(parsed.success).toBe(true);
  });
});
