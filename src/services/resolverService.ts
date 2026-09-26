import type { ResourceFormat } from "@/types/media";

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 1 MOCK — stands in for the Rust resolver architecture (Phase 7).
// The real trait-based Resolver pipeline lives in src-tauri/src/resolver/.
// ─────────────────────────────────────────────────────────────────────────────
const MB = 1024 * 1024;

export function filenameFromUrl(url: string): string {
  try {
    const u = new URL(url);
    const name = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "");
    return name.replace(/[?#].*$/, "") || "download";
  } catch {
    return "download";
  }
}

export function titleFromUrl(url: string): string {
  const name = filenameFromUrl(url);
  return name.replace(/\.[a-z0-9]{1,4}$/i, "").replace(/[_-]+/g, " ").trim() || "Untitled resource";
}

export function mockFormatsFor(url: string): ResourceFormat[] {
  if (/\.(mp4|mkv|webm|mov)(\?|$)/i.test(url)) {
    return [
      { id: "1080", label: "1080p", container: "MP4", sizeBytes: 245 * MB, tag: "High quality" },
      { id: "720", label: "720p", container: "MP4", sizeBytes: 128 * MB, tag: "Recommended", recommended: true },
      { id: "480", label: "480p", container: "MP4", sizeBytes: 72 * MB, tag: "Smaller" },
    ];
  }
  if (/\.(mp3|m4a|flac|opus|wav)(\?|$)/i.test(url)) {
    return [
      { id: "320", label: "320 kbps", container: "MP3", sizeBytes: Math.round(8.4 * MB), tag: "Recommended", recommended: true },
      { id: "192", label: "192 kbps", container: "MP3", sizeBytes: Math.round(4.9 * MB), tag: "Smaller" },
    ];
  }
  return [{ id: "original", label: "Original", container: "File", sizeBytes: 74 * MB, tag: "Recommended", recommended: true }];
}
