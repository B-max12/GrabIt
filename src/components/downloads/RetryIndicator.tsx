import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Download } from "@/types/download";

interface RetryIndicatorProps {
  download: Download;
  className?: string;
}

export function RetryIndicator({ download, className }: RetryIndicatorProps) {
  if (download.status !== "retrying") return null;

  const attempt = download.retryAttempt ?? 1;
  const maxRetries = download.maxRetries ?? 5;
  const inSec = download.retryInSec;

  return (
    <Badge
      variant="warning"
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs animate-pulse ${className ?? ""}`}
    >
      <RefreshCw className="h-3 w-3 animate-spin text-amber-500" />
      <span>
        Retrying {inSec !== undefined ? `in ${inSec}s` : "soon"} ({attempt}/{maxRetries})
      </span>
    </Badge>
  );
}
