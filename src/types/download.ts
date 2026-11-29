export type DownloadStatus =
  | "queued"
  | "analyzing"
  | "waiting"
  | "downloading"
  | "paused"
  | "retrying"
  | "verifying"
  | "merging"
  | "completed"
  | "failed"
  | "cancelled";

export const STATUS_LABELS: Record<DownloadStatus, string> = {
  queued: "Queued",
  analyzing: "Analyzing",
  waiting: "Waiting",
  downloading: "Downloading",
  paused: "Paused",
  retrying: "Retrying",
  verifying: "Verifying",
  merging: "Merging",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export type CategoryId = "videos" | "audio" | "documents" | "images" | "archives" | "software" | "other";

export interface Category {
  id: CategoryId;
  name: string;
  defaultPath: string;
}

export const CATEGORIES: Category[] = [
  { id: "videos", name: "Videos", defaultPath: "~/Downloads/Videos" },
  { id: "audio", name: "Audio", defaultPath: "~/Downloads/Audio" },
  { id: "documents", name: "Documents", defaultPath: "~/Downloads/Documents" },
  { id: "images", name: "Images", defaultPath: "~/Downloads/Images" },
  { id: "archives", name: "Archives", defaultPath: "~/Downloads/Archives" },
  { id: "software", name: "Software", defaultPath: "~/Downloads/Software" },
  { id: "other", name: "Other", defaultPath: "~/Downloads" },
];

export function categoryById(id: string): Category | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export interface ChunkProgress {
  index: number;
  startByte: number;
  endByte: number;
  currentByte: number;
  speed: number;
  status: string;
}

export interface Download {
  id: string;
  url: string;
  finalUrl?: string;
  filename: string;
  destinationPath: string;
  categoryId: CategoryId;
  status: DownloadStatus;
  mimeType?: string;
  fileExtension?: string;
  totalBytes?: number;
  downloadedBytes: number;
  progressPercent?: number;
  speedBps: number;
  etaSeconds?: number | null;
  supportsResume: boolean;
  connectionCount: number;
  activeConnections?: number;
  chunks?: ChunkProgress[];
  checksum?: string;
  checksumAlgorithm?: string;
  checksumVerified?: boolean;
  etag?: string;
  lastModified?: string;
  errorCode?: string;
  errorMessage?: string;
  speedLimitBytes?: number | null;
  retryInSec?: number;
  retryAttempt?: number;
  maxRetries?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}
