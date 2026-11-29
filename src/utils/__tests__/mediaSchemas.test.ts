import { describe, expect, it } from "vitest";
import { formatSourceSchema, analyzedResourceSchema } from "../validators";

const format = (overrides = {}) => ({
  id: "v1080",
  group: "video" as const,
  label: "1080p",
  container: "MP4",
  sizeBytes: 1048576,
  sizeIsEstimate: false,
  tag: "Recommended",
  durationSeconds: 120,
  source: { kind: "direct" as const, url: "https://x/f.mp4" },
  ...overrides,
});

describe("formatSourceSchema", () => {
  it("accepts all three kinds", () => {
    expect(formatSourceSchema.safeParse({ kind: "direct", url: "https://x/f.zip" }).success).toBe(true);
    expect(formatSourceSchema.safeParse({ kind: "hls", playlistUrl: "https://x/p.m3u8" }).success).toBe(true);
    expect(
      formatSourceSchema.safeParse({ kind: "dash", mpdUrl: "https://x/s.mpd", representationId: "v720" }).success
    ).toBe(true);
    expect(
      formatSourceSchema.safeParse({ kind: "scribd", url: "https://www.scribd.com/doc/123", docId: "123", format: "pdf" }).success
    ).toBe(true);
  });
  it("rejects unknown kinds and malformed payloads", () => {
    expect(formatSourceSchema.safeParse({ kind: "ftp", url: "x" }).success).toBe(false);
    expect(formatSourceSchema.safeParse({ kind: "dash", mpdUrl: "x" }).success).toBe(false);
  });
});

describe("analyzedResourceSchema", () => {
  it("validates a full analysis result", () => {
    const parsed = analyzedResourceSchema.safeParse({
      title: "Big Buck Bunny",
      filename: "stream.mp4",
      mimeType: "application/vnd.apple.mpegurl",
      finalUrl: "https://x/master.m3u8",
      durationSeconds: 596.0,
      formats: [
        format(),
        format({ id: "v360", label: "360p", tag: null, source: { kind: "hls", playlistUrl: "https://x/v360.m3u8" } }),
        format({ id: "a128", group: "audio", label: "128 kbps", tag: "Audio only" }),
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.formats).toHaveLength(3);
      expect(parsed.data.formats[2].group).toBe("audio");
    }
  });

  it("rejects results with no formats", () => {
    expect(
      analyzedResourceSchema.safeParse({
        title: "x",
        filename: "x",
        mimeType: null,
        finalUrl: "u",
        durationSeconds: null,
        formats: [],
      }).success
    ).toBe(false);
  });
});
