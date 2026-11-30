import React, { useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  Cookie,
  DownloadCloud,
  FileCode2,
  Folder,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Subtitles,
  Tag,
  Image as ImageIcon,
  Video,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";
import {
  getToolchainStatus,
  installToolchainTool,
  updateToolchainTool,
  subscribeToolchainProgress,
  type ToolStatus,
  type ToolchainProgress,
  type ToolchainStatus,
} from "@/services/toolchainService";

interface ToolchainCardProps {
  focused?: boolean;
}

export const ToolchainCard: React.FC<ToolchainCardProps> = ({ focused = false }) => {
  const extractSubs = useSettingsStore((s) => s.extractSubtitles ?? false);
  const subLangs = useSettingsStore((s) => s.subtitleLanguages ?? "en,es");
  const embedThumb = useSettingsStore((s) => s.embedThumbnails ?? true);
  const embedMeta = useSettingsStore((s) => s.embedMetadata ?? true);
  const sponsorBlock = useSettingsStore((s) => s.sponsorblockEnabled ?? false);
  const cookiesBrowser = useSettingsStore((s) => s.cookiesBrowser ?? "");
  const useArchive = useSettingsStore((s) => s.useDownloadArchive ?? false);
  const autoUpdateYtdlp = useSettingsStore((s) => s.autoUpdateYtdlpOnError ?? true);
  const updateSettings = useSettingsStore((s) => s.update);

  const [status, setStatus] = useState<ToolchainStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [installingAll, setInstallingAll] = useState(false);
  const [activeTask, setActiveTask] = useState<{
    tool: string;
    progress: number;
    message: string;
    status: string;
  } | null>(null);

  const fetchStatus = async (checkUpdates = false) => {
    try {
      if (checkUpdates) setCheckingUpdates(true);
      else setLoading(true);
      const res = await getToolchainStatus(checkUpdates);
      setStatus(res);
    } catch (e) {
      toast({
        title: "Toolchain Check Failed",
        description: String(e),
        variant: "error",
      });
    } finally {
      setLoading(false);
      setCheckingUpdates(false);
    }
  };

  useEffect(() => {
    fetchStatus(false);

    const unsubscribe = subscribeToolchainProgress((payload: ToolchainProgress) => {
      setActiveTask({
        tool: payload.tool,
        progress: payload.percent,
        message: payload.message,
        status: payload.status,
      });

      if (payload.status === "completed") {
        setTimeout(() => {
          setActiveTask(null);
          fetchStatus(false);
        }, 1200);
      } else if (payload.status === "error") {
        setTimeout(() => setActiveTask(null), 3000);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleInstallOrUpdate = async (tool: "yt-dlp" | "ffmpeg", isUpdate: boolean) => {
    try {
      if (isUpdate) {
        await updateToolchainTool(tool);
        toast({ title: `Updating ${tool}...` });
      } else {
        await installToolchainTool(tool);
        toast({ title: `Installing ${tool}...` });
      }
    } catch (e) {
      toast({
        title: `Failed to install ${tool}`,
        description: String(e),
        variant: "error",
      });
    }
  };

  const handleInstallAll = async () => {
    try {
      setInstallingAll(true);
      if (!status?.ytdlp.installed) {
        toast({ title: "Installing yt-dlp..." });
        await installToolchainTool("yt-dlp");
      }
      if (!status?.ffmpeg.installed) {
        toast({ title: "Installing FFmpeg..." });
        await installToolchainTool("ffmpeg");
      }
      toast({ title: "Media engines installed successfully!", variant: "success" });
      await fetchStatus(false);
    } catch (e) {
      toast({
        title: "Installation failed",
        description: String(e),
        variant: "error",
      });
    } finally {
      setInstallingAll(false);
    }
  };

  const renderToolRow = (
    tool: ToolStatus,
    icon: React.ReactNode,
    displayName: string,
    description: string
  ) => {
    const isBusy = activeTask?.tool === tool.name;

    return (
      <div className="flex flex-col gap-3 rounded-lg border border-border/40 bg-card/60 p-4 transition-all">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary/80 text-foreground">
              {icon}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{displayName}</span>
                {tool.installed ? (
                  <Badge variant="outline" className="text-emerald-500 border-emerald-500/30 gap-1 text-[11px] py-0">
                    <CheckCircle2 className="h-3 w-3" />
                    {tool.isManaged ? "Managed" : "System"}
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-amber-500 gap-1 text-[11px] py-0">
                    <XCircle className="h-3 w-3" />
                    Missing
                  </Badge>
                )}
                {tool.updateAvailable && (
                  <Badge variant="accent" className="text-[10px] py-0">
                    Update Available
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{description}</p>
              {tool.installed && tool.version && (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground font-mono">
                  <span>Version: <strong className="text-foreground">{tool.version}</strong></span>
                  {tool.latestVersion && (
                    <span>Latest: <strong className="text-muted-foreground">{tool.latestVersion}</strong></span>
                  )}
                  {tool.path && (
                    <span className="truncate max-w-[280px]" title={tool.path}>
                      Path: {tool.path}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!tool.installed ? (
              <Button
                size="sm"
                variant="default"
                disabled={isBusy}
                onClick={() => handleInstallOrUpdate(tool.name as "yt-dlp" | "ffmpeg", false)}
                className="gap-1.5"
              >
                <DownloadCloud className="h-3.5 w-3.5" />
                Install
              </Button>
            ) : tool.updateAvailable ? (
              <Button
                size="sm"
                variant="default"
                disabled={isBusy}
                onClick={() => handleInstallOrUpdate(tool.name as "yt-dlp" | "ffmpeg", true)}
                className="gap-1.5"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Update
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => handleInstallOrUpdate(tool.name as "yt-dlp" | "ffmpeg", true)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Reinstall
              </Button>
            )}
          </div>
        </div>

        {/* Active download / extraction progress */}
        {isBusy && activeTask && (
          <div className="mt-2 rounded-md bg-secondary/40 p-2.5 text-xs space-y-1.5 border border-border/30">
            <div className="flex justify-between font-medium">
              <span className="text-foreground">{activeTask.message}</span>
              <span>{Math.round(activeTask.progress)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-accent transition-all duration-200"
                style={{ width: `${activeTask.progress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const missingTools = status && (!status.ytdlp.installed || !status.ffmpeg.installed);

  return (
    <section
      id="toolchain-card"
      className={cn(
        "card p-6 space-y-4 transition-all duration-500",
        focused && "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xl shadow-primary/20",
        missingTools && !focused && "border-amber-500/40"
      )}
    >
      {/* 1-Click Setup Alert when tools are missing */}
      {missingTools && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="bg-amber-500/20 text-amber-500 font-semibold px-2 py-0.5 text-[11px] gap-1">
                  <Sparkles className="h-3 w-3" />
                  Setup Required
                </Badge>
                <span className="font-semibold text-foreground text-sm">Media Engine Dependencies</span>
              </div>
              <p className="text-muted-foreground text-xs leading-relaxed max-w-xl">
                Grabit requires <strong>yt-dlp</strong> and <strong>FFmpeg</strong> to inspect, extract, download, and merge multimedia streams from YouTube, TikTok, Reddit, and 1,800+ supported sites.
              </p>
            </div>
            <Button
              size="sm"
              variant="default"
              onClick={handleInstallAll}
              disabled={loading || installingAll || !!activeTask}
              className="shrink-0 gap-2 font-semibold shadow-md shadow-primary/25"
            >
              <DownloadCloud className={installingAll ? "h-4 w-4 animate-bounce" : "h-4 w-4"} />
              {installingAll ? "Installing..." : "Install Both Tools (1-Click)"}
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            Media Extraction & Processing Tools
            {missingTools && (
              <Badge variant="secondary" className="text-amber-500 text-[10px] py-0">
                Action Needed
              </Badge>
            )}
          </h2>
          <p className="text-xs text-muted-foreground">
            Grabit uses yt-dlp and FFmpeg to analyze, download, and merge multimedia streams from 1,800+ sites.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {missingTools && (
            <Button
              size="sm"
              variant="default"
              onClick={handleInstallAll}
              disabled={loading || installingAll || !!activeTask}
              className="gap-1.5 text-xs font-medium"
            >
              <DownloadCloud className="h-3.5 w-3.5" />
              Install All
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={loading || checkingUpdates}
            onClick={() => fetchStatus(true)}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={checkingUpdates ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Check Updates
          </Button>
        </div>
      </div>

      <div className="grid gap-3 pt-1">
        {status ? (
          <>
            {renderToolRow(
              status.ytdlp,
              <FileCode2 className="h-5 w-5 text-amber-500" />,
              "yt-dlp",
              "Video/audio metadata extractor and stream downloader."
            )}
            {renderToolRow(
              status.ffmpeg,
              <Video className="h-5 w-5 text-emerald-500" />,
              "FFmpeg",
              "Audio/video post-processor, converter, and stream muxer."
            )}
            {status.binDir && (
              <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                <Folder className="h-3.5 w-3.5" />
                <span>Managed storage: <code className="font-mono">{status.binDir}</code></span>
              </div>
            )}

            {/* Media Preferences */}
            <div className="mt-4 pt-4 border-t border-border/40 space-y-3">
              <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider">
                Default Media Extraction Preferences
              </h3>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-subs" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Subtitles className="w-3.5 h-3.5 text-accent" /> Auto-Extract Subtitles
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically download subtitles and convert to .srt when available.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {extractSubs && (
                    <Input
                      value={subLangs}
                      onChange={(e) => updateSettings({ subtitleLanguages: e.target.value })}
                      placeholder="en,es"
                      className="h-7 w-24 text-xs bg-surface-subtle"
                      title="Comma-separated language codes"
                    />
                  )}
                  <Switch
                    id="pref-subs"
                    checked={extractSubs}
                    onCheckedChange={(val) => updateSettings({ extractSubtitles: val })}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-thumb" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-accent" /> Embed Cover Art & Thumbnails
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Embed video thumbnails or album cover art directly into media files.
                  </p>
                </div>
                <Switch
                  id="pref-thumb"
                  checked={embedThumb}
                  onCheckedChange={(val) => updateSettings({ embedThumbnails: val })}
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-meta" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-accent" /> Embed Metadata &amp; Chapters
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Write title, artist, album tags and video chapter markers into downloaded media.
                  </p>
                </div>
                <Switch
                  id="pref-meta"
                  checked={embedMeta}
                  onCheckedChange={(val) => updateSettings({ embedMetadata: val })}
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-sponsorblock" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-accent" /> SponsorBlock (Skip Sponsors)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically remove sponsor and self-promo segments from YouTube videos.
                  </p>
                </div>
                <Switch
                  id="pref-sponsorblock"
                  checked={sponsorBlock}
                  onCheckedChange={(val) => updateSettings({ sponsorblockEnabled: val })}
                />
              </div>

              <div className="flex items-center justify-between py-1 gap-3">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-cookies" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Cookie className="w-3.5 h-3.5 text-accent" /> Browser Cookie Sync (yt-dlp)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Use your browser session to unlock age-restricted, private, Instagram, and TikTok videos.
                  </p>
                </div>
                <select
                  id="pref-cookies"
                  value={cookiesBrowser}
                  onChange={(e) => updateSettings({ cookiesBrowser: e.target.value })}
                  className="h-8 rounded-md border border-border bg-surface-subtle px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="">Disabled</option>
                  <option value="chrome">Google Chrome</option>
                  <option value="brave">Brave</option>
                  <option value="firefox">Firefox</option>
                  <option value="edge">Microsoft Edge</option>
                  <option value="chromium">Chromium</option>
                </select>
              </div>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-archive" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5 text-accent" /> Skip Already Downloaded Videos (Archive)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Track downloaded video IDs so re-running playlists or channels only downloads new uploads.
                  </p>
                </div>
                <Switch
                  id="pref-archive"
                  checked={useArchive}
                  onCheckedChange={(val) => updateSettings({ useDownloadArchive: val })}
                />
              </div>

              <div className="flex items-center justify-between py-1">
                <div className="space-y-0.5">
                  <Label htmlFor="pref-autoupdate-ytdlp" className="text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-accent" /> Auto-Update yt-dlp on Extractor Error
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Automatically refresh yt-dlp and retry once if YouTube or a site changes its anti-bot rules.
                  </p>
                </div>
                <Switch
                  id="pref-autoupdate-ytdlp"
                  checked={autoUpdateYtdlp}
                  onCheckedChange={(val) => updateSettings({ autoUpdateYtdlpOnError: val })}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="py-6 text-center text-xs text-muted-foreground">
            Loading toolchain status...
          </div>
        )}
      </div>
    </section>
  );
};
