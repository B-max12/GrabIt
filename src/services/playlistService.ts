import { tauriInvoke } from "./tauri";
import type { PlaylistInfo, BatchQueuePlaylistPayload } from "@/types/media";

export async function checkPlaylistUrl(url: string): Promise<boolean> {
  return tauriInvoke<boolean>("check_playlist_url", { url });
}

export async function analyzePlaylist(url: string): Promise<PlaylistInfo> {
  return tauriInvoke<PlaylistInfo>("analyze_playlist", { url });
}

export async function batchQueueDownloads(payload: BatchQueuePlaylistPayload): Promise<string[]> {
  return tauriInvoke<string[]>("batch_queue_downloads", { payload });
}
