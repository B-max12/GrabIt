import { listen } from "@tauri-apps/api/event";
import { isTauri, tauriInvoke } from "./tauri";

export type ConvertPresetId =
  | "mp4_universal"
  | "webm_vp9"
  | "mkv_copy"
  | "mp3_320"
  | "m4a_256"
  | "flac_lossless"
  | "wav_pcm"
  | "compress_8mb"
  | "compress_25mb"
  | "compress_50mb";

export interface MediaProbeInfo {
  path: string;
  sizeBytes: number;
  durationSeconds?: number | null;
  resolution?: string | null;
  videoCodec?: string | null;
  audioCodec?: string | null;
  ffmpegAvailable: boolean;
}

export interface ConvertMediaRequest {
  jobId: string;
  inputPath: string;
  preset: ConvertPresetId;
  trimStart?: string;
  trimEnd?: string;
  outputDir?: string;
}

export interface ConvertMediaProgress {
  jobId: string;
  percent: number;
  speed: string;
  outTimeSeconds: number;
  status: string;
}

export interface ConvertMediaResult {
  outputPath: string;
  outputFilename: string;
  outputSizeBytes: number;
  durationSeconds?: number | null;
}

export async function probeMediaFile(path: string): Promise<MediaProbeInfo> {
  return tauriInvoke<MediaProbeInfo>("probe_media_file", { path });
}

export async function convertMediaFile(request: ConvertMediaRequest): Promise<ConvertMediaResult> {
  return tauriInvoke<ConvertMediaResult>("convert_media_file", { request });
}

export async function openLocalPath(path: string, revealParent = false): Promise<void> {
  return tauriInvoke<void>("open_local_path", { path, revealParent });
}

export function subscribeConvertProgress(
  onProgress: (payload: ConvertMediaProgress) => void
): () => void {
  if (!isTauri()) return () => {};
  let active = true;
  let unlistenFn: (() => void) | null = null;
  void listen<ConvertMediaProgress>("media-convert-progress", (event) => {
    if (active) onProgress(event.payload);
  }).then((fn) => {
    if (!active) fn();
    else unlistenFn = fn;
  });
  return () => {
    active = false;
    if (unlistenFn) unlistenFn();
  };
}
