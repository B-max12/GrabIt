import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauri, tauriInvoke } from "./tauri";
import type { CategoryId, ChunkProgress, Download, DownloadStatus } from "@/types/download";
import type { FormatSource } from "@/types/media";

export interface DownloadRecordDto {
  id: string;
  url: string;
  filename: string;
  destination: string;
  file_size: number | null;
  downloaded_bytes: number;
  status: string;
  category: string;
  mime_type: string | null;
  etag: string | null;
  last_modified: string | null;
  error_message: string | null;
  error_code: string | null;
  retries: number;
  max_retries: number;
  connections: number;
  speed: number;
  eta: number | null;
  checksum_algorithm: string | null;
  checksum_expected: string | null;
  checksum_verified: number;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
  speed_limit_bytes?: number | null;
}

export interface ProgressEventPayload {
  id: string;
  downloaded_bytes?: number;
  downloadedBytes?: number;
  total_bytes?: number | null;
  totalBytes?: number | null;
  speed: number;
  eta: number | null;
  percent: number;
  active_connections?: number;
  activeConnections?: number;
  chunks?: ChunkProgress[];
}

export interface StatusChangeEventPayload {
  id: string;
  status: string;
  retryInSec?: number;
  attempt?: number;
  maxRetries?: number;
}

export function normalizeCategory(cat?: string | null): CategoryId {
  if (!cat) return "other";
  const c = cat.toLowerCase().trim();
  if (c === "video" || c === "videos") return "videos";
  if (c === "audio") return "audio";
  if (c === "document" || c === "documents" || c === "doc" || c === "docs") return "documents";
  if (c === "image" || c === "images") return "images";
  if (c === "archive" || c === "archives") return "archives";
  if (c === "software") return "software";
  return "other";
}

export function fromRecord(rec: DownloadRecordDto): Download {
  return {
    id: rec.id,
    url: rec.url,
    filename: rec.filename,
    destinationPath: rec.destination,
    categoryId: normalizeCategory(rec.category),
    status: (rec.status as DownloadStatus) || "queued",
    mimeType: rec.mime_type ?? undefined,
    totalBytes: rec.file_size ?? undefined,
    downloadedBytes: rec.downloaded_bytes,
    speedBps: rec.speed,
    etaSeconds: rec.eta,
    supportsResume: true,
    connectionCount: rec.connections,
    checksum: rec.checksum_expected ?? undefined,
    checksumAlgorithm: rec.checksum_algorithm ?? undefined,
    checksumVerified: rec.checksum_verified === 1,
    etag: rec.etag ?? undefined,
    lastModified: rec.last_modified ?? undefined,
    errorCode: rec.error_code ?? undefined,
    errorMessage: rec.error_message ?? undefined,
    speedLimitBytes: rec.speed_limit_bytes ?? undefined,
    retryAttempt: rec.retries,
    maxRetries: rec.max_retries,
    createdAt: new Date(rec.created_at < 1e11 ? rec.created_at * 1000 : rec.created_at).toISOString(),
    updatedAt: new Date(rec.updated_at < 1e11 ? rec.updated_at * 1000 : rec.updated_at).toISOString(),
    completedAt: rec.completed_at
      ? new Date(rec.completed_at < 1e11 ? rec.completed_at * 1000 : rec.completed_at).toISOString()
      : undefined,
  };
}

export async function startDownload(params: {
  url: string;
  destinationDir?: string;
  filename?: string;
  checksum?: { algorithm: string; expected: string };
  speedLimitKBs?: number;
  source?: FormatSource;
}): Promise<string> {
  return tauriInvoke<string>("start_download", {
    url: params.url,
    destinationDir: params.destinationDir,
    filename: params.filename,
    checksum: params.checksum,
    speedLimitKbS: params.speedLimitKBs,
    source: params.source,
  });
}

export async function createQueuedDownload(params: {
  url: string;
  destinationDir?: string;
  filename?: string;
  source?: FormatSource;
}): Promise<string> {
  return tauriInvoke<string>("create_queued_download", {
    url: params.url,
    destinationDir: params.destinationDir,
    filename: params.filename,
    source: params.source,
  });
}

