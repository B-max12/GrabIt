import { useEffect, useState } from "react";
import {
  ListVideo,
  CheckSquare,
  Square,
  Music,
  Film,
  FolderOpen,
  Loader2,
  Subtitles,
  Image as ImageIcon,
  Check,
  Search,
  Hash,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useUiStore } from "@/stores/uiStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import { analyzePlaylist, batchQueueDownloads } from "@/services/playlistService";
import { pickFolder } from "@/services/systemService";
import { tauriCommandError } from "@/services/tauri";
import { formatDuration } from "@/utils/formatDuration";
import { cn } from "@/lib/utils";
import type { PlaylistInfo, BatchDownloadItem } from "@/types/media";

type QualityPreset = "best" | "4k" | "1440p" | "1080p" | "720p" | "480p" | "mp3" | "m4a" | "flac" | "opus";

export function PlaylistDialog() {
  const open = useUiStore((s) => s.playlistDialogOpen);
  const setOpen = useUiStore((s) => s.setPlaylistDialogOpen);
  const playlistUrl = useUiStore((s) => s.playlistDialogUrl);
  const defaultPath = useSettingsStore((s) => s.defaultPath);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistInfo | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());

  const [preset, setPreset] = useState<QualityPreset>("best");
  const [extractSubs, setExtractSubs] = useState(false);
  const [subLangs, setSubLangs] = useState("en");
  const [embedThumb, setEmbedThumb] = useState(false);
  const [autoNumber, setAutoNumber] = useState(true);
  const [saveInSubfolder, setSaveInSubfolder] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [rangeInput, setRangeInput] = useState("");
  const [destinationDir, setDestinationDir] = useState<string | null>(null);
  const [queueing, setQueueing] = useState(false);

  useEffect(() => {
    if (!open || !playlistUrl) {
      setPlaylist(null);
      setSelectedIndices(new Set());
      setError(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    analyzePlaylist(playlistUrl)
      .then((info) => {
        if (!isMounted) return;
        setPlaylist(info);
        setSelectedIndices(new Set(info.entries.map((_, i) => i)));
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(tauriCommandError(err).message);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, playlistUrl]);

  const toggleSelectAll = () => {
    if (!playlist) return;
    if (selectedIndices.size === playlist.entries.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(playlist.entries.map((_, i) => i)));
    }
  };

  const toggleIndex = (idx: number) => {
    const next = new Set(selectedIndices);
    if (next.has(idx)) {
      next.delete(idx);
    } else {
      next.add(idx);
    }
    setSelectedIndices(next);
  };

  const handlePickFolder = async () => {
    const selected = await pickFolder();
    if (selected) {
      setDestinationDir(selected);
    }
  };

  const applyRange = () => {
    if (!playlist) return;
    const match = rangeInput.trim().match(/^(\d+)\s*[-:]\s*(\d+)$/);
    if (!match) {
      toast({ title: "Enter a range like 1-10", variant: "error" });
      return;
    }
    const start = Math.max(1, parseInt(match[1], 10));
    const end = Math.min(playlist.entries.length, parseInt(match[2], 10));
    if (start > end) return;
    const next = new Set<number>();
    for (let i = start - 1; i < end; i++) {
      next.add(i);
    }
    setSelectedIndices(next);
  };

  const handleQueueAll = async () => {
    if (!playlist || selectedIndices.size === 0) return;

    setQueueing(true);
    try {
      const isAudio = ["mp3", "m4a", "flac", "opus"].includes(preset);
      let formatSpec: string | undefined;

      if (preset === "best") {
        formatSpec = "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4] / bv*+ba/b";
      } else if (preset === "4k") {
        formatSpec = "bv*[height<=2160][ext=mp4]+ba[ext=m4a]/bv*[height<=2160]+ba/b[height<=2160] / bv*+ba/b";
      } else if (preset === "1440p") {
        formatSpec = "bv*[height<=1440][ext=mp4]+ba[ext=m4a]/bv*[height<=1440]+ba/b[height<=1440] / bv*+ba/b";
      } else if (preset === "1080p") {
        formatSpec = "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4] / bv*+ba/b";
      } else if (preset === "720p") {
        formatSpec = "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4] / bv*+ba/b";
      } else if (preset === "480p") {
        formatSpec = "bv*[height<=480][ext=mp4]+ba[ext=m4a]/b[height<=480][ext=mp4] / bv*+ba/b";
      }

      const items: BatchDownloadItem[] = playlist.entries
        .map((entry, idx) => ({ entry, idx }))
        .filter(({ idx }) => selectedIndices.has(idx))
        .map(({ entry, idx }) => ({
          url: entry.url,
          title: autoNumber ? `${String(idx + 1).padStart(2, "0")} ${entry.title}` : entry.title,
          formatSpec,
          convertToAudio: isAudio,
          audioFormat: isAudio ? preset : undefined,
          extractSubtitles: extractSubs,
          subtitleLanguages: extractSubs ? subLangs : undefined,
          embedThumbnail: embedThumb,
        }));

      const baseDir = (destinationDir ?? defaultPath).trim();
      const safeFolder =
        playlist.title
          .replace(/[\\/?%*:|"<>_]+/g, " ")
          .replace(/\s+/g, " ")
          .trim() || "Playlist";
      const sep = baseDir.includes("\\") ? "\\" : "/";
      const effectiveDir =
        saveInSubfolder && baseDir
          ? `${baseDir.replace(/[\\/]+$/, "")}${sep}${safeFolder}`
          : baseDir;

      const queuedIds = await batchQueueDownloads({
        items,
        destinationDir: effectiveDir,
      });

      toast({
        title: "Playlist added to queue",
        description: `Queued ${queuedIds.length} items from "${playlist.title}"`,
      });

      setOpen(false);
    } catch (err) {
      toast({
        title: "Failed to queue playlist",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setQueueing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !queueing && setOpen(o)}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col p-6 gap-0 overflow-hidden">
        <DialogHeader className="pb-3 border-b border-border/40 shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-accent/10 text-accent">
              <ListVideo className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-semibold tracking-tight">
                Playlist & Batch Downloader
              </DialogTitle>
              <DialogDescription className="text-xs text-text-muted">
                Extract and queue multiple media items with synchronized quality and audio options.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {loading && (
          <div className="flex flex-col items-center justify-center py-20 space-y-3">
            <Loader2 className="w-8 h-8 text-accent animate-spin" />
            <p className="text-sm font-medium text-text-primary">Inspecting playlist metadata...</p>
            <p className="text-xs text-text-muted">Extracting video and audio tracks via yt-dlp</p>
          </div>
        )}

        {error && !loading && (
          <div className="py-12 px-6 flex flex-col items-center justify-center text-center space-y-3">
            <div className="p-3 rounded-full bg-red-500/10 text-red-400">
              <ListVideo className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-text-primary">Playlist Extraction Failed</h3>
            <p className="text-xs text-text-muted max-w-md">{error}</p>
            <Button variant="secondary" size="sm" onClick={() => setOpen(false)}>
              Close
            </Button>
          </div>
        )}

        {!loading && !error && playlist && (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden pt-4 space-y-4">
            {/* Playlist Header Info */}
            <div className="flex items-center gap-4 p-3 rounded-xl bg-surface-subtle border border-border/30 shrink-0">
              {playlist.thumbnailUrl ? (
                <img
                  src={playlist.thumbnailUrl}
                  alt={playlist.title}
                  className="w-20 h-14 object-cover rounded-md bg-surface-base shadow-sm shrink-0"
                />
              ) : (
                <div className="w-20 h-14 rounded-md bg-surface-base flex items-center justify-center text-text-muted shrink-0">
                  <ListVideo className="w-6 h-6" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold text-sm text-text-primary truncate" title={playlist.title}>
                  {playlist.title}
                </h4>
                <div className="flex items-center gap-2 mt-1">
                  {playlist.uploader && (
                    <span className="text-xs text-text-muted truncate max-w-[200px]">
                      {playlist.uploader}
                    </span>
                  )}
                  <Badge variant="secondary" className="text-[11px] px-1.5 py-0">
                    {playlist.totalEntries} items
                  </Badge>
                </div>
              </div>
            </div>

            {/* Batch Download Settings Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 shrink-0">
              {/* Quality Preset */}
              <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border/30 space-y-2">
                <Label className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                  <Film className="w-3.5 h-3.5 text-accent" /> Quality &amp; Format Preset
                </Label>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      ["best", "Best"],
                      ["4k", "4K"],
                      ["1440p", "1440p"],
                      ["1080p", "1080p"],
                      ["720p", "720p"],
                      ["480p", "480p"],
                      ["mp3", "MP3"],
                      ["m4a", "M4A"],
                      ["flac", "FLAC"],
                      ["opus", "OPUS"],
                    ] as const
                  ).map(([val, label]) => (
                    <Button
                      key={val}
                      type="button"
                      variant={preset === val ? "default" : "secondary"}
                      size="sm"
                      className="text-[11px] h-7 px-1.5 flex items-center gap-1"
                      onClick={() => setPreset(val)}
                    >
                      {["mp3", "m4a", "flac", "opus"].includes(val) && <Music className="w-2.5 h-2.5 shrink-0" />}
                      {label}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Destination Directory */}
              <div className="p-3 rounded-xl bg-surface-subtle/50 border border-border/30 space-y-2">
                <Label className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-accent" /> Destination Folder
                </Label>
                <div className="flex gap-1.5">
                  <Input
                    readOnly
                    value={destinationDir ?? defaultPath}
                    className="h-7 text-xs bg-surface-base"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-7 px-2 shrink-0"
                    onClick={handlePickFolder}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Subtitles & Thumbnails Options */}
            <div className="flex flex-wrap items-center justify-between gap-4 px-3 py-2 rounded-xl bg-surface-subtle/40 border border-border/30 text-xs shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Switch
                    id="extract-subs"
                    checked={extractSubs}
                    onCheckedChange={setExtractSubs}
                  />
                  <Label htmlFor="extract-subs" className="cursor-pointer flex items-center gap-1">
                    <Subtitles className="w-3.5 h-3.5 text-text-muted" /> Subtitles
                  </Label>
                </div>
                {extractSubs && (
                  <Input
                    value={subLangs}
                    onChange={(e) => setSubLangs(e.target.value)}
                    placeholder="en,es,ja"
                    className="h-6 w-24 text-xs py-0 px-2 bg-surface-base"
                    title="Comma-separated subtitle languages"
                  />
                )}
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="embed-thumb"
                  checked={embedThumb}
                  onCheckedChange={setEmbedThumb}
                />
                <Label htmlFor="embed-thumb" className="cursor-pointer flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5 text-text-muted" /> Cover Art
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="auto-number"
                  checked={autoNumber}
                  onCheckedChange={setAutoNumber}
                />
                <Label htmlFor="auto-number" className="cursor-pointer flex items-center gap-1">
                  <Hash className="w-3.5 h-3.5 text-text-muted" /> 01 - Number
                </Label>
              </div>

              <div className="flex items-center gap-2">
                <Switch
                  id="save-subfolder"
                  checked={saveInSubfolder}
                  onCheckedChange={setSaveInSubfolder}
                />
                <Label htmlFor="save-subfolder" className="cursor-pointer flex items-center gap-1">
                  <FolderOpen className="w-3.5 h-3.5 text-text-muted" /> Subfolder
                </Label>
              </div>
            </div>

            {/* Search, Range, & Selection Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 shrink-0">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={toggleSelectAll}
                  className="h-6 px-1.5 text-xs text-text-muted hover:text-text-primary flex items-center gap-1"
                >
                  {selectedIndices.size === playlist.entries.length ? (
                    <CheckSquare className="w-3.5 h-3.5 text-accent" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  {selectedIndices.size === playlist.entries.length
                    ? "Deselect All"
                    : "Select All"}
                </Button>
                <span className="text-xs text-text-muted">
                  ({selectedIndices.size}/{playlist.entries.length})
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative">
                  <Search className="w-3 h-3 text-text-muted absolute left-2 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter tracks…"
                    className="h-7 w-36 pl-6 text-xs bg-surface-base"
                  />
                </div>
                <Input
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyRange();
                  }}
                  placeholder="1-10"
                  className="h-7 w-16 text-xs font-mono bg-surface-base"
                />
                <Button type="button" variant="secondary" size="sm" className="h-7 px-2 text-xs" onClick={applyRange}>
                  Range
                </Button>
              </div>
            </div>

            {/* Scrollable Items List */}
            <div className="flex-1 overflow-y-auto space-y-1 pr-1 border border-border/20 rounded-xl p-1 bg-surface-base/50">
              {playlist.entries.map((entry, idx) => {
                if (
                  searchQuery.trim() &&
                  !entry.title.toLowerCase().includes(searchQuery.trim().toLowerCase())
                ) {
                  return null;
                }
                const isSelected = selectedIndices.has(idx);
                return (
                  <div
                    key={entry.id || idx}
                    onClick={() => toggleIndex(idx)}
                    className={cn(
                      "flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors border text-left",
                      isSelected
                        ? "bg-accent/5 border-accent/20 hover:bg-accent/10"
                        : "bg-surface-subtle/30 border-transparent hover:bg-surface-subtle opacity-60"
                    )}
                  >
                    <div className="w-5 text-center text-xs font-mono text-text-muted shrink-0">
                      {idx + 1}
                    </div>

                    <div
                      className={cn(
                        "w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors",
                        isSelected
                          ? "bg-accent border-accent text-surface-base"
                          : "border-border-strong bg-surface-base"
                      )}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>

                    {entry.thumbnailUrl ? (
                      <img
                        src={entry.thumbnailUrl}
                        alt=""
                        className="w-12 h-8 object-cover rounded bg-surface-subtle shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-8 rounded bg-surface-subtle flex items-center justify-center shrink-0 text-text-muted">
                        <Film className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-text-primary truncate">
                        {entry.title}
                      </p>
                      {entry.uploader && (
                        <p className="text-[11px] text-text-muted truncate">{entry.uploader}</p>
                      )}
                    </div>

                    {entry.duration != null && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 shrink-0 font-mono">
                        {formatDuration(entry.duration)}
                      </Badge>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <DialogFooter className="pt-3 border-t border-border/40 shrink-0 mt-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOpen(false)}
            disabled={queueing}
          >
            Cancel
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={handleQueueAll}
            disabled={loading || !!error || !playlist || selectedIndices.size === 0 || queueing}
            className="flex items-center gap-1.5"
          >
            {queueing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Queueing...
              </>
            ) : (
              <>Queue {selectedIndices.size} Downloads</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
