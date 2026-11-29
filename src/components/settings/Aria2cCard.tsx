import { Zap, Info } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import type { Settings } from "@/types/settings";
import { cn } from "@/lib/utils";

interface Aria2cCardProps {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  className?: string;
}

export function Aria2cCard({ settings, update, className }: Aria2cCardProps) {
  const enabled = !!settings.aria2Enabled;
  const connections = settings.aria2Connections ?? 16;
  const splitSize = settings.aria2SplitSizeMb ?? 5;

  return (
    <div
      className={cn(
        "rounded-2xl border border-border/60 bg-surface/50 p-5 space-y-4 shadow-xs",
        className
      )}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              Aria2 High-Performance Engine
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
                Turbo
              </span>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Utilize aria2c segmented chunking for maximum multi-connection throughput on large HTTP downloads.
            </p>
          </div>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(v) => update({ aria2Enabled: v })}
          aria-label="Enable Aria2 backend"
        />
      </div>

      {enabled && (
        <div className="pt-2 border-t border-border/40 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground flex items-center justify-between">
              <span>Max Connections per Download</span>
              <span className="font-mono text-accent text-xs font-semibold">{connections}</span>
            </label>
            <Input
              type="number"
              min="1"
              max="32"
              value={connections}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!isNaN(val) && val >= 1 && val <= 32) {
                  update({ aria2Connections: val });
                }
              }}
              className="h-9 font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              Maximum concurrent server connections per file (1 to 32).
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground flex items-center justify-between">
              <span>Min Split Size (MB)</span>
              <span className="font-mono text-accent text-xs font-semibold">{splitSize} MB</span>
            </label>
            <Input
              type="number"
              min="1"
              max="50"
              value={splitSize}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!isNaN(val) && val >= 1 && val <= 50) {
                  update({ aria2SplitSizeMb: val });
                }
              }}
              className="h-9 font-mono text-xs"
            />
            <p className="text-[11px] text-muted-foreground">
              A chunk must be at least this size to be split into parallel streams.
            </p>
          </div>

          <div className="sm:col-span-2 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground flex items-start gap-2 border border-border/40">
            <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
            <span>
              When enabled and aria2c is installed on your system, Grabit transparently delegates supported direct file downloads to aria2c with live chunk progress tracking. Scribd documents and media streams continue to use their specialized engines.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
