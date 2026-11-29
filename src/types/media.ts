export type FormatSource =
  | { kind: "direct"; url: string }
  | { kind: "hls"; playlistUrl: string }
  | { kind: "dash"; mpdUrl: string; representationId: string }
  | {
      kind: "mediaExtractor";
      url: string;
      formatSpec: string;
      convertToAudio: boolean;
      audioFormat?: string | null;
      clipStart?: string | null;
      clipEnd?: string | null;
    }
  | {
      kind: "scribd";
      url: string;
      docId: string;
      format: string;
    };

export function formatSourceUrl(source: FormatSource): string {
  switch (source.kind) {
    case "direct":
      return source.url;
    case "hls":
      return source.playlistUrl;
    case "dash":
      return source.mpdUrl;
    case "mediaExtractor":
      return source.url;
    case "scribd":
      return source.url;
  }
}

export interface AnalyzedFormat {
  id: string;
  group: "video" | "audio" | "document" | "image" | "archive" | "software" | "other";
  label: string;
  container: string;
  sizeBytes: number | null;
  sizeIsEstimate: boolean;
  tag: string | null;
  durationSeconds: number | null;
  source: FormatSource;
}

export interface AnalyzedResource {
  title: string;
  filename: string;
  mimeType: string | null;
  finalUrl: string;
  durationSeconds: number | null;
  formats: AnalyzedFormat[];
}

export interface PlaylistEntry {
  index: number;
  id: string;
  title: string;
  url: string;
  duration?: number | null;
  thumbnailUrl?: string | null;
  uploader?: string | null;
}

export interface PlaylistInfo {
  id: string;
  title: string;
  uploader?: string | null;
  thumbnailUrl?: string | null;
  totalEntries: number;
  entries: PlaylistEntry[];
}

export interface BatchDownloadItem {
  url: string;
  title: string;
  formatSpec?: string;
  convertToAudio: boolean;
  audioFormat?: string;
  extractSubtitles: boolean;
  subtitleLanguages?: string;
  embedThumbnail: boolean;
}

export interface BatchQueuePlaylistPayload {
  items: BatchDownloadItem[];
  destinationDir?: string;
}
