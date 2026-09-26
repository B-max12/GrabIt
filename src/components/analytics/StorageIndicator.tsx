import { useEffect, useState } from "react";
import { formatBytes } from "@/utils/formatBytes";
import { isTauri, tauriInvoke } from "@/services/tauri";

const TB = 1_099_511_627_776;

export function StorageIndicator({
  usedBytes: defaultUsed = 442 * 1024 * 1024 * 1024,
  totalBytes: defaultTotal = TB,
}: {
  usedBytes?: number;
  totalBytes?: number;
}) {
  const [usedBytes, setUsedBytes] = useState(defaultUsed);
  const [totalBytes, setTotalBytes] = useState(defaultTotal);

  useEffect(() => {
    if (isTauri()) {
      tauriInvoke<{ path: string; freeBytes: number; totalBytes: number }>("get_disk_info")
        .then((res) => {
          if (res.totalBytes > 0) {
            setTotalBytes(res.totalBytes);
            setUsedBytes(res.totalBytes - res.freeBytes);
          }
        })
        .catch(() => {});
    }
  }, []);

  const pct = Math.min(100, (usedBytes / totalBytes) * 100);

  return (
    <div className="card p-5">
      <h2 className="text-sm font-semibold">Storage</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {formatBytes(usedBytes)} / {formatBytes(totalBytes)}
      </p>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        aria-label="Disk usage"
        className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-accent/80 transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {Math.round(pct)}% used · {formatBytes(totalBytes - usedBytes)} free
      </p>
    </div>
  );
}
