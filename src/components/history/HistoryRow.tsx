import { useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ExternalLink, FolderOpen, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { formatBytes } from "@/utils/formatBytes";
import { categoryById, type Download } from "@/types/download";

export function HistoryRow({ download }: { download: Download }) {
  const remove = useDownloadStore((s) => s.remove);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const category = categoryById(download.categoryId);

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
      <article className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 md:grid-cols-[minmax(0,2.2fr)_110px_90px_150px_140px] hover:bg-muted/40 transition-colors">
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
            : "—"}
        </span>
        <div className="flex items-center justify-end gap-0.5">
          <Button
            variant="ghost"
            size="iconSm"
            aria-label={`Open ${download.filename}`}
            title="Open"
            onClick={() =>
              toast({
                title: "Opening files requires shell integration",
                description: "Native opener arrives in desktop integration phase.",
              })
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
              toast({
                title: "Opening folders requires shell integration",
                description: "Native opener arrives in desktop integration phase.",
              })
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
          remove(download.id);
          toast({ title: "File deleted", description: download.filename });
        }}
      />
    </>
  );
}
