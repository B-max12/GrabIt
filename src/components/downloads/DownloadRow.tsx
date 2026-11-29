import { Link } from "react-router-dom";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { DownloadProgress } from "./DownloadProgress";
import { DownloadActionsMenu } from "./DownloadActionsMenu";
import { etaOf, percentOf } from "@/hooks/useDownloads";
import { formatBytes } from "@/utils/formatBytes";
import { formatDuration } from "@/utils/formatDuration";
import { formatSpeed } from "@/utils/formatSpeed";
import { hostOf } from "@/types/common";
import { STATUS_LABELS, type Download } from "@/types/download";
import { cn } from "@/lib/utils";
import { RetryIndicator } from "./RetryIndicator";

import { useSelectionStore } from "@/stores/selectionStore";

export const DOWNLOAD_ROW_COLS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 md:grid-cols-[minmax(0,2.4fr)_minmax(140px,1.6fr)_88px_72px_36px]";

function statusOrEta(d: Download): React.ReactNode {
  if (d.status === "retrying") {
    return <RetryIndicator download={d} />;
  }
  if (d.status === "downloading") return formatDuration(etaOf(d));
  if (["paused", "queued", "failed", "cancelled", "verifying"].includes(d.status)) return STATUS_LABELS[d.status];
  if (d.status === "completed") return "Done";
  return "Pending";
}

export function DownloadRow({ download }: { download: Download }) {
  const pct = percentOf(download);
  const isSelected = useSelectionStore((s) => s.selectedIds.has(download.id));
  const isCursor = useSelectionStore((s) => s.cursorId === download.id);
  const selectSingle = useSelectionStore((s) => s.selectSingle);

  return (
    <article
      onClick={() => selectSingle(download.id)}
      className={cn(
        DOWNLOAD_ROW_COLS,
        "rounded-lg transition-all cursor-pointer",
        isSelected || isCursor
          ? "bg-accent/10 ring-1 ring-accent/40 shadow-xs border-l-2 border-accent"
          : "hover:bg-muted/50"
      )}
      style={{ paddingTop: "var(--row-pad)", paddingBottom: "var(--row-pad)" }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <CategoryIcon categoryId={download.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <Link
            to={`/download/${download.id}`}
            className="block truncate text-sm font-medium underline-offset-2 hover:text-accent hover:underline"
          >
            {download.filename}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{hostOf(download.url)}</p>
        </div>
      </div>
      <div className="hidden flex-col gap-1 md:flex">
        <DownloadProgress
          value={pct}
          indeterminate={download.status === "retrying" || download.status === "verifying"}
          ariaLabel={`Progress of ${download.filename}`}
          chunks={download.chunks}
          totalBytes={download.totalBytes}
        />
        <div className="flex justify-between text-[11px] tabular-nums text-muted-foreground">
          <span>{Math.round(pct)}%</span>
          <span>
            {formatBytes(download.downloadedBytes)}
            {download.totalBytes ? ` / ${formatBytes(download.totalBytes)}` : ""}
          </span>
        </div>
      </div>
      <div className="hidden text-right text-sm tabular-nums text-muted-foreground md:flex md:flex-col md:items-end">
        <span>{download.status === "downloading" ? formatSpeed(download.speedBps) : "Idle"}</span>
        {download.speedLimitBytes && download.status === "downloading" ? (
          <span className="text-[10px] text-accent/80">
            limit: {formatSpeed(download.speedLimitBytes)}
          </span>
        ) : null}
      </div>
      <span className="hidden text-right text-xs text-muted-foreground md:block">{statusOrEta(download)}</span>
      <DownloadActionsMenu download={download} />
    </article>
  );
}
