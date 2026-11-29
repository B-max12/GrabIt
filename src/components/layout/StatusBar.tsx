import { useEffect, useState } from "react";
import { Activity, ArrowDownToLine, HardDrive, Shield } from "lucide-react";
import { formatSpeed } from "@/utils/formatSpeed";
import { formatBytes } from "@/utils/formatBytes";
import { checkDiskSpace } from "@/services/systemService";
import { isTauri } from "@/services/tauri";

export function StatusBar({ totalSpeed, activeCount }: { totalSpeed: number; activeCount: number }) {
  const [freeSpace, setFreeSpace] = useState<string>(isTauri() ? "Checking space..." : "Local storage");

  useEffect(() => {
    if (!isTauri()) return;
    const refresh = () => {
      void checkDiskSpace()
        .then((bytes) => {
          if (bytes > 0) {
            setFreeSpace(`${formatBytes(bytes)} Free`);
          }
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = setInterval(refresh, 15_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <footer className="flex h-9 shrink-0 items-center gap-5 border-t border-border bg-surface/60 px-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5 font-medium tabular-nums">
        <ArrowDownToLine className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
        {formatSpeed(totalSpeed)}
      </span>
      <span className="flex items-center gap-1.5 tabular-nums">
        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
        {activeCount} Active
      </span>
      <span className="hidden items-center gap-1.5 tabular-nums sm:flex">
        <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
        {freeSpace}
      </span>
      <span className="ml-auto hidden items-center gap-1.5 md:flex">
        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
        Local-first · No cloud
      </span>
    </footer>
  );
}
