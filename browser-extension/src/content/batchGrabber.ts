import { getCapturedStreams } from "./interceptor";
import { extensionOf, hasFileExtension } from "../detection/detector";

export interface BatchItem {
  id: string;
  url: string;
  kind: "video" | "audio" | "document" | "image" | "archive";
  ext: string;
  filename: string;
  sizeEstimate?: string;
  selected: boolean;
}

const EXT_TO_BATCH_KIND: Record<string, BatchItem["kind"]> = {
  mp4: "video",
  mkv: "video",
  webm: "video",
  mov: "video",
  avi: "video",
  m3u8: "video",
  mpd: "video",
  mp3: "audio",
  m4a: "audio",
  flac: "audio",
  opus: "audio",
  wav: "audio",
  aac: "audio",
  ogg: "audio",
  pdf: "document",
  epub: "document",
  doc: "document",
  docx: "document",
  xls: "document",
  xlsx: "document",
  ppt: "document",
  pptx: "document",
  txt: "document",
  csv: "document",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  svg: "image",
  zip: "archive",
  rar: "archive",
  "7z": "archive",
  tar: "archive",
  gz: "archive",
  xz: "archive",
  iso: "archive",
  exe: "archive",
  dmg: "archive",
  pkg: "archive",
  appimage: "archive",
  deb: "archive",
  rpm: "archive",
};

function cleanFilename(raw: string, fallback: string): string {
  try {
    const url = new URL(raw);
    const pathname = url.pathname;
    const last = pathname.split("/").filter(Boolean).pop();
    if (last && hasFileExtension(last)) {
      return decodeURIComponent(last)
        .replace(/[|\\/?%*:|"<>_]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  } catch {
    /* fallback */
  }
  return fallback
    .replace(/[|\\/?%*:|"<>_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function scanPageMedia(): BatchItem[] {
  const items: BatchItem[] = [];
  const seenUrls = new Set<string>();

  const addItem = (url: string, kind: BatchItem["kind"], defaultName: string) => {
    if (!url || !/^https?:/i.test(url) || seenUrls.has(url)) return;
    seenUrls.add(url);

    const ext = extensionOf(url) || (kind === "video" ? "mp4" : kind === "audio" ? "mp3" : "bin");
    const filename = cleanFilename(url, `${defaultName}.${ext}`);

    items.push({
      id: `batch-${items.length + 1}-${Math.random().toString(36).slice(2, 7)}`,
      url,
      kind,
      ext,
      filename,
      selected: true,
    });
  };

  // 1. Captured network streams (HLS, DASH, direct)
  for (const stream of getCapturedStreams()) {
    addItem(
      stream.url,
      stream.kind === "audio" ? "audio" : "video",
      stream.label.replace(/[^a-zA-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim() || "Stream"
    );
  }

  // 2. DOM Media elements: <video> and <audio>
  document.querySelectorAll<HTMLMediaElement>("video, audio").forEach((media, i) => {
    const isAudio = media.tagName.toLowerCase() === "audio";
    const src = media.currentSrc || media.src;
    if (src && !src.startsWith("blob:")) {
      addItem(src, isAudio ? "audio" : "video", `${isAudio ? "Audio" : "Video"} ${i + 1}`);
    }

    media.querySelectorAll<HTMLSourceElement>("source").forEach((source, si) => {
      if (source.src && !source.src.startsWith("blob:")) {
        addItem(source.src, isAudio ? "audio" : "video", `${isAudio ? "Audio" : "Video"} ${i + 1} Source ${si + 1}`);
      }
    });
  });

  // 3. Downloadable links (<a> tags)
  document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
    const href = a.href;
    if (!href || href.startsWith("javascript:") || href.startsWith("#")) return;

    const ext = extensionOf(href);
    if (!ext) return;

    const kind = EXT_TO_BATCH_KIND[ext];
    if (kind) {
      const linkText = a.textContent?.trim() || "";
      const baseName = linkText.length > 2 && linkText.length < 80 ? linkText : `File ${items.length + 1}`;
      addItem(href, kind, baseName);
    }
  });

  // 4. Meaningful Images (exclude tracking pixels, small icons, UI buttons)
  document.querySelectorAll<HTMLImageElement>("img[src]").forEach((img, i) => {
    const src = img.currentSrc || img.src;
    if (!src || !/^https?:/i.test(src)) return;

    const lower = src.toLowerCase();
    if (
      lower.includes("favicon") ||
      lower.includes("tracker") ||
      lower.includes("pixel") ||
      lower.includes("badge") ||
      lower.includes("sprite")
    ) {
      return;
    }

    const width = img.naturalWidth || img.clientWidth || 0;
    const height = img.naturalHeight || img.clientHeight || 0;
    if (width > 0 && height > 0 && (width < 120 || height < 120)) {
      return;
    }

    const alt = img.alt?.trim();
    const name = alt && alt.length > 2 && alt.length < 60 ? alt : `Image ${i + 1}`;
    addItem(src, "image", name);
  });

  return items;
}
