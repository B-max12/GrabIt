import { tauriInvoke } from "./tauri";
import type { TorrentInfo, PeerInfo } from "@/types/torrent";

export async function parseTorrent(input: string): Promise<TorrentInfo> {
  return tauriInvoke<TorrentInfo>("parse_torrent", { input });
}

export async function getTorrentPeers(downloadId: string): Promise<PeerInfo[]> {
  return tauriInvoke<PeerInfo[]>("get_torrent_peers", { downloadId });
}

export async function startTorrentDownload(
  info: TorrentInfo,
  destinationDir?: string
): Promise<string> {
  return tauriInvoke<string>("start_torrent_download", {
    info,
    destinationDir: destinationDir || null,
  });
}
