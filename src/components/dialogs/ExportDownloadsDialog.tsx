import { useState, useMemo } from "react";
import { Download, Copy, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import {
  exportAsJson,
  exportAsCsv,
  exportAsWgetScript,
  exportAsAria2Input,
  type ExportFormat,
} from "@/services/importExportService";
import type { Download as DownloadItem } from "@/types/download";

interface ExportDownloadsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  downloads?: DownloadItem[];
}

export function ExportDownloadsDialog({ open, onOpenChange, downloads: propDownloads }: ExportDownloadsDialogProps) {
  const storeDownloads = useDownloadStore((s) => s.downloads);
  const downloads = propDownloads ?? storeDownloads;
  const [format, setFormat] = useState<ExportFormat>("json");
  const [filter, setFilter] = useState<"all" | "completed" | "active">("all");
  const [copied, setCopied] = useState(false);

  const filteredDownloads = useMemo(() => {
    if (filter === "completed") return downloads.filter((d) => d.status === "completed");
    if (filter === "active") return downloads.filter((d) => d.status === "downloading" || d.status === "queued");
    return downloads;
  }, [downloads, filter]);

  const exportContent = useMemo(() => {
    switch (format) {
      case "json":
        return exportAsJson(filteredDownloads);
      case "csv":
        return exportAsCsv(filteredDownloads);
      case "wget":
        return exportAsWgetScript(filteredDownloads);
      case "aria2":
        return exportAsAria2Input(filteredDownloads);
    }
  }, [filteredDownloads, format]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: "Export copied to clipboard", variant: "success" });
    } catch {
      toast({ title: "Failed to copy", variant: "error" });
    }
  };

  const handleDownloadFile = () => {
    const ext = format === "json" ? "json" : format === "csv" ? "csv" : format === "wget" ? "sh" : "txt";
    const mime = format === "json" ? "application/json" : format === "csv" ? "text/csv" : "text/plain";
    const blob = new Blob([exportContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `grabit.export.${new Date().toISOString().slice(0, 10)}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "File saved successfully", variant: "success" });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5 text-accent" />
            Export Downloads
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Export download links to universal formats for backups or external downloaders.
          </p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Format Selection */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Export Format</label>
              <Select
                value={format}
                onChange={(e) => setFormat(e.target.value as ExportFormat)}
                className="w-full text-xs"
              >
                <option value="json">Grabit JSON (.json)</option>
                <option value="csv">CSV Spreadsheet (.csv)</option>
                <option value="wget">Wget Bash Script (.sh)</option>
                <option value="aria2">Aria2 Input File (.txt)</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Items to Export</label>
              <Select
                value={filter}
                onChange={(e) => setFilter(e.target.value as any)}
                className="w-full text-xs"
              >
                <option value="all">All Downloads ({downloads.length})</option>
                <option value="completed">Completed Only ({downloads.filter((d) => d.status === "completed").length})</option>
                <option value="active">Active Only ({downloads.filter((d) => d.status === "downloading" || d.status === "queued").length})</option>
              </Select>
            </div>
          </div>

          {/* Code Preview */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs text-muted-foreground">
              <span>Preview ({filteredDownloads.length} items)</span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 hover:text-foreground text-[11px]"
              >
                {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy Content"}
              </button>
            </div>
            <pre className="max-h-[160px] overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-[11px] font-mono leading-relaxed text-muted-foreground select-all">
              {exportContent.slice(0, 2000)}
              {exportContent.length > 2000 ? "\n... (truncated for preview)" : ""}
            </pre>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" size="sm" onClick={handleDownloadFile} disabled={filteredDownloads.length === 0}>
            Save File
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
