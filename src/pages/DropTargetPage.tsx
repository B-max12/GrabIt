import React, { useState } from "react";
import { ArrowDown, Check, Layers, Sparkles } from "lucide-react";
import { startDownload } from "@/services/downloadService";
import { isMagnetUrl } from "@/utils/validators";
import { parseTorrent, startTorrentDownload } from "@/services/torrentService";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";

export default function DropTargetPage() {
  const [isOver, setIsOver] = useState(false);
  const [success, setSuccess] = useState(false);
  const [processing, setProcessing] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOver(false);

    let droppedText = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");

    if (!droppedText && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      droppedText = file.name;
    }

    const trimmed = (droppedText || "").trim();
    if (!trimmed) return;

    setProcessing(true);
    try {
      if (isMagnetUrl(trimmed)) {
        const info = await parseTorrent(trimmed);
        await startTorrentDownload(info);
        toast({ title: "Torrent queued", description: info.name });
      } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        await startDownload({ url: trimmed });
        toast({ title: "Download started", description: trimmed });
      }

      setSuccess(true);
      setTimeout(() => setSuccess(false), 2000);
    } catch {
      toast({ title: "Drop failed", description: "Could not start download from dropped item.", variant: "error" });
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "fixed inset-0 select-none flex flex-col items-center justify-center p-3 cursor-pointer overflow-hidden",
        "bg-background/85 backdrop-blur-xl border-2 transition-all duration-300 rounded-3xl",
        isOver
          ? "border-primary bg-primary/10 shadow-[0_0_30px_rgba(var(--accent),0.3)] scale-105"
          : "border-border/60 hover:border-primary/50 shadow-xl",
        success && "border-green-500 bg-green-500/10"
      )}
    >
      <div className="relative flex flex-col items-center justify-center gap-1.5 text-center">
        {success ? (
          <div className="p-3 rounded-full bg-green-500/20 text-green-500 animate-scale-in">
            <Check className="h-6 w-6 stroke-[3]" />
          </div>
        ) : processing ? (
          <div className="p-3 rounded-full bg-primary/20 text-primary animate-spin">
            <Sparkles className="h-6 w-6" />
          </div>
        ) : isOver ? (
          <div className="p-3 rounded-full bg-primary/20 text-primary animate-bounce">
            <Layers className="h-6 w-6" />
          </div>
        ) : (
          <div className="p-3 rounded-full bg-muted/40 text-muted-foreground border border-border/40">
            <ArrowDown className="h-6 w-6" />
          </div>
        )}

        <div className="space-y-0.5">
          <p className="text-xs font-bold tracking-tight text-foreground">
            {success ? "Queued!" : isOver ? "Release to Download" : "Drop Link Here"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            URLs or Magnet Links
          </p>
        </div>
      </div>
    </div>
  );
}
