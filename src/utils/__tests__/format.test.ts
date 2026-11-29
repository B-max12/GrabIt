import { formatBytes } from "../formatBytes";
import { formatSpeed } from "../formatSpeed";
import { formatDuration } from "../formatDuration";

describe("formatBytes", () => {
  it("formats plain bytes", () => expect(formatBytes(0)).toBe("0 B"));
  it("formats kilobytes", () => expect(formatBytes(1024)).toBe("1 KB"));
  it("formats megabytes", () => expect(formatBytes(245 * 1024 * 1024)).toBe("245 MB"));
  it("formats gigabytes", () => expect(formatBytes(5.7 * 1024 ** 3)).toBe("5.7 GB"));
  it("returns label for unknown", () => expect(formatBytes(null)).toBe("Unknown"));
});

describe("formatSpeed", () => {
  it("formats speed", () => expect(formatSpeed(18 * 1024 * 1024)).toBe("18 MB/s"));
  it("formats zero", () => expect(formatSpeed(0)).toBe("0 B/s"));
});

describe("formatDuration", () => {
  it("pads minutes and seconds", () => expect(formatDuration(81)).toBe("01:21"));
  it("pads under a minute", () => expect(formatDuration(5)).toBe("00:05"));
  it("formats hours", () => expect(formatDuration(3725)).toBe("1:02:05"));
  it("returns label for unknown", () => expect(formatDuration(null)).toBe("Pending"));
});
