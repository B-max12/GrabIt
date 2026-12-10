import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Film,
  FolderOpen,
  Loader2,
  Music,
  Scissors,
  Shrink,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  convertMediaFile,
  openLocalPath,
  probeMediaFile,
  subscribeConvertProgress,
  type ConvertMediaProgress,
  type ConvertMediaResult,
  type ConvertPresetId,
  type MediaProbeInfo,
} from "@/services/converterService";
import { toast } from "@/stores/notificationStore";
import { tauriCommandError } from "@/services/tauri";
import { formatBytes } from "@/utils/formatBytes";
import { formatDuration } from "@/utils/formatDuration";
import { cn } from "@/lib/utils";

interface PresetDef {
  id: ConvertPresetId;
  group: "video" | "audio" | "compress";
  label: string;
  badge: string;
  desc: string;
}

const PRESETS: PresetDef[] = [
  { id: "mp4_universal", group: "video", label: "Universal MP4", badge: "H.264", desc: "Compatible everywhere (mobile, TV, web)" },
  { id: "webm_vp9", group: "video", label: "WebM Video", badge: "VP9", desc: "Compact open web video format" },
  { id: "mkv_copy", group: "video", label: "Remux MKV", badge: "Instant", desc: "Lossless container swap (no re-encode)" },
  { id: "mp3_320", group: "audio", label: "Extract MP3", badge: "320 kbps", desc: "High quality MP3 audio + metadata" },
  { id: "m4a_256", group: "audio", label: "Extract M4A", badge: "AAC 256k", desc: "Apple / mobile friendly AAC audio" },
  { id: "flac_lossless", group: "audio", label: "Extract FLAC", badge: "Lossless", desc: "Studio-quality lossless compression" },
  { id: "wav_pcm", group: "audio", label: "Extract WAV", badge: "PCM", desc: "Uncompressed editing audio" },
  { id: "compress_8mb", group: "compress", label: "Discord Mini", badge: "≤ 8 MB", desc: "Auto-bitrate MP4 sized under 8 MB" },
  { id: "compress_25mb", group: "compress", label: "Discord / Email", badge: "≤ 25 MB", desc: "Auto-bitrate 720p MP4 under 25 MB" },
  { id: "compress_50mb", group: "compress", label: "WhatsApp / Share", badge: "≤ 50 MB", desc: "Auto-bitrate 1080p MP4 under 50 MB" },
];

interface ConvertMediaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filePath: string;
  filename: string;
}

