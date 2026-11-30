import { z } from "zod";

export const httpUrlSchema = z
  .string()
  .trim()
  .min(1, "Enter a URL.")
  .url("Enter a valid URL.")
  .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
    message: "Only http and https URLs are supported.",
  });

export function isValidHttpUrl(url: string): boolean {
  return httpUrlSchema.safeParse(url).success;
}

export function isMagnetUrl(url: string): boolean {
  return url.trim().toLowerCase().startsWith("magnet:?");
}

export function extractUrlFromInput(raw: string): string {
  const trimmed = raw.trim();

  // 1. Unwrap legacy download manager links (thunder://, flashget://, qqdl://)
  if (/^thunder:\/\//i.test(trimmed)) {
    try {
      const payload = trimmed.replace(/^thunder:\/\//i, "").split("&")[0].replace(/\/+$/, "");
      const decoded = atob(payload);
      if (decoded.startsWith("AA") && decoded.endsWith("ZZ")) {
        return decoded.slice(2, -2);
      }
    } catch {}
  }
  if (/^flashget:\/\//i.test(trimmed)) {
    try {
      const payload = trimmed.replace(/^flashget:\/\//i, "").split("&")[0].replace(/\/+$/, "");
      const decoded = atob(payload);
      return decoded.replace(/^\[FLASHGET\]/i, "").replace(/\[\/FLASHGET\]$/i, "").replace(/\[FLASHGET\]$/i, "");
    } catch {}
  }
  if (/^qqdl:\/\//i.test(trimmed)) {
    try {
      const payload = trimmed.replace(/^qqdl:\/\//i, "").split("&")[0].replace(/\/+$/, "");
      return atob(payload);
    } catch {}
  }

  if (/^https?:\/\//i.test(trimmed) || /^magnet:\?/i.test(trimmed)) {
    return trimmed;
  }
  // Extract src/data/href from pasted HTML embed code (<iframe src="...">, <video src="...">, <embed src="...">)
  const attrMatch = trimmed.match(/(?:src|data|href)\s*=\s*["']([^"']+)["']/i);
  if (attrMatch?.[1]) {
    const candidate = attrMatch[1].trim().replace(/&amp;/g, "&");
    if (candidate.startsWith("//")) return `https:${candidate}`;
    if (/^https?:\/\//i.test(candidate)) return candidate;
  }
  // Fall back to first http(s):// URL in pasted text
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>)\]}]+/i);
  if (urlMatch?.[0]) {
    return urlMatch[0].replace(/&amp;/g, "&");
  }
  return trimmed;
}

export function isValidDownloadUrl(url: string): boolean {
  const cleaned = extractUrlFromInput(url);
  return isMagnetUrl(cleaned) || isValidHttpUrl(cleaned);
}

export function guessCategoryId(
  filename: string
): "videos" | "audio" | "documents" | "images" | "archives" | "software" | "other" {
  const ext = (filename.match(/\.[a-z0-9]+$/i)?.[0] ?? "").toLowerCase();
  if ([".mp4", ".mkv", ".webm", ".mov", ".avi"].includes(ext)) return "videos";
  if ([".mp3", ".m4a", ".flac", ".opus", ".wav", ".aac"].includes(ext)) return "audio";
  if ([".pdf", ".doc", ".docx", ".txt", ".epub", ".csv", ".xlsx"].includes(ext)) return "documents";
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".fig"].includes(ext)) return "images";
  if ([".zip", ".7z", ".rar", ".tar", ".gz", ".xz"].includes(ext)) return "archives";
  if ([".exe", ".msi", ".dmg", ".pkg", ".appimage", ".deb", ".rpm"].includes(ext)) return "software";
  return "other";
}

// ─────────────────── settings schemas (IPC boundary validation) ───────────────────

export const notificationsSchema = z.object({
  completed: z.boolean(),
  failed: z.boolean(),
  queueCompleted: z.boolean(),
  attention: z.boolean(),
});

export const browserIntegrationSchema = z.object({
  chrome: z.boolean(),
  edge: z.boolean(),
  firefox: z.boolean(),
});

/** Mirrors the Rust `AppSettings` JSON exactly. Telemetry is not a field — it doesn't exist. */
export const appSettingsSchema = z.object({
  theme: z.enum(["light", "dark", "oled", "system"]),
  accent: z.enum(["aureate", "celadon", "fjord", "dusk"]),
  density: z.enum(["comfortable", "compact"]),
  animations: z.enum(["full", "reduced", "off"]),
  language: z.string(),
  startWithSystem: z.boolean(),
  startMinimized: z.boolean(),
  systemTray: z.boolean(),
  defaultPath: z.string(),
  askLocation: z.boolean(),
  autoCategorize: z.boolean(),
  maxConcurrent: z.number().int().min(1).max(20),
  maxConnectionsPerDownload: z.number().int().min(1).max(64),
  duplicateBehavior: z.enum(["ask", "rename", "overwrite", "skip"]),
  speedLimitEnabled: z.boolean(),
  speedLimitKBs: z.number().int().min(1),
  timeoutSeconds: z.number().int().min(1).max(600),
  retryAttempts: z.number().int().min(0).max(20),
  retryDelay: z.enum(["exponential", "fixed", "linear"]),
  connectionStrategy: z.enum(["conservative", "balanced", "aggressive"]),
  allowPrivateRedirects: z.boolean().optional(),
  notifications: notificationsSchema,
  soundEnabled: z.boolean().optional(),
  soundVolume: z.number().min(0).max(1).optional(),
  dropTargetEnabled: z.boolean().optional(),
  webRemoteEnabled: z.boolean().optional(),
  webRemotePort: z.number().int().min(1024).max(65535).optional(),
  webRemotePin: z.string().optional(),
  clipboardMonitor: z.boolean(),
  localHistory: z.boolean(),
  browserIntegration: browserIntegrationSchema,
  debugLogging: z.boolean(),
  customHeaders: z.string(),
  proxyEnabled: z.boolean(),
  proxyType: z.enum(["http", "https", "socks5"]),
  proxyHost: z.string(),
  proxyPort: z.number().int().min(0).max(65535),
  proxyAuth: z.boolean().optional(),
  proxyUser: z.string().optional(),
  proxyPass: z.string().optional(),
  maxTotalConnections: z.number().int().min(1).max(128),
  aria2Enabled: z.boolean().optional(),
  aria2Connections: z.number().int().min(1).max(32).optional(),
  aria2SplitSizeMb: z.number().int().min(1).max(50).optional(),
  extractSubtitles: z.boolean().optional(),
  subtitleLanguages: z.string().optional(),
  embedThumbnails: z.boolean().optional(),
  embedMetadata: z.boolean().optional(),
  sponsorblockEnabled: z.boolean().optional(),
  cookiesBrowser: z.string().optional(),
  useDownloadArchive: z.boolean().optional(),
  autoUpdateYtdlpOnError: z.boolean().optional(),
});

