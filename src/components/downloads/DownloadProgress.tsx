import { cn } from "@/lib/utils";
import type { ChunkProgress } from "@/types/download";
import { ChunkProgressBar } from "./ChunkProgressBar";

export function DownloadProgress({
  value,
  indeterminate,
  className,
  size = "sm",
  ariaLabel = "Progress",
  chunks,
  totalBytes,
  showLegend,
}: {
  value: number;
  indeterminate?: boolean;
  className?: string;
  size?: "sm" | "lg";
  ariaLabel?: string;
  chunks?: ChunkProgress[];
  totalBytes?: number;
  showLegend?: boolean;
}) {
  // If multi-connection parallel chunk information is available, render the multi-segment bar
  if (chunks && chunks.length > 1 && totalBytes && totalBytes > 0 && !indeterminate) {
    return (
      <ChunkProgressBar
        chunks={chunks}
        totalBytes={totalBytes}
        size={size === "lg" ? "lg" : "sm"}
        className={className}
        showLegend={showLegend}
      />
    );
  }

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : Math.round(value)}
      aria-label={ariaLabel}
      className={cn("w-full overflow-hidden rounded-full bg-muted", size === "lg" ? "h-2.5" : "h-1.5", className)}
    >
      {indeterminate ? (
        <div className="h-full w-1/3 animate-progress-indeterminate rounded-full bg-accent" />
      ) : (
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300"
          style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        />
      )}
    </div>
  );
}
