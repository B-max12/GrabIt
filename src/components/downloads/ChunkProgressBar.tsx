import React from "react";
import { cn } from "@/lib/utils";
import type { ChunkProgress } from "@/types/download";
import { formatBytes } from "@/utils/formatBytes";
import { formatSpeed } from "@/utils/formatSpeed";

interface ChunkProgressBarProps {
  chunks: ChunkProgress[];
  totalBytes?: number;
  className?: string;
  size?: "sm" | "md" | "lg";
  showLegend?: boolean;
}

// Curated vibrant connection palette for distinct worker visual feedback
const WORKER_COLORS = [
  "from-amber-500 to-yellow-400 border-amber-400/40",
  "from-emerald-500 to-teal-400 border-emerald-400/40",
  "from-cyan-500 to-blue-400 border-cyan-400/40",
  "from-violet-500 to-purple-400 border-violet-400/40",
  "from-rose-500 to-pink-400 border-rose-400/40",
  "from-orange-500 to-amber-400 border-orange-400/40",
  "from-sky-500 to-indigo-400 border-sky-400/40",
  "from-fuchsia-500 to-pink-400 border-fuchsia-400/40",
];

export const ChunkProgressBar: React.FC<ChunkProgressBarProps> = ({
  chunks,
  totalBytes,
  className,
  size = "md",
  showLegend = false,
}) => {
  if (!chunks || chunks.length === 0 || !totalBytes || totalBytes <= 0) {
    return null;
  }

  const heightClass =
    size === "lg" ? "h-3.5" : size === "md" ? "h-2.5" : "h-1.5";

  return (
    <div className={cn("w-full space-y-1.5", className)}>
      {/* Outer multi-segment container */}
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-full bg-muted/60 p-[1px] shadow-inner backdrop-blur-sm border border-border/40",
          heightClass
        )}
        role="progressbar"
        aria-label="Parallel chunk progress"
      >
        {chunks.map((chunk, index) => {
          const chunkLen = Math.max(1, chunk.endByte - chunk.startByte + 1);
          const leftPercent = Math.min(100, Math.max(0, (chunk.startByte / totalBytes) * 100));
          const widthPercent = Math.min(
            100 - leftPercent,
            Math.max(0.2, (chunkLen / totalBytes) * 100)
          );

          const downloadedInChunk = Math.max(
            0,
            Math.min(chunkLen, chunk.currentByte - chunk.startByte)
          );
          const chunkFillPercent = Math.min(100, (downloadedInChunk / chunkLen) * 100);
          const colorGradient = WORKER_COLORS[index % WORKER_COLORS.length];
          const isCompleted = chunk.status === "completed" || chunkFillPercent >= 100;
          const isActive = chunk.status === "downloading" && chunk.speed > 0;

          const tooltip = `Part ${index + 1}: ${formatBytes(downloadedInChunk)} / ${formatBytes(
            chunkLen
          )} (${Math.round(chunkFillPercent)}%) ${
            isActive ? `• ${formatSpeed(chunk.speed)}` : isCompleted ? "• Done" : "• Idle"
          }`;

          return (
            <div
              key={`${chunk.index}-${chunk.startByte}`}
              className="absolute top-0 bottom-0 overflow-hidden border-r border-background/50 last:border-r-0 transition-all duration-300"
              style={{
                left: `${leftPercent}%`,
                width: `${widthPercent}%`,
              }}
              title={tooltip}
            >
              {/* Background of allocated chunk slot */}
              <div className="absolute inset-0 bg-secondary/30" />

              {/* Downloaded fill inside slot */}
              <div
                className={cn(
                  "h-full rounded-r-sm bg-gradient-to-r transition-all duration-200",
                  colorGradient,
                  isActive && "animate-pulse"
                )}
                style={{
                  width: `${chunkFillPercent}%`,
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Optional detailed connection legend */}
      {showLegend && (
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground">
            {chunks.length} Connections:
          </span>
          {chunks.map((chunk, idx) => {
            const colorClass = WORKER_COLORS[idx % WORKER_COLORS.length].split(" ")[0];
            const isCompleted = chunk.status === "completed";
            const chunkLen = Math.max(1, chunk.endByte - chunk.startByte + 1);
            const downloaded = Math.max(0, chunk.currentByte - chunk.startByte);
            const pct = Math.min(100, Math.round((downloaded / chunkLen) * 100));

            return (
              <div
                key={chunk.index}
                className="flex items-center gap-1 rounded bg-secondary/40 px-1.5 py-0.5 border border-border/30"
                title={`Bytes ${chunk.startByte}-${chunk.endByte}`}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full bg-gradient-to-r", colorClass)} />
                <span className="font-mono">#{idx + 1}</span>
                <span>{pct}%</span>
                {chunk.speed > 0 && !isCompleted && (
                  <span className="text-[10px] text-accent font-medium">
                    {formatSpeed(chunk.speed)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
