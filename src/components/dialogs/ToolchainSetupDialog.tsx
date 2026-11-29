import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  DownloadCloud,
  Film,
  Loader2,
  Music,
  Sparkles,
  XCircle,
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
import { Badge } from "@/components/ui/badge";
import { useUiStore } from "@/stores/uiStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import {
  getToolchainStatus,
  installToolchainTool,
  subscribeToolchainProgress,
  type ToolchainProgress,
  type ToolchainStatus,
} from "@/services/toolchainService";

export const ToolchainSetupDialog: React.FC = () => {
  const open = useUiStore((s) => s.toolchainDialogOpen);
  const reason = useUiStore((s) => s.toolchainPromptReason);
  const setOpen = useUiStore((s) => s.setToolchainDialogOpen);
  const updateSettings = useSettingsStore((s) => s.update);

  const [status, setStatus] = useState<ToolchainStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [currentTool, setCurrentTool] = useState<string | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, { pct: number; msg: string; phase: string }>>({});

  const fetchStatus = async () => {
    try {
      const res = await getToolchainStatus(false);
      setStatus(res);
      return res;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (open) {
      void fetchStatus();
    }
  }, [open]);

  useEffect(() => {
    const unsub = subscribeToolchainProgress((p: ToolchainProgress) => {
      setProgressMap((prev) => ({
        ...prev,
        [p.tool]: { pct: p.percent, msg: p.message, phase: p.status },
      }));
    });
    return () => unsub();
  }, []);

  const handleInstallAll = async () => {
    setInstalling(true);
    try {
      // 1. Install yt-dlp if needed
      if (!status?.ytdlp.installed) {
        setCurrentTool("yt-dlp");
        await installToolchainTool("yt-dlp");
      }

      // 2. Install FFmpeg if needed
      if (!status?.ffmpeg.installed) {
        setCurrentTool("ffmpeg");
        await installToolchainTool("ffmpeg");
      }

      const updated = await fetchStatus();
      if (updated?.ytdlp.installed && updated?.ffmpeg.installed) {
        toast({
          title: "Media Engines Ready!",
          description: "yt-dlp and FFmpeg have been installed successfully.",
          variant: "success",
        });
        setTimeout(() => {
          setOpen(false);
          setInstalling(false);
          setCurrentTool(null);
        }, 1500);
      } else {
        setInstalling(false);
        setCurrentTool(null);
      }
    } catch (err) {
      toast({
        title: "Installation Failed",
        description: String(err),
        variant: "error",
      });
      setInstalling(false);
      setCurrentTool(null);
    }
  };

  const handleDismiss = () => {
    if (installing) return;
    updateSettings({ toolchainPromptDismissed: true });
    setOpen(false);
  };

  const allInstalled = Boolean(status?.ytdlp.installed && status?.ffmpeg.installed);

  return (
    <Dialog open={open} onOpenChange={(v) => !installing && setOpen(v)}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-semibold">
                Grabit Media Engine Setup
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                {reason === "media_request"
                  ? "This download requires media tools to extract and remux the stream."
                  : "Enable high-speed video downloads and high-quality audio conversions."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="my-2 space-y-3">
          <p className="text-sm text-muted-foreground">
            Grabit uses open-source <strong>yt-dlp</strong> and <strong>FFmpeg</strong> binaries. With your permission, Grabit will automatically download and isolate them in your local app directory.
          </p>

          {/* yt-dlp Card */}
          <div className="rounded-lg border border-border/60 bg-card/60 p-3.5 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-foreground">
                  <Film className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">yt-dlp</span>
                    {status?.ytdlp.installed ? (
                      <Badge variant="outline" className="text-emerald-500 border-emerald-500/30 gap-1 text-[11px] py-0">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready
                      </Badge>
                    ) : progressMap["yt-dlp"] ? (
                      <Badge variant="secondary" className="text-blue-500 gap-1 text-[11px] py-0">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {progressMap["yt-dlp"].phase}
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-amber-500 gap-1 text-[11px] py-0">
                        <XCircle className="h-3 w-3" />
                        Required
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Video format extractor (YouTube, Vimeo, Twitch, and direct streams)
                  </p>
                </div>
              </div>
            </div>

            {progressMap["yt-dlp"] && !status?.ytdlp.installed && (
              <div className="mt-2.5 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, progressMap["yt-dlp"].pct))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{progressMap["yt-dlp"].msg}</span>
                  <span>{Math.round(progressMap["yt-dlp"].pct)}%</span>
                </div>
              </div>
            )}
          </div>

          {/* FFmpeg Card */}
          <div className="rounded-lg border border-border/60 bg-card/60 p-3.5 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-foreground">
                  <Music className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">FFmpeg & ffprobe</span>
                    {status?.ffmpeg.installed ? (
                      <Badge variant="outline" className="text-emerald-500 border-emerald-500/30 gap-1 text-[11px] py-0">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready
                      </Badge>
                    ) : progressMap["ffmpeg"] ? (
                      <Badge variant="secondary" className="text-blue-500 gap-1 text-[11px] py-0">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {progressMap["ffmpeg"].phase}
                      </Badge>
                    ) : (
                      <Badge variant="secondary" className="text-amber-500 gap-1 text-[11px] py-0">
                        <XCircle className="h-3 w-3" />
                        Required
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Audio converter (MP3, AAC, FLAC), muxer, and codec inspector
                  </p>
                </div>
              </div>
            </div>

            {progressMap["ffmpeg"] && !status?.ffmpeg.installed && (
              <div className="mt-2.5 space-y-1">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, progressMap["ffmpeg"].pct))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{progressMap["ffmpeg"].msg}</span>
                  <span>{Math.round(progressMap["ffmpeg"].pct)}%</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="mt-2 gap-2 sm:gap-0">
          {!allInstalled ? (
            <>
              <Button
                variant="ghost"
                onClick={handleDismiss}
                disabled={installing}
                className="text-xs text-muted-foreground"
              >
                Remind Me Later
              </Button>
              <Button
                onClick={handleInstallAll}
                disabled={installing}
                className="gap-1.5 text-xs font-medium"
              >
                {installing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Installing ({currentTool})...
                  </>
                ) : (
                  <>
                    <DownloadCloud className="h-3.5 w-3.5" />
                    Install Tools with Permission
                  </>
                )}
              </Button>
            </>
          ) : (
            <Button
              onClick={() => setOpen(false)}
              className="gap-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white w-full"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              All Tools Installed
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
