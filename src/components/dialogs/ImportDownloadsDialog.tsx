import { useState, useRef, type ChangeEvent } from "react";
import { Upload, FileUp, ListPlus, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { autoParseImports, type ImportCandidate } from "@/services/importExportService";

interface ImportDownloadsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ImportDownloadsDialog({ open, onOpenChange }: ImportDownloadsDialogProps) {
  const queue = useDownloadStore((s) => s.queue);
  const [detectedFormat, setDetectedFormat] = useState<string>("");
  const [candidates, setCandidates] = useState<ImportCandidate[]>([]);
  const [rawText, setRawText] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleParse = (text: string) => {
    setRawText(text);
    if (!text.trim()) {
      setCandidates([]);
      setDetectedFormat("");
      return;
    }
    const { format, items } = autoParseImports(text);
    setDetectedFormat(format);
    setCandidates(items);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      handleParse(text);
    };
    reader.readAsText(file);
  };

  const handleToggleSelectAll = (checked: boolean) => {
    setCandidates((prev) => prev.map((c) => ({ ...c, selected: checked })));
  };

  const handleToggleItem = (index: number) => {
    setCandidates((prev) =>
      prev.map((c, i) => (i === index ? { ...c, selected: !c.selected } : c))
    );
  };

  const handleImport = async () => {
    const selected = candidates.filter((c) => c.selected);
    if (selected.length === 0) return;

    let successCount = 0;
    for (const item of selected) {
      try {
        await queue({
          url: item.url,
          filename: item.filename,
          destinationDir: item.destinationDir,
        });
        successCount++;
      } catch (e) {
        console.error("Failed to queue imported URL:", item.url, e);
      }
    }

    toast({
      title: `Successfully imported ${successCount} downloads`,
      description: `Format: ${detectedFormat}`,
      variant: "success",
    });

    onOpenChange(false);
    // Reset state
    setCandidates([]);
    setRawText("");
    setDetectedFormat("");
  };

  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-accent" />
            Import Downloads
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Import links from IDM (.ef2), JDownloader (.crawljob), CSV, JSON, or plain text URL lists.
          </p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* File Upload & Paste input */}
          <div className="flex gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".ef2,.crawljob,.txt,.csv,.json"
              className="hidden"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="gap-1.5 text-xs"
            >
              <FileUp className="h-3.5 w-3.5" /> Select File
            </Button>
            {detectedFormat && (
              <span className="inline-flex items-center text-xs font-medium text-accent px-2.5 py-1 bg-accent/10 rounded-md border border-accent/20">
                Detected: {detectedFormat}
              </span>
            )}
          </div>

          <textarea
            value={rawText}
            onChange={(e) => handleParse(e.target.value)}
            placeholder="Or paste links or file contents here (one URL per line, IDM .ef2, JDownloader .crawljob)..."
            rows={candidates.length > 0 ? 3 : 5}
            className="w-full rounded-md border border-border bg-background p-2.5 text-xs font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent"
          />

          {/* Parsed Candidates Checklist */}
          {candidates.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={selectedCount === candidates.length && candidates.length > 0}
                    onChange={(e) => handleToggleSelectAll(e.target.checked)}
                    className="rounded border-border text-accent"
                  />
                  <span>Select All ({selectedCount} / {candidates.length})</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setCandidates([]);
                    setRawText("");
                    setDetectedFormat("");
                  }}
                  className="hover:text-danger text-[11px] inline-flex items-center gap-1"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </div>

              <div className="max-h-[180px] overflow-auto rounded-lg border border-border bg-surface/50 divide-y divide-border/40">
                {candidates.map((c, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleToggleItem(idx)}
                    className="flex items-center gap-2.5 p-2 text-xs hover:bg-muted/40 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={c.selected}
                      onChange={() => {}}
                      className="rounded border-border text-accent flex-shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {c.filename || c.url}
                      </p>
                      <p className="truncate text-[10px] text-muted-foreground font-mono">
                        {c.url}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleImport}
            disabled={selectedCount === 0}
            className="gap-1.5"
          >
            <ListPlus className="h-3.5 w-3.5" /> Queue Selected ({selectedCount})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
