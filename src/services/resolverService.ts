import { tauriInvoke } from "./tauri";
import { analyzedResourceSchema } from "@/utils/validators";
import type { AnalyzedFormat, AnalyzedResource, FormatSource } from "@/types/media";

export type { AnalyzedFormat, AnalyzedResource, FormatSource };

/**
 * Real URL analysis (Rust resolver pipeline). Throws typed errors for
 * protected / not-found / unsupported URLs — callers map them to dialog states.
 */
export async function analyzeUrl(url: string): Promise<AnalyzedResource> {
  const raw = await tauriInvoke<unknown>("analyze_url", { url });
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
