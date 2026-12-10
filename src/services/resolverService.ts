import { tauriInvoke } from "./tauri";
import { analyzedResourceSchema } from "@/utils/validators";
import type { AnalyzedFormat, AnalyzedResource, FormatSource } from "@/types/media";

export type { AnalyzedFormat, AnalyzedResource, FormatSource };

function parseAnalyzedResource(raw: unknown): AnalyzedResource {
  const parsed = analyzedResourceSchema.safeParse(raw);
  if (!parsed.success) {
    console.warn("[grabit] analyzer response schema warning", parsed.error.issues);
    const fallback = raw as AnalyzedResource;
    if (fallback && Array.isArray(fallback.formats) && fallback.formats.length > 0) {
      return fallback;
    }
    throw Object.assign(new Error("No downloadable formats were found for this resource."), {
      code: "NO_FORMATS",
    });
  }
  if (parsed.data.formats.length === 0) {
    throw Object.assign(new Error("No downloadable formats were found for this URL."), {
      code: "NO_FORMATS",
    });
  }
  return parsed.data;
}

/**
 * Real URL analysis (Rust resolver pipeline). Throws typed errors for
 * protected / not-found / unsupported URLs — callers map them to dialog states.
 */
export async function analyzeUrl(url: string): Promise<AnalyzedResource> {
  const raw = await tauriInvoke<unknown>("analyze_url", { url });
  return parseAnalyzedResource(raw);
}

/**
 * Launches a local headless Chromium-based browser over CDP to render JS-heavy
 * streaming pages and intercept live HLS (.m3u8), DASH (.mpd), and direct media streams.
 */
export async function deepSniffUrl(url: string): Promise<AnalyzedResource> {
  const raw = await tauriInvoke<unknown>("deep_sniff_url", { url });
  return parseAnalyzedResource(raw);
}
