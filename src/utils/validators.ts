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
  theme: z.enum(["light", "dark", "system"]),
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
  notifications: notificationsSchema,
  clipboardMonitor: z.boolean(),
  localHistory: z.boolean(),
  browserIntegration: browserIntegrationSchema,
  debugLogging: z.boolean(),
  customHeaders: z.string(),
  proxyEnabled: z.boolean(),
  proxyType: z.enum(["http", "https", "socks5"]),
  proxyHost: z.string(),
  proxyPort: z.number().int().min(0).max(65535),
  maxTotalConnections: z.number().int().min(1).max(128),
});

// Used by Settings → Advanced → Import Settings (real, validated).
export const settingsImportSchema = appSettingsSchema.partial();
