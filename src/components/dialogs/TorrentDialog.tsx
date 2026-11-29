import { useEffect, useState } from "react";
import {
  Layers,
  CheckSquare,
  Square,
  FolderOpen,
  Loader2,
  HardDrive,
  Radio,
  FileBox,
  Hash,
  Download,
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
import { useUiStore } from "@/stores/uiStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import { parseTorrent, startTorrentDownload } from "@/services/torrentService";
import { pickFolder } from "@/services/systemService";
import { tauriCommandError } from "@/services/tauri";
import { formatBytes } from "@/utils/formatBytes";
import { cn } from "@/lib/utils";
import type { TorrentInfo } from "@/types/torrent";

export function TorrentDialog() {
  const open = useUiStore((s) => s.torrentDialogOpen);
  const setOpen = useUiStore((s) => s.setTorrentDialogOpen);
  const torrentUrl = useUiStore((s) => s.torrentDialogUrl);
  const defaultPath = useSettingsStore((s) => s.defaultPath);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [torrent, setTorrent] = useState<TorrentInfo | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [destinationDir, setDestinationDir] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open || !torrentUrl) {
      setTorrent(null);
      setSelectedIndices(new Set());
      setError(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    parseTorrent(torrentUrl)
      .then((info) => {
        if (!isMounted) return;
        setTorrent(info);
        setSelectedIndices(new Set(info.files.map((_, i) => i)));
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
  }, [open, torrentUrl]);

  const toggleSelectAll = () => {
    if (!torrent) return;
    if (selectedIndices.size === torrent.files.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(torrent.files.map((_, i) => i)));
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
    try {
      const selected = await pickFolder();
      if (selected) {
        setDestinationDir(selected);
      }
    } catch {
      // User cancelled picker
    }
  };

  const handleStartDownload = async () => {
    if (!torrent) return;
    if (selectedIndices.size === 0) {
      toast({
        title: "No files selected",
        description: "Please select at least one file to download.",
        variant: "error",
      });
      return;
    }

    setStarting(true);
    try {
      const payloadInfo: TorrentInfo = {
        ...torrent,
        files: torrent.files.map((f, i) => ({
          ...f,
          selected: selectedIndices.has(i),
        })),
      };

      const downloadId = await startTorrentDownload(
        payloadInfo,
        destinationDir || defaultPath
      );

      toast({
        title: "Torrent Added",
        description: `Started downloading "${torrent.name}" (ID: ${downloadId.slice(0, 8)}).`,
      });

      setOpen(false);
    } catch (err) {
      toast({
        title: "Download failed to start",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setStarting(false);
    }
  };

  const effectiveDest = destinationDir || defaultPath;
  const allSelected = torrent ? selectedIndices.size === torrent.files.length : false;
  const someSelected = selectedIndices.size > 0 && !allSelected;

  return (
    <Dialog open={open} onOpenChange={(o) => !starting && setOpen(o)}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden bg-card/95 backdrop-blur-xl border-border/80 shadow-2xl">
        <DialogHeader className="p-6 pb-4 border-b border-border/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-sm">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-xl font-semibold tracking-tight">
                BitTorrent Download
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Inspect torrent swarm metadata, piece structure, and file payload
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center gap-3 min-h-[300px]">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Resolving BitTorrent metadata & swarm info...</p>
            <p className="text-xs text-muted-foreground max-w-sm break-all font-mono">
              {torrentUrl}
            </p>
          </div>
        ) : error ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center gap-3 min-h-[300px]">
            <div className="p-3 rounded-full bg-destructive/10 text-destructive">
              <FileBox className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-destructive">Failed to parse torrent</p>
            <p className="text-xs text-muted-foreground max-w-md">{error}</p>
          </div>
        ) : torrent ? (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Torrent Overview Card */}
            <div className="p-4 rounded-xl border border-border/60 bg-muted/20 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="font-semibold text-sm leading-snug break-all text-foreground">
                    {torrent.name}
                  </h4>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground font-mono">
                    <Hash className="h-3 w-3 text-primary/70 shrink-0" />
                    <span className="truncate max-w-[280px]">{torrent.infoHash}</span>
                  </div>
                </div>
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 font-mono shrink-0">
                  {torrent.totalSize > 0 ? formatBytes(torrent.totalSize) : "Dynamic Size"}
                </Badge>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 border-t border-border/40 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-muted/40 border border-border/30">
                  <HardDrive className="h-3 w-3 text-muted-foreground" />
                  <span>
                    {torrent.pieceCount} pieces × {formatBytes(torrent.pieceLength)}
                  </span>
                </div>
                {torrent.trackers.length > 0 && (
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-muted/40 border border-border/30">
                    <Radio className="h-3 w-3 text-muted-foreground" />
                    <span>{torrent.trackers.length} tracker(s)</span>
                  </div>
                )}
              </div>
            </div>

            {/* File List Header & Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs gap-1.5"
                    onClick={toggleSelectAll}
                  >
                    {allSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-primary" />
                    ) : someSelected ? (
                      <Square className="h-3.5 w-3.5 text-primary opacity-60" />
                    ) : (
                      <Square className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                    Select All
                  </Button>
                  <span className="text-xs text-muted-foreground">
                    ({selectedIndices.size} of {torrent.files.length} selected)
                  </span>
                </div>
              </div>

              {/* Files Table / List */}
              <div className="max-h-48 overflow-y-auto rounded-lg border border-border/60 divide-y divide-border/40 bg-background/50">
                {torrent.files.map((file, idx) => {
                  const isChecked = selectedIndices.has(idx);
                  return (
                    <div
                      key={idx}
                      className={cn(
                        "flex items-center justify-between p-2.5 text-xs hover:bg-muted/30 cursor-pointer transition-colors",
                        isChecked && "bg-muted/15"
                      )}
                      onClick={() => toggleIndex(idx)}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 pr-3">
                        {isChecked ? (
                          <CheckSquare className="h-4 w-4 text-primary shrink-0" />
                        ) : (
                          <Square className="h-4 w-4 text-muted-foreground shrink-0" />
                        )}
                        <span className="truncate font-medium text-foreground">
                          {file.path}
                        </span>
                      </div>
                      <span className="text-muted-foreground font-mono shrink-0">
                        {file.sizeBytes > 0 ? formatBytes(file.sizeBytes) : "Unknown"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Trackers Preview if available */}
            {torrent.trackers.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  Announced Trackers ({torrent.trackers.length})
                </span>
                <div className="max-h-20 overflow-y-auto rounded-lg border border-border/50 bg-muted/10 p-2 text-[11px] font-mono text-muted-foreground space-y-1">
                  {torrent.trackers.map((tr, i) => (
                    <div key={i} className="truncate">
                      {tr}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Destination Directory */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">
                Download Destination
              </label>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={effectiveDest}
                  className="text-xs font-mono h-9 bg-muted/20"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handlePickFolder}
                  className="h-9 px-3 gap-1.5 shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Browse
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <DialogFooter className="p-4 border-t border-border/50 bg-muted/10">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={starting}
            className="text-xs"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!torrent || selectedIndices.size === 0 || starting}
            onClick={handleStartDownload}
            className="text-xs gap-1.5"
          >
            {starting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Starting Download...
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Start Download ({selectedIndices.size})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
