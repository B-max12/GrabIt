import { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ExternalLink, FolderOpen, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { openDownloadFile, revealDownloadFile } from "@/services/systemService";
import { tauriCommandError } from "@/services/tauri";
import { formatBytes } from "@/utils/formatBytes";
import { categoryById, type Download } from "@/types/download";
import { useSelectionStore } from "@/stores/selectionStore";
import { cn } from "@/lib/utils";

export function HistoryRow({ download }: { download: Download }) {
  const remove = useDownloadStore((s) => s.remove);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const category = categoryById(download.categoryId);

  const isSelected = useSelectionStore((s) => s.selectedIds.has(download.id));
  const isCursor = useSelectionStore((s) => s.cursorId === download.id);
  const selectSingle = useSelectionStore((s) => s.selectSingle);

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(`${download.destinationPath}/${download.filename}`);
      toast({ title: "Path copied" });
    } catch {
      toast({ title: "Could not copy path", variant: "error" });
    }
  };

  return (
    <>
      <article
        onClick={() => selectSingle(download.id)}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 md:grid-cols-[minmax(0,2.2fr)_110px_90px_150px_140px] transition-all cursor-pointer",
          isSelected || isCursor
            ? "bg-accent/10 ring-1 ring-accent/40 shadow-xs border-l-2 border-accent"
            : "hover:bg-muted/40"
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <CategoryIcon categoryId={download.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Link
            to={`/download/${download.id}`}
            className="block truncate text-sm font-medium underline-offset-2 hover:text-accent hover:underline"
          >
            {download.filename}
          </Link>
        </div>
        <span className="hidden text-xs text-muted-foreground md:block">{category?.name}</span>
        <span className="hidden text-sm tabular-nums text-muted-foreground md:block">
          {formatBytes(download.totalBytes)}
        </span>
        <span className="hidden text-xs text-muted-foreground md:block">
          {download.completedAt
            ? new Date(download.completedAt).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "Completed"}
        </span>
        <div className="flex items-center justify-end gap-0.5">
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Open ${download.filename}`}
            title="Open"
            onClick={() =>
              void openDownloadFile(download.id).catch((err) =>
                toast({
                  title: "Could not open the file",
                  description: tauriCommandError(err).message,
                  variant: "error",
                })
              )
            }
          >
            <ExternalLink className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Open folder for ${download.filename}`}
            title="Open Folder"
            onClick={() =>
              void revealDownloadFile(download.id).catch((err) =>
                toast({
                  title: "Could not open the folder",
                  description: tauriCommandError(err).message,
                  variant: "error",
                })
              )
            }
          >
            <FolderOpen className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Copy path for ${download.filename}`}
            title="Copy Path"
            onClick={copyPath}
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Delete ${download.filename}`}
            title="Delete"
            className="text-muted-foreground hover:text-danger"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </article>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete file?"
        description={`“${download.filename}” will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete File"
        onConfirm={() => {
          void remove(download.id);
          toast({ title: "File deleted", description: download.filename });
        }}
      />
    </>
  );
}