export async function restartDownload(
  id: string,
  speedLimitKBs?: number
): Promise<Download> {
  const rec = await tauriInvoke<DownloadRecordDto>("restart_download", {
    id,
    speedLimitKbS: speedLimitKBs,
  });
  return fromRecord(rec);
}

export function pauseDownload(id: string): Promise<void> {
  return tauriInvoke<void>("pause_download", { id });
}

export function resumeDownload(id: string): Promise<void> {
  return tauriInvoke<void>("resume_download", { id });
}

export function cancelDownload(id: string): Promise<void> {
  return tauriInvoke<void>("cancel_download", { id });
}

export function deleteDownload(id: string): Promise<void> {
  return tauriInvoke<void>("delete_download", { id });
}

export async function listDownloads(status?: string): Promise<Download[]> {
  const list = await tauriInvoke<DownloadRecordDto[]>("list_downloads", { status });
  return list.map(fromRecord);
}

export interface SearchDownloadsParams {
  query: string;
  statusFilter?: string;
  categoryFilter?: string;
  dateFrom?: number;
  dateTo?: number;
  limit?: number;
  offset?: number;
}

export async function searchDownloads(params: SearchDownloadsParams): Promise<Download[]> {
  const list = await tauriInvoke<DownloadRecordDto[]>("search_downloads", {
    query: params.query,
    statusFilter: params.statusFilter ?? null,
    categoryFilter: params.categoryFilter ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
    limit: params.limit ?? 50,
    offset: params.offset ?? 0,
  });
  return list.map(fromRecord);
}

export async function getDownload(id: string): Promise<Download> {
  const rec = await tauriInvoke<DownloadRecordDto>("get_download", { id });
  return fromRecord(rec);
}

export function updateDownloadCategory(id: string, category: string): Promise<void> {
  return tauriInvoke<void>("update_download_category", { id, category });
}

export function setDownloadSpeedLimit(
  id: string,
  speedLimitKBs: number | null
): Promise<void> {
  return tauriInvoke<void>("set_download_speed_limit", { id, speedLimitKBs });
}

export function subscribeDownloadEvents(callbacks: {
  onProgress?: (payload: ProgressEventPayload) => void;
  onStatusChange?: (payload: StatusChangeEventPayload) => void;
  onComplete?: (id: string) => void;
}): () => void {
  if (!isTauri()) return () => {};

  const unlistenPromises = [
    callbacks.onProgress
      ? listen<ProgressEventPayload>("download-progress", (e) => callbacks.onProgress!(e.payload))
      : Promise.resolve(() => {}),
    callbacks.onStatusChange
      ? listen<StatusChangeEventPayload>("download-status-change", (e) =>
          callbacks.onStatusChange!(e.payload)
        )
      : Promise.resolve(() => {}),
    callbacks.onComplete
      ? listen<string>("download-complete", (e) => callbacks.onComplete!(e.payload))
      : Promise.resolve(() => {}),
  ];

  let unlisteners: UnlistenFn[] = [];
  Promise.all(unlistenPromises).then((fns) => {
    unlisteners = fns;
  });

  return () => {
    unlisteners.forEach((fn) => fn());
  };
}

export interface VerificationResult {
  algorithm: string;
  computed: string;
  expected: string;
  matches: boolean;
  bytesHashed: number;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  existingId?: string;
  existingFilename?: string;
  existingStatus?: string;
  matchType?: "url" | "file_db" | "file_disk";
  existingPath?: string;
  suggestedFilename?: string;
}

export function checkDuplicate(
  url: string,
  filename?: string,
  destinationDir?: string
): Promise<DuplicateCheckResult> {
  return tauriInvoke<DuplicateCheckResult>("check_duplicate", {
    url,
    filename: filename ?? null,
    destinationDir: destinationDir ?? null,
  });
}

export function verifyDownloadHash(
  id: string,
  algorithm?: string,
  expected?: string
): Promise<VerificationResult> {
  return tauriInvoke<VerificationResult>("verify_download_hash", {
    id,
    algorithm: algorithm ?? null,
    expected: expected ?? null,
  });
}