// Used by Settings → Advanced → Import Settings (real, validated).
export const settingsImportSchema = appSettingsSchema.partial();

// ─────────────────── queue schemas (IPC boundary validation) ───────────────────

export const queuePrioritySchema = z.enum(["low", "normal", "high"]);

export const downloadStatusSchema = z.enum([
  "queued",
  "analyzing",
  "waiting",
  "downloading",
  "paused",
  "retrying",
  "verifying",
  "merging",
  "completed",
  "failed",
  "cancelled",
]);

export const queueEntrySchema = z.object({
  itemId: z.string(),
  downloadId: z.string(),
  position: z.number().int(),
  priority: queuePrioritySchema,
  filename: z.string(),
  totalBytes: z.number().nullable(),
  status: downloadStatusSchema,
});

export const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 02:00.");

export const queueStateSchema = z.object({
  status: z.enum(["running", "paused", "idle"]),
  maxConcurrent: z.number().int().min(1),
  scheduledStartAt: z.string().nullable().optional(),
  scheduledStopAt: z.string().nullable().optional(),
  scheduleGrid: z.any().nullable().optional(),
  altSpeedLimitBytes: z.number().optional(),
  items: z.array(queueEntrySchema),
});

// ─────────────────── resolver schemas (IPC boundary validation) ───────────────────

export const formatSourceSchema = z.union([
  z.object({ kind: z.literal("direct"), url: z.string() }),
  z.object({ kind: z.literal("hls"), playlistUrl: z.string() }),
  z.object({ kind: z.literal("dash"), mpdUrl: z.string(), representationId: z.string() }),
  z.object({
    kind: z.literal("mediaExtractor"),
    url: z.string(),
    formatSpec: z.string(),
    convertToAudio: z.boolean(),
    audioFormat: z.string().nullable().optional(),
    clipStart: z.string().nullable().optional(),
    clipEnd: z.string().nullable().optional(),
  }),
  z.object({
    kind: z.literal("scribd"),
    url: z.string(),
    docId: z.string(),
    format: z.string(),
  }),
]);

export function isScribdUrl(url: string): boolean {
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host.includes("scribd.com");
  } catch {
    return url.toLowerCase().includes("scribd.com");
  }
}

export const analyzedFormatSchema = z.object({
  id: z.string(),
  group: z.enum(["video", "audio", "document", "image", "archive", "software", "other"]).or(z.string().transform(() => "other" as const)),
  label: z.string(),
  container: z.string(),
  sizeBytes: z.number().nullable().optional().transform((v) => v ?? null),
  sizeIsEstimate: z.boolean().optional().default(false),
  tag: z.string().nullable().optional().transform((v) => v ?? null),
  durationSeconds: z.number().nullable().optional().transform((v) => v ?? null),
  source: formatSourceSchema,
});

export const analyzedResourceSchema = z.object({
  title: z.string(),
  filename: z.string(),
  mimeType: z.string().nullable().optional().transform((v) => v ?? null),
  finalUrl: z.string(),
  durationSeconds: z.number().nullable().optional().transform((v) => v ?? null),
  formats: z.array(analyzedFormatSchema).min(1),
});

// ─────────────────── browser integration schemas ───────────────────

export const browserStatusSchema = z.object({
  browsers: z.array(
    z.object({
      browser: z.enum(["chrome", "chromium", "brave", "edge", "firefox"]),
      displayName: z.string().optional().default(""),
      osInstalled: z.boolean().optional().default(true),
      installed: z.boolean(),
      connected: z.boolean(),
    })
  ),
  chromeExtensionId: z.string().nullable(),
});

// ─────────────────── statistics schemas ───────────────────

export const statDaySchema = z.object({
  date: z.string(),
  downloadedBytes: z.number(),
  completed: z.number(),
  failed: z.number(),
  averageSpeed: z.number(),
  peakSpeed: z.number(),
});

export const statisticsSchema = z.object({
  days: z.array(statDaySchema),
  totalBytes: z.number(),
  completed: z.number(),
  failed: z.number(),
  averageSpeed: z.number(),
  peakSpeed: z.number(),
});

