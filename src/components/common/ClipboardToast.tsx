import React, { useEffect, useState } from "react";
import { Copy, Download, Inbox, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listen } from "@tauri-apps/api/event";
import { useUiStore } from "@/stores/uiStore";
import { useCollectorStore } from "@/stores/collectorStore";
import { toast } from "@/stores/notificationStore";
import { isTauri } from "@/services/tauri";

export const ClipboardToast: React.FC = () => {
  const [detectedUrl, setDetectedUrl] = useState<string | null>(null);
  const setAddDialogOpen = useUiStore((s) => s.setAddDialogOpen);
  const setPlaylistDialogOpen = useUiStore((s) => s.setPlaylistDialogOpen);
  const setTorrentDialogOpen = useUiStore((s) => s.setTorrentDialogOpen);

  useEffect(() => {
    if (!isTauri()) return;

    let timeoutId: number | undefined;

    const unlistenPromise = listen<{ url: string }>("clipboard:url-detected", (event) => {
      const url = event.payload.url;
      setDetectedUrl(url);

      // Silently archive into Link Collector when auto-collect is enabled
      const collector = useCollectorStore.getState();
      if (collector.autoCollectClipboard) {
        collector.addUrls(url);
      }

      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        setDetectedUrl(null);
      }, 10000);
    });

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  if (!detectedUrl) return null;

  const handleOpenDownload = () => {
    const isTorrent = detectedUrl.trim().toLowerCase().startsWith("magnet:?");
    const isPlaylist =
      detectedUrl.includes("/playlist") ||
      detectedUrl.includes("list=") ||
      detectedUrl.includes("/sets/") ||
      detectedUrl.includes("/album/");

    if (isTorrent) {
      setTorrentDialogOpen(true, detectedUrl);
    } else if (isPlaylist) {
      setPlaylistDialogOpen(true, detectedUrl);
    } else {
      setAddDialogOpen(true, detectedUrl, true);
    }
    setDetectedUrl(null);
  };

  return (
    <div className="fixed bottom-10 right-6 z-50 animate-slide-up max-w-sm rounded-xl border border-accent/40 bg-surface/95 backdrop-blur-md p-3.5 shadow-2xl space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-accent/20 text-accent shrink-0">
            <Copy className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-semibold text-text-primary">
              Download Link Copied
            </h4>
            <p className="text-[11px] text-text-muted truncate max-w-[220px]" title={detectedUrl}>
              {detectedUrl}
            </p>
          </div>
        </div>
        <button
          onClick={() => setDetectedUrl(null)}
          className="text-text-muted hover:text-text-primary p-0.5 rounded transition-colors"
          aria-label="Dismiss clipboard notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setDetectedUrl(null)}
          className="h-6 text-xs text-text-muted"
        >
          Dismiss
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            useCollectorStore.getState().addUrls(detectedUrl);
            useCollectorStore.getState().setDrawerOpen(true);
            toast({ title: "Opened in Link Collector" });
            setDetectedUrl(null);
          }}
          className="h-6 text-xs flex items-center gap-1"
        >
          <Inbox className="w-3 h-3" /> Collector
        </Button>
        <Button
          variant="default"
          size="sm"
          onClick={handleOpenDownload}
          className="h-6 text-xs flex items-center gap-1"
        >
          <Download className="w-3 h-3" /> Download
        </Button>
      </div>
    </div>
  );
};
