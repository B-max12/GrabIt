import React, { useState, useEffect } from "react";
import {
  Calendar,
  Gauge,
  Play,
  Pause,
  RotateCcw,
  Save,
  Moon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  ScheduleGrid as ScheduleGridType,
  ScheduleMode,
  createDefaultScheduleGrid,
} from "@/types/schedule";
import { useQueueStore } from "@/stores/queueStore";
import { cn } from "@/lib/utils";

const DAYS = [
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
] as const;

export const ScheduleGrid: React.FC = () => {
  const serverGrid = useQueueStore((s) => s.scheduleGrid);
  const serverAltSpeed = useQueueStore((s) => s.altSpeedLimitBytes);
  const updateScheduleGrid = useQueueStore((s) => s.updateScheduleGrid);
  const updateAltSpeedLimit = useQueueStore((s) => s.updateAltSpeedLimit);

  const [grid, setGrid] = useState<ScheduleGridType>(() => serverGrid ?? createDefaultScheduleGrid());
  const [paintMode, setPaintMode] = useState<ScheduleMode>("limited");
  const [altSpeedKBs, setAltSpeedKBs] = useState<number>(() =>
    Math.round((serverAltSpeed || 1048576) / 1024)
  );
  const [isMouseDown, setIsMouseDown] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (serverGrid) {
      setGrid(serverGrid);
    }
  }, [serverGrid]);

  useEffect(() => {
    if (serverAltSpeed != null) {
      setAltSpeedKBs(Math.round((serverAltSpeed || 1048576) / 1024));
    }
  }, [serverAltSpeed]);

  const now = new Date();
  const currentHour = now.getHours();
  const currentDayIndex = (now.getDay() + 6) % 7; // Convert Sunday=0 to Monday=0

  const handleCellPaint = (dayKey: keyof ScheduleGridType, hour: number) => {
    setGrid((prev) => {
      const nextDay = [...prev[dayKey]];
      nextDay[hour] = paintMode;
      return { ...prev, [dayKey]: nextDay };
    });
    setHasChanges(true);
  };

  const handleCellClick = (dayKey: keyof ScheduleGridType, hour: number) => {
    setGrid((prev) => {
      const current = prev[dayKey][hour];
      const nextMode: ScheduleMode =
        current === "full" ? "limited" : current === "limited" ? "paused" : "full";
      const nextDay = [...prev[dayKey]];
      nextDay[hour] = nextMode;
      return { ...prev, [dayKey]: nextDay };
    });
    setHasChanges(true);
  };

  const handleSetAll = (mode: ScheduleMode) => {
    const next: ScheduleGridType = {
      mon: Array(24).fill(mode),
      tue: Array(24).fill(mode),
      wed: Array(24).fill(mode),
      thu: Array(24).fill(mode),
      fri: Array(24).fill(mode),
      sat: Array(24).fill(mode),
      sun: Array(24).fill(mode),
    };
    setGrid(next);
    setHasChanges(true);
  };

  const handlePresetWorkHours = () => {
    // 09:00 to 18:00 limited, rest full
    const next = createDefaultScheduleGrid();
    for (const d of DAYS) {
      for (let h = 9; h < 18; h++) {
        next[d.key][h] = "limited";
      }
    }
    setGrid(next);
    setHasChanges(true);
  };

  const handleSave = async () => {
    await updateScheduleGrid(grid);
    await updateAltSpeedLimit(altSpeedKBs * 1024);
    setHasChanges(false);
  };

  const getCellColor = (mode: ScheduleMode) => {
    switch (mode) {
      case "full":
        return "bg-emerald-500/25 border-emerald-500/40 hover:bg-emerald-500/40 text-emerald-400";
      case "limited":
        return "bg-amber-500/25 border-amber-500/40 hover:bg-amber-500/40 text-amber-300";
      case "paused":
        return "bg-rose-500/25 border-rose-500/40 hover:bg-rose-500/40 text-rose-300";
    }
  };

  return (
    <div
      className="card p-5 space-y-4 select-none"
      onMouseUp={() => setIsMouseDown(false)}
      onMouseLeave={() => setIsMouseDown(false)}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-semibold text-text-primary">24/7 Bandwidth Timetable</h3>
            <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
              Active Hour: {String(currentHour).padStart(2, "0")}:00
            </Badge>
          </div>
          <p className="text-xs text-text-muted mt-0.5">
            Click any cell to cycle mode, or choose a paint tool and drag across the schedule grid.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasChanges && (
            <Button
              variant="default"
              size="sm"
              onClick={handleSave}
              className="h-7 text-xs flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Timetable
            </Button>
          )}
        </div>
      </div>

      {/* Paint Tool Palette & Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg bg-surface-subtle border border-border/40 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-text-muted">Paint Tool:</span>
          <Button
            type="button"
            variant={paintMode === "full" ? "default" : "secondary"}
            size="sm"
            onClick={() => setPaintMode("full")}
            className="h-6 text-[11px] px-2 flex items-center gap-1 text-emerald-400"
          >
            <Play className="w-2.5 h-2.5 fill-current" /> Full Speed
          </Button>
          <Button
            type="button"
            variant={paintMode === "limited" ? "default" : "secondary"}
            size="sm"
            onClick={() => setPaintMode("limited")}
            className="h-6 text-[11px] px-2 flex items-center gap-1 text-amber-400"
          >
            <Gauge className="w-2.5 h-2.5" /> Limited Speed
          </Button>
          <Button
            type="button"
            variant={paintMode === "paused" ? "default" : "secondary"}
            size="sm"
            onClick={() => setPaintMode("paused")}
            className="h-6 text-[11px] px-2 flex items-center gap-1 text-rose-400"
          >
            <Pause className="w-2.5 h-2.5 fill-current" /> Paused
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handlePresetWorkHours}
            className="h-6 text-[11px] px-2 flex items-center gap-1"
            title="Limit speed during 09:00-18:00 work hours"
          >
            <Moon className="w-3 h-3 text-text-muted" /> Workday Preset
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => handleSetAll("full")}
            className="h-6 text-[11px] px-2 flex items-center gap-1 text-text-muted hover:text-text-primary"
          >
            <RotateCcw className="w-3 h-3" /> Reset Full
          </Button>
        </div>
      </div>

      {/* Grid Container */}
      <div className="overflow-x-auto pb-1">
        <div className="min-w-[700px] space-y-1">
          {/* Hour Labels */}
          <div className="grid grid-cols-[50px_repeat(24,1fr)] gap-1 text-[10px] font-mono text-text-muted text-center items-center">
            <span className="text-left font-sans text-xs">Hour</span>
            {Array.from({ length: 24 }).map((_, h) => (
              <span
                key={h}
                className={cn(
                  "py-0.5 rounded",
                  h === currentHour && "text-accent font-bold bg-accent/10"
                )}
              >
                {h}
              </span>
            ))}
          </div>

          {/* Days Rows */}
          {DAYS.map((day, dayIdx) => (
            <div
              key={day.key}
              className="grid grid-cols-[50px_repeat(24,1fr)] gap-1 items-center"
            >
              <span
                className={cn(
                  "text-xs font-medium",
                  dayIdx === currentDayIndex ? "text-accent font-semibold" : "text-text-muted"
                )}
              >
                {day.label}
              </span>
              {Array.from({ length: 24 }).map((_, hour) => {
                const mode = grid[day.key][hour];
                const isCurrentSlot = dayIdx === currentDayIndex && hour === currentHour;

                return (
                  <div
                    key={hour}
                    onMouseDown={() => {
                      setIsMouseDown(true);
                      handleCellPaint(day.key, hour);
                    }}
                    onMouseEnter={() => {
                      if (isMouseDown) {
                        handleCellPaint(day.key, hour);
                      }
                    }}
                    onClick={() => handleCellClick(day.key, hour)}
                    className={cn(
                      "h-6 rounded border cursor-pointer transition-all flex items-center justify-center text-[9px] font-mono font-medium",
                      getCellColor(mode),
                      isCurrentSlot && "ring-2 ring-accent ring-offset-1 ring-offset-surface-base"
                    )}
                    title={`${day.label} ${String(hour).padStart(2, "0")}:00 | Mode: ${mode.toUpperCase()} (Click to change)`}
                  >
                    {mode === "full" ? "F" : mode === "limited" ? "L" : "P"}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Alternate Speed Limit Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border/40 text-xs">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-amber-400" />
          <Label htmlFor="alt-speed" className="text-xs text-text-muted">
            Alternate Speed Limit for <span className="text-amber-400 font-medium">Limited</span> hours:
          </Label>
          <div className="flex items-center gap-1">
            <Input
              id="alt-speed"
              type="number"
              min="64"
              step="128"
              value={altSpeedKBs}
              onChange={(e) => {
                setAltSpeedKBs(Math.max(64, parseInt(e.target.value) || 0));
                setHasChanges(true);
              }}
              className="h-7 w-24 text-xs font-mono"
            />
            <span className="text-xs text-text-muted">KB/s</span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-text-muted">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 inline-block" /> Full
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 inline-block" /> Limited
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 inline-block" /> Paused
          </span>
        </div>
      </div>
    </div>
  );
};
