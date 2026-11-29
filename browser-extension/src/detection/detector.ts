// Local-only resource detection (doc §53): computes candidates from the
// page's own DOM. Nothing is sent anywhere. Results stay in storage.session
// until the user explicitly clicks "Download with Grabit".

export type ResourceKind = "video" | "audio" | "image" | "file";

export interface ResourceCandidate {
  url: string;
  kind: ResourceKind;
  ext: string;
  filename: string;
}

const EXT_TO_KIND: Record<string, ResourceKind> = {};
for (const ext of ["mp4", "mkv", "webm", "mov", "avi", "m3u8"]) EXT_TO_KIND[ext] = "video";
for (const ext of ["mp3", "m4a", "flac", "opus", "wav", "aac"]) EXT_TO_KIND[ext] = "audio";
for (const ext of ["png", "jpg", "jpeg", "gif", "webp"]) EXT_TO_KIND[ext] = "image";
for (const ext of [
  "pdf", "doc", "docx", "txt", "epub", "csv", "xlsx",
  "zip", "7z", "rar", "tar", "gz", "xz",
  "exe", "msi", "dmg", "pkg", "appimage", "deb", "rpm", "iso",
  "mpd",
]) EXT_TO_KIND[ext] = "file";

const PRIORITY: Record<ResourceKind, number> = { video: 0, audio: 1, file: 2, image: 3 };
const MAX_CANDIDATES = 12;

function isUiAsset(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("logo") ||
    lower.includes("favicon") ||
    lower.includes("avatar") ||
    lower.includes("badge") ||
    lower.includes("sprite") ||
    lower.includes("spinner") ||
    lower.includes("tracking") ||
    lower.includes("pixel") ||
    lower.endsWith(".svg")
  );
}

export function extensionOf(url: string): string {
  try {
    const path = new URL(url).pathname.toLowerCase();
    const match = path.match(/\.([a-z0-9]{1,5})$/);
    return match?.[1] ?? "";
  } catch {
    return "";
  }
}

export function hasFileExtension(url: string): boolean {
  return extensionOf(url) !== "";
}

export function describeResource(kind: ResourceKind, ext: string): string {
  const cap = kind.charAt(0).toUpperCase() + kind.slice(1);
  return ext ? `${cap} · ${ext.toUpperCase()}` : cap;
}

export function isMediaPlatformUrl(url: string): boolean {
  try {
    const lower = url.toLowerCase();
    return (
      lower.includes("youtube.com/watch") ||
      lower.includes("youtu.be/") ||
      lower.includes("youtube.com/shorts") ||
      lower.includes("youtube.com/embed/") ||
      lower.includes("vimeo.com/") ||
      lower.includes("tiktok.com/") ||
      lower.includes("twitter.com/") ||
      lower.includes("x.com/") ||
      lower.includes("instagram.com/p/") ||
      lower.includes("instagram.com/reel/") ||
      lower.includes("facebook.com/watch") ||
      lower.includes("reddit.com/r/") ||
      lower.includes("twitch.tv/") ||
      lower.includes("soundcloud.com/") ||
      lower.includes("audiomack.com/") ||
      lower.includes("bandcamp.com/") ||
      lower.includes("dailymotion.com/video") ||
      lower.includes("bilibili.com/video") ||
      lower.includes("rumble.com/") ||
      lower.includes("odysee.com/") ||
      lower.includes("streamable.com/") ||
      lower.includes("loom.com/share") ||
      lower.includes("drive.google.com/file/") ||
      lower.includes("github.com/") ||
      lower.includes("pinterest.com/pin/") ||
      lower.includes("archive.org/details/") ||
      lower.includes("mediafire.com/file/")
    );
  } catch {
    return false;
  }
}

export function detectResources(doc: Document, pageUrl: string): { title: string; resources: ResourceCandidate[] } {
  const candidates: ResourceCandidate[] = [];
  const seen = new Set<string>();

  // Special case: Video & Audio streaming platforms (YouTube, Vimeo, SoundCloud, etc.)
  if (isMediaPlatformUrl(pageUrl)) {
    const pageLower = pageUrl.toLowerCase();
    const isAudioOnly =
      pageLower.includes("soundcloud.com") ||
      pageLower.includes("audiomack.com") ||
      pageLower.includes("bandcamp.com");

    const rawTitle =
      doc.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
      doc.title ||
      "Media";

    const cleanTitle = rawTitle
      .replace(/ - YouTube$/i, "")
      .replace(/[|\\/?%*:|"<>]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    candidates.push({
      url: pageUrl,
      kind: isAudioOnly ? "audio" : "video",
      ext: isAudioOnly ? "mp3" : "mp4",
      filename: `${cleanTitle || "media"}.${isAudioOnly ? "mp3" : "mp4"}`,
    });
    seen.add(pageUrl);
  }

  const add = (rawUrl: string | null | undefined, hintKind?: ResourceKind) => {
    if (!rawUrl) return;
    try {
      const resolved = new URL(rawUrl, pageUrl).href;
      if (resolved.startsWith("blob:") || resolved.startsWith("data:") || resolved.startsWith("javascript:")) return;
      if (seen.has(resolved)) return;
      if (isUiAsset(resolved)) return;

      const ext = extensionOf(resolved);
      const kind = hintKind ?? EXT_TO_KIND[ext];
      if (!kind) return;

      seen.add(resolved);
      const rawName = resolved.split("/").pop()?.split("?")[0] || "download";
      const filename = rawName.includes(".") ? rawName : `${rawName}.${ext || "bin"}`;
      candidates.push({ url: resolved, kind, ext, filename });
    } catch {
      // Ignore invalid URL
    }
  };

  // 1. Video / Audio / Source elements
  doc.querySelectorAll("video, video source").forEach((el) => {
    add(el.getAttribute("src"), "video");
  });
  doc.querySelectorAll("audio, audio source").forEach((el) => {
    add(el.getAttribute("src"), "audio");
  });

  // 2. Open Graph tags
  doc.querySelectorAll('meta[property="og:video"], meta[property="og:video:url"]').forEach((el) => {
    add(el.getAttribute("content"), "video");
  });
  doc.querySelectorAll('meta[property="og:audio"], meta[property="og:audio:url"]').forEach((el) => {
    add(el.getAttribute("content"), "audio");
  });

  // 3. Embedded media players (<iframe>, <embed>)
  doc.querySelectorAll("iframe[src], embed[src]").forEach((el) => {
    const raw = el.getAttribute("src");
    if (!raw) return;
    try {
      const resolved = new URL(raw, pageUrl).href;
      const lower = resolved.toLowerCase();
      if (
        lower.startsWith("http") &&
        !seen.has(resolved) &&
        (isMediaPlatformUrl(resolved) ||
          lower.includes("embed") ||
          lower.includes("player") ||
          lower.includes("video")) &&
        !lower.includes("recaptcha") &&
        !lower.includes("doubleclick") &&
        !lower.includes("googlesyndication")
      ) {
        seen.add(resolved);
        const host = new URL(resolved).hostname.replace(/^www\./, "");
        candidates.push({
          url: resolved,
          kind: "video",
          ext: "mp4",
          filename: `Embedded ${host}.mp4`,
        });
      }
    } catch {
      // Ignore invalid embed URL
    }
  });

  // 4. Anchor tags
  doc.querySelectorAll("a[href]").forEach((el) => {
    const href = el.getAttribute("href");
    if (href) add(href);
  });

  candidates.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);

  return {
    title: doc.title || "Current Page",
    resources: candidates.slice(0, MAX_CANDIDATES),
  };
}