export function ConvertMediaDialog({
  open,
  onOpenChange,
  filePath,
  filename,
}: ConvertMediaDialogProps) {
  const [probe, setProbe] = useState<MediaProbeInfo | null>(null);
  const [tab, setTab] = useState<"video" | "audio" | "compress">("audio");
  const [preset, setPreset] = useState<ConvertPresetId>("mp3_320");
  const [trimStart, setTrimStart] = useState("");
  const [trimEnd, setTrimEnd] = useState("");
  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState<ConvertMediaProgress | null>(null);
  const [result, setResult] = useState<ConvertMediaResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError(null);
    setProgress(null);
    setConverting(false);
    setTrimStart("");
    setTrimEnd("");

    void probeMediaFile(filePath)
      .then((info) => setProbe(info))
      .catch(() => setProbe(null));
  }, [open, filePath]);

  const handleSelectTab = (next: "video" | "audio" | "compress") => {
    setTab(next);
    const first = PRESETS.find((p) => p.group === next);
    if (first) setPreset(first.id);
  };

  const handleStartConvert = async () => {
    const jobId = `conv-${Date.now()}`;
    setConverting(true);
    setError(null);
    setResult(null);
    setProgress({ jobId, percent: 0, speed: "", outTimeSeconds: 0, status: "running" });

    const unsub = subscribeConvertProgress((p) => {
      if (p.jobId === jobId) {
        setProgress(p);
      }
    });

    try {
      const res = await convertMediaFile({
        jobId,
        inputPath: filePath,
        preset,
        trimStart: trimStart.trim() || undefined,
        trimEnd: trimEnd.trim() || undefined,
      });
      setResult(res);
      toast({
        title: "Conversion complete",
        description: `${res.outputFilename} (${formatBytes(res.outputSizeBytes)})`,
      });
    } catch (err) {
      const msg = tauriCommandError(err).message;
      setError(msg);
      toast({ title: "Conversion failed", description: msg, variant: "error" });
    } finally {
      unsub();
      setConverting(false);
    }
  };

  const visiblePresets = PRESETS.filter((p) => p.group === tab);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!converting) onOpenChange(next); }}>
      <DialogContent className="max-w-lg w-full">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-accent" />
            Convert &amp; Compress Media
          </DialogTitle>
          <DialogDescription className="truncate font-mono text-xs" title={filePath}>
            {filename}
          </DialogDescription>
        </DialogHeader>

        {/* Source metadata readout */}
        {probe && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
            <span className="font-mono text-foreground">{formatBytes(probe.sizeBytes)}</span>
            {probe.durationSeconds ? (
              <>
                <span>•</span>
                <span>{formatDuration(Math.round(probe.durationSeconds))}</span>
              </>
            ) : null}
            {probe.resolution ? (
              <>
                <span>•</span>
                <span className="font-mono">{probe.resolution}</span>
              </>
            ) : null}
            {probe.videoCodec ? (
              <>
                <span>•</span>
                <span className="uppercase">{probe.videoCodec}</span>
              </>
            ) : null}
            {probe.audioCodec ? (
              <>
                <span>•</span>
                <span className="uppercase">{probe.audioCodec}</span>
              </>
            ) : null}
          </div>
        )}

        {/* Category Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-muted/30 p-1">
          <button
            type="button"
            disabled={converting}
            onClick={() => handleSelectTab("audio")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors",
              tab === "audio" ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Music className="h-3.5 w-3.5" /> Extract Audio
          </button>
          <button
            type="button"
            disabled={converting}
            onClick={() => handleSelectTab("video")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors",
              tab === "video" ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Film className="h-3.5 w-3.5" /> Convert Video
          </button>
          <button
            type="button"
            disabled={converting}
            onClick={() => handleSelectTab("compress")}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors",
              tab === "compress" ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Shrink className="h-3.5 w-3.5" /> Compress
          </button>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-2 gap-2">
          {visiblePresets.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={converting}
                onClick={() => setPreset(p.id)}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition-all",
                  active
                    ? "border-accent bg-accent/10 ring-1 ring-accent"
                    : "border-border/60 bg-surface-raised/30 hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{p.label}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono text-accent">
                    {p.badge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground leading-snug">{p.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Optional Trim Clip */}
        <div className="rounded-lg border border-border/50 bg-muted/15 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Scissors className="h-3.5 w-3.5 text-accent" />
            Optional Trim Clip
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={trimStart}
              onChange={(e) => setTrimStart(e.target.value)}
              placeholder="Start (e.g. 00:15)"
              disabled={converting}
              className="h-8 text-xs font-mono"
            />
            <Input
              value={trimEnd}
              onChange={(e) => setTrimEnd(e.target.value)}
              placeholder="End (e.g. 01:30)"
              disabled={converting}
              className="h-8 text-xs font-mono"
            />
          </div>
        </div>

        {/* Progress */}
        {converting && progress && (
          <div className="space-y-1.5 rounded-lg border border-accent/30 bg-accent/5 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                Processing with FFmpeg…
              </span>
              <span className="font-mono text-muted-foreground">
                {progress.percent > 0 ? `${Math.round(progress.percent)}%` : "Working"}
                {progress.speed ? ` · ${progress.speed}` : ""}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-accent transition-all duration-300"
                style={{ width: `${Math.max(5, Math.min(100, progress.percent))}%` }}
              />
            </div>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
            {error}
          </div>
        )}

        {/* Success */}
        {result && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate">{result.outputFilename}</span>
              <span className="ml-auto font-mono text-[11px] shrink-0">
                {formatBytes(result.outputSizeBytes)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1.5"
                onClick={() => void openLocalPath(result.outputPath, false)}
              >
                <ExternalLink className="h-3 w-3" /> Open Output
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs gap-1.5"
                onClick={() => void openLocalPath(result.outputPath, true)}
              >
                <FolderOpen className="h-3 w-3" /> Show in Folder
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={converting}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={converting || (probe !== null && !probe.ffmpegAvailable)}
            onClick={() => void handleStartConvert()}
          >
            {converting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Converting…
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" /> Start Conversion
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
