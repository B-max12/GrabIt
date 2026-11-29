import { Copy, FileWarning, ArrowRight, RotateCw, Replace } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { DuplicateCheckResult } from "@/services/downloadService";

interface DuplicateWarningDialogProps {
  open: boolean;
  duplicateInfo: DuplicateCheckResult | null;
  currentFilename: string;
  onConfirmRename: (newFilename: string) => void;
  onConfirmOverwrite: () => void;
  onConfirmResume?: (existingId: string) => void;
  onCancel: () => void;
}

export function DuplicateWarningDialog({
  open,
  duplicateInfo,
  currentFilename,
  onConfirmRename,
  onConfirmOverwrite,
  onConfirmResume,
  onCancel,
}: DuplicateWarningDialogProps) {
  if (!duplicateInfo) return null;

  const suggestedName = duplicateInfo.suggestedFilename || `${currentFilename} (1)`;
  const matchReason =
    duplicateInfo.matchType === "url"
      ? "A download with the exact same URL was found in your library."
      : duplicateInfo.matchType === "file_disk"
      ? "A file with this name already exists in your target download folder."
      : "A download with this destination path already exists in your database.";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onCancel()}>
      <DialogContent className="max-w-md sm:rounded-2xl border-amber-500/30 bg-surface/95 backdrop-blur-md">
        <DialogHeader className="gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
              <FileWarning className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-semibold">Duplicate Download Detected</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                {matchReason}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="my-2 rounded-xl border border-border/60 bg-muted/30 p-3.5 text-xs space-y-2">
          <div className="flex justify-between items-center text-muted-foreground">
            <span>Requested File:</span>
            <span className="font-mono text-foreground truncate max-w-[220px]" title={currentFilename}>
              {currentFilename}
            </span>
          </div>
          {duplicateInfo.existingStatus && (
            <div className="flex justify-between items-center text-muted-foreground">
              <span>Existing Status:</span>
              <span className="capitalize font-medium text-foreground">
                {duplicateInfo.existingStatus}
              </span>
            </div>
          )}
          {duplicateInfo.existingPath && (
            <div className="flex flex-col gap-0.5 text-muted-foreground">
              <span>Location:</span>
              <span className="font-mono text-[11px] text-foreground/80 truncate" title={duplicateInfo.existingPath}>
                {duplicateInfo.existingPath}
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-col gap-2 pt-2">
          {/* Action 1: Rename (Recommended) */}
          <Button
            variant="default"
            className="w-full justify-between group"
            onClick={() => onConfirmRename(suggestedName)}
          >
            <span className="flex items-center gap-2">
              <Copy className="h-4 w-4" />
              <span>Download as <strong className="font-semibold underline decoration-primary/50">{suggestedName}</strong></span>
            </span>
            <ArrowRight className="h-4 w-4 opacity-70 group-hover:translate-x-1 transition-transform" />
          </Button>

          {/* Action 2: Resume / Re-use existing download if applicable */}
          {duplicateInfo.existingId && onConfirmResume && (
            <Button
              variant="secondary"
              className="w-full justify-start gap-2 text-xs"
              onClick={() => onConfirmResume(duplicateInfo.existingId!)}
            >
              <RotateCw className="h-4 w-4 text-primary" />
              <span>Resume / View Existing Download</span>
            </Button>
          )}

          {/* Action 3: Overwrite */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground text-xs hover:text-foreground"
              onClick={onCancel}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={onConfirmOverwrite}
            >
              <Replace className="h-3.5 w-3.5" />
              <span>Overwrite Existing</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
