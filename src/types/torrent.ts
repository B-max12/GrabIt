export interface TorrentFileEntry {
  index: number;
  path: string;
  sizeBytes: number;
  selected: boolean;
}

export interface TorrentInfo {
  infoHash: string;
  name: string;
  totalSize: number;
  pieceLength: number;
  pieceCount: number;
  files: TorrentFileEntry[];
  trackers: string[];
}

export interface PeerInfo {
  addr: string;
  client: string;
  downSpeedBps: number;
  upSpeedBps: number;
  progressPercent: number;
}
