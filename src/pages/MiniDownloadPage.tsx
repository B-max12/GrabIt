import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Download as DownloadIcon,
  Pause,
  Play,
  X,
  Maximize2,
  FolderOpen,
  FileCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  Film,
  Music,
  Archive,
  Image as ImageIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import {
  getDownload,
  pauseDownload,
  resumeDownload,
  cancelDownload,
  subscribeDownloadEvents,
} from "@/services/downloadService";
import {
  closeMiniWindow,
  expandToFullWindow,
  openDownloadFile,
  openDownloadsFolder,
} from "@/services/systemService";
import { formatBytes } from "@/utils/formatBytes";
import { formatSpeed } from "@/utils/formatSpeed";
import { formatDuration } from "@/utils/formatDuration";
import type { Download } from "@/types/download";

export default function MiniDownloadPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const storeDownload = useDownloadStore((s) => (id ? s.downloads.find((d) => d.id === id) : undefined));
  const [download, setDownload] = useState<Download | null>(storeDownload || null);
  const [autoCloseCountdown, setAutoCloseCountdown] = useState<number | null>(null);
  const [pausedAutoClose, setPausedAutoClose] = useState(false);

  const autoCloseTimerRef = useRef<number | null>(null);

  // Load initial download record
  useEffect(() => {
    if (!id) return;
    void getDownload(id)
      .then((d) => setDownload(d))
      .catch(() => {});
  }, [id]);

  // Sync with store updates if available
  useEffect(() => {
    if (storeDownload) {
      setDownload(storeDownload);
    }
  }, [storeDownload]);

  // Subscribe to live download progress events
  useEffect(() => {
    if (!id) return;

    const unsubscribe = subscribeDownloadEvents({
      onProgress: (payload) => {
        if (payload.id !== id) return;
        setDownload((prev) => {
          if (!prev) return prev;
          const downloaded = payload.downloadedBytes ?? payload.downloaded_bytes ?? prev.downloadedBytes;
          const total = payload.totalBytes ?? payload.total_bytes ?? prev.totalBytes;
          return {
            ...prev,
            downloadedBytes: downloaded,
            totalBytes: total ?? prev.totalBytes,
            progressPercent: typeof payload.percent === "number" ? payload.percent : prev.progressPercent,
            speedBps: payload.speed,
            etaSeconds: payload.eta,
            activeConnections: payload.activeConnections ?? payload.active_connections ?? prev.activeConnections,
            status: "downloading",
          };
        });
      },
      onStatusChange: (payload) => {
        if (payload.id !== id) return;
        setDownload((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            status: payload.status as Download["status"],
          };
        });
      },
      onComplete: (completeId) => {
        if (completeId !== id) return;
        setDownload((prev) => (prev ? { ...prev, status: "completed", speedBps: 0 } : prev));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [id]);

  // Handle completion auto-close countdown (2.5 seconds like IDM)
  useEffect(() => {
    if (download?.status === "completed") {
      if (autoCloseCountdown === null && !pausedAutoClose) {
        setAutoCloseCountdown(2);
      }
    }
  }, [download?.status, autoCloseCountdown, pausedAutoClose]);

  useEffect(() => {
    if (autoCloseCountdown === null || pausedAutoClose) return;

    if (autoCloseCountdown <= 0) {
      void closeMiniWindow();
      return;
    }

    autoCloseTimerRef.current = window.setTimeout(() => {
      setAutoCloseCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => {
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
    };
  }, [autoCloseCountdown, pausedAutoClose]);

  const handlePauseResume = async () => {
    if (!id || !download) return;
    if (download.status === "downloading") {
      await pauseDownload(id);
      setDownload({ ...download, status: "paused", speedBps: 0 });
    } else if (download.status === "paused") {
      await resumeDownload(id);
      setDownload({ ...download, status: "downloading" });
    }
  };

  const handleCancel = async () => {
    if (!id) {
      void closeMiniWindow();
      return;
    }
    try {
      await cancelDownload(id);
    } catch {
      // ignore
    }
    void closeMiniWindow();
  };

  const handleExpand = async () => {
    await expandToFullWindow();
    navigate("/downloads");
  };

  const percent =
    download?.status === "completed"
      ? 100
      : download?.totalBytes && download.totalBytes > 0
      ? Math.min(100, Math.max(0, (download.downloadedBytes / download.totalBytes) * 100))
      : typeof download?.progressPercent === "number"
      ? Math.min(100, Math.max(0, download.progressPercent))
      : 0;

  const getCategoryIcon = () => {
    switch (download?.categoryId) {
      case "videos":
        return <Film className="h-4 w-4 text-amber-400" />;
      case "audio":
        return <Music className="h-4 w-4 text-sky-400" />;
      case "documents":
        return <FileText className="h-4 w-4 text-emerald-400" />;
      case "images":
        return <ImageIcon className="h-4 w-4 text-pink-400" />;
      case "archives":
        return <Archive className="h-4 w-4 text-indigo-400" />;
      default:
        return <DownloadIcon className="h-4 w-4 text-primary" />;
    }
  };

  const getHost = () => {
    if (!download?.url) return "";
    try {
      return new URL(download.url).hostname;
    } catch {
      return download.url.slice(0, 30);
    }
  };

  return (
    <div
      className="select-none flex flex-col h-screen w-screen bg-[#0e1017] text-slate-100 p-3.5 box-border overflow-hidden border border-yellow-500/20"
      onMouseEnter={() => setPausedAutoClose(true)}
      onMouseLeave={() => setPausedAutoClose(false)}
    >
      {/* Title bar / Controls */}
      <div className="flex items-center justify-between pb-2 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2">
          <div className="h-5 w-5 rounded bg-gradient-to-br from-amber-400 to-yellow-600 flex items-center justify-center shadow-sm">
            <DownloadIcon className="h-3 w-3 text-black font-bold" />
          </div>
          <span className="text-xs font-semibold tracking-wider uppercase text-amber-400">
            Grabit Downloader
          </span>
          {download?.status === "completed" ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-medium flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" /> Done
            </span>
          ) : download?.status === "paused" ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-medium">
              Paused
            </span>
          ) : download?.status === "failed" ? (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-medium flex items-center gap-1">
              <AlertCircle className="h-3 w-3" /> Error
            </span>
          ) : (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/20 text-primary font-medium animate-pulse">
              Downloading...
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 text-slate-400 hover:text-white hover:bg-white/10"
            onClick={handleExpand}
            title="Open in Full Grabit"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
            onClick={handleCancel}
            title="Close"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* File Info */}
      <div className="flex items-start gap-2.5 pt-2.5 pb-2 shrink-0">
        <div className="p-2 rounded-lg bg-white/5 border border-white/5 shrink-0">
          {getCategoryIcon()}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-medium text-slate-100 truncate"
            title={download?.filename || "Downloading file..."}
          >
            {download?.filename || "Downloading..."}
          </div>
          <div className="text-[10px] text-slate-400 truncate pt-0.5" title={download?.url}>
            {getHost()}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-base font-bold font-mono tracking-tight text-amber-400">
            {percent.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Progress Bar (IDM segmented style) */}
      <div className="relative w-full h-3 bg-slate-800/90 rounded-full overflow-hidden p-0.5 shadow-inner border border-white/10 shrink-0">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-300 transition-all duration-200 relative overflow-hidden shadow-sm"
          style={{ width: `${percent}%` }}
        >
          <div className="absolute inset-0 bg-white/20 animate-pulse" />
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-3 gap-2 py-2 text-[11px] font-mono text-slate-300 shrink-0">
        <div>
          <span className="text-[10px] text-slate-500 block font-sans">Transferred</span>
          <span className="font-medium text-slate-200">
            {formatBytes(download?.downloadedBytes || 0)}
            {download?.totalBytes ? ` / ${formatBytes(download.totalBytes)}` : ""}
          </span>
        </div>
        <div className="text-center">
          <span className="text-[10px] text-slate-500 block font-sans">Speed</span>
          <span className="font-medium text-amber-300">
            {download?.status === "downloading" ? formatSpeed(download.speedBps || 0) : "0 B/s"}
          </span>
        </div>
        <div className="text-right">
          <span className="text-[10px] text-slate-500 block font-sans">Time Left</span>
          <span className="font-medium text-slate-200">
            {download?.status === "completed"
              ? "Completed"
              : download?.etaSeconds && download.etaSeconds > 0
              ? formatDuration(download.etaSeconds)
              : "Calculating"}
          </span>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="mt-auto pt-2 border-t border-white/10 flex items-center justify-between shrink-0">
        {download?.status === "completed" ? (
          <div className="flex items-center justify-between w-full">
            <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {pausedAutoClose
                ? "Download Complete"
                : `Closing in ${autoCloseCountdown ?? 2}s...`}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs border-white/10 bg-white/5 hover:bg-white/10"
                onClick={() => id && openDownloadsFolder()}
              >
                <FolderOpen className="h-3 w-3 mr-1" />
                Folder
              </Button>
              <Button
                size="sm"
                className="h-7 text-xs bg-amber-500 hover:bg-amber-600 text-black font-semibold"
                onClick={() => id && openDownloadFile(id)}
              >
                <FileCheck className="h-3 w-3 mr-1" />
                Open
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between w-full">
            <span className="text-[10px] text-slate-500">
              Connections: {download?.connectionCount || 4} threads
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs border-white/10 bg-white/5 hover:bg-white/10"
                onClick={handlePauseResume}
              >
                {download?.status === "paused" ? (
                  <>
                    <Play className="h-3 w-3 mr-1" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-3 w-3 mr-1" /> Pause
                  </>
                )}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                onClick={handleCancel}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
