import { cn } from "@/lib/utils";

export function DownloadProgress({
  value,
  indeterminate,
  className,
  size = "sm",
  ariaLabel = "Progress",
}: {
  value: number;
  indeterminate?: boolean;
  className?: string;
  size?: "sm" | "lg";
  ariaLabel?: string;
}) {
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
