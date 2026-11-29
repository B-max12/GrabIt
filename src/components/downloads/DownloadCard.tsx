import { Link } from "react-router-dom";
import { Pause, Play } from "lucide-react";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { DownloadProgress } from "./DownloadProgress";
import { DownloadStatusBadge } from "./DownloadStatusBadge";
import { DownloadActionsMenu } from "./DownloadActionsMenu";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import { etaOf, percentOf } from "@/hooks/useDownloads";
import { formatBytes } from "@/utils/formatBytes";
import { formatDuration } from "@/utils/formatDuration";
import { formatSpeed } from "@/utils/formatSpeed";
import { hostOf } from "@/types/common";
import type { Download } from "@/types/download";

export function DownloadCard({ download }: { download: Download }) {
  const pause = useDownloadStore((s) => s.pause);
  const resume = useDownloadStore((s) => s.resume);
  const pct = percentOf(download);
  const isDownloading = download.status === "downloading";

  return (
    <div className="card card-hover p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
          <CategoryIcon categoryId={download.categoryId} className="h-4 w-4 text-muted-foreground" />
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to={`/download/${download.id}`}
            className="block truncate text-sm font-medium underline-offset-2 hover:text-accent hover:underline"
          >
            {download.filename}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{hostOf(download.url)}</p>
        </div>
        <DownloadStatusBadge status={download.status} />
        <DownloadActionsMenu download={download} />
      </div>
      <DownloadProgress
        className="mt-3"
        value={pct}
        indeterminate={download.status === "retrying" || download.status === "verifying"}
        ariaLabel={`Progress of ${download.filename}`}
        chunks={download.chunks}
        totalBytes={download.totalBytes}
      />
      <div className="mt-2.5 flex items-center justify-between text-xs tabular-nums text-muted-foreground">
        <span>
          {formatBytes(download.downloadedBytes)} / {formatBytes(download.totalBytes)} · {Math.round(pct)}%
        </span>
        <span className="flex items-center gap-3">
          <span>{isDownloading ? formatSpeed(download.speedBps) : "Idle"}</span>
          <span>{formatDuration(etaOf(download))}</span>
          {isDownloading ? (
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => pause(download.id)}
              aria-label={`Pause ${download.filename}`}
              title="Pause"
            >
              <Pause className="h-4 w-4" />
            </Button>
          ) : download.status === "paused" ? (
            <Button
              variant="ghost"
              size="iconSm"
              onClick={() => resume(download.id)}
              aria-label={`Resume ${download.filename}`}
              title="Resume"
            >
              <Play className="h-4 w-4" />
            </Button>
          ) : null}
        </span>
      </div>
    </div>
  );
}
