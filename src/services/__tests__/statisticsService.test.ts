import { describe, expect, it } from "vitest";
import { fillDays } from "../statisticsService";

const day = (date: string, bytes = 100) => ({
  date,
  downloadedBytes: bytes,
  completed: 1,
  failed: 0,
  averageSpeed: 1000,
  peakSpeed: 2000,
});

describe("fillDays", () => {
  it("zero-fills missing days and preserves present ones", () => {
    const today = new Date();
    const key = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const filled = fillDays([day(key(today), 500)], 3);
    expect(filled).toHaveLength(3);
    expect(filled[2].downloadedBytes).toBe(500); // today preserved
    expect(filled[0].downloadedBytes).toBe(0); // two days ago zero-filled
    expect(filled.every((d) => d.date.length === 10)).toBe(true);
  });

  it("returns exactly rangeDays entries", () => {
    expect(fillDays([], 7)).toHaveLength(7);
    expect(fillDays([day("2025-01-01")], 30)).toHaveLength(30);
  });
});
