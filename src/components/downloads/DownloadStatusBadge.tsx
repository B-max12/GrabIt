import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { STATUS_LABELS, type DownloadStatus } from "@/types/download";

const VARIANT: Record<DownloadStatus, BadgeVariant> = {
  queued: "secondary",
  analyzing: "info",
  waiting: "secondary",
  downloading: "accent",
  paused: "warning",
  retrying: "warning",
  verifying: "info",
  merging: "info",
  completed: "success",
  failed: "danger",
  cancelled: "secondary",
};

export function DownloadStatusBadge({ status, className }: { status: DownloadStatus; className?: string }) {
  return (
    <Badge variant={VARIANT[status]} className={className}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" aria-hidden="true" />
      {STATUS_LABELS[status]}
    </Badge>
  );
}
