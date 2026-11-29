import { useState, useEffect } from "react";
import { Gauge, Check } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import type { Download } from "@/types/download";

interface SpeedLimitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  download: Download;
}

const PRESETS = [
  { label: "Unlimited", kbs: 0 },
  { label: "512 KB/s", kbs: 512 },
  { label: "1 MB/s", kbs: 1024 },
  { label: "2 MB/s", kbs: 2048 },
  { label: "5 MB/s", kbs: 5120 },
  { label: "10 MB/s", kbs: 10240 },
];

export function SpeedLimitDialog({ open, onOpenChange, download }: SpeedLimitDialogProps) {
  const setSpeedLimit = useDownloadStore((s) => s.setSpeedLimit);

  // Initial value in KB/s
  const currentLimitKbs = download.speedLimitBytes
    ? Math.round(download.speedLimitBytes / 1024)
    : 0;

  const [limitKbs, setLimitKbs] = useState<number>(currentLimitKbs);
  const [customValue, setCustomValue] = useState<string>(
    currentLimitKbs > 0
      ? currentLimitKbs >= 1024 && currentLimitKbs % 1024 === 0
        ? (currentLimitKbs / 1024).toString()
        : currentLimitKbs.toString()
      : ""
  );
  const [unit, setUnit] = useState<"KB/s" | "MB/s">(
    currentLimitKbs >= 1024 && currentLimitKbs % 1024 === 0 ? "MB/s" : "KB/s"
  );

  useEffect(() => {
    if (open) {
      const kbs = download.speedLimitBytes ? Math.round(download.speedLimitBytes / 1024) : 0;
      setLimitKbs(kbs);
      if (kbs > 0) {
        if (kbs >= 1024 && kbs % 1024 === 0) {
          setCustomValue((kbs / 1024).toString());
          setUnit("MB/s");
        } else {
          setCustomValue(kbs.toString());
          setUnit("KB/s");
        }
      } else {
        setCustomValue("");
        setUnit("MB/s");
      }
    }
  }, [open, download.speedLimitBytes]);

  const handlePreset = (kbs: number) => {
    setLimitKbs(kbs);
    if (kbs === 0) {
      setCustomValue("");
    } else if (kbs >= 1024 && kbs % 1024 === 0) {
      setCustomValue((kbs / 1024).toString());
      setUnit("MB/s");
    } else {
      setCustomValue(kbs.toString());
      setUnit("KB/s");
    }
  };

  const handleCustomChange = (val: string) => {
    setCustomValue(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      const kbs = unit === "MB/s" ? Math.round(num * 1024) : Math.round(num);
      setLimitKbs(kbs);
    } else {
      setLimitKbs(0);
    }
  };

  const handleUnitToggle = (newUnit: "KB/s" | "MB/s") => {
    if (newUnit === unit) return;
    setUnit(newUnit);
    const num = parseFloat(customValue);
    if (!isNaN(num) && num > 0) {
      if (newUnit === "MB/s") {
        const mb = Math.round((num / 1024) * 10) / 10;
        setCustomValue(mb.toString());
        setLimitKbs(Math.round(mb * 1024));
      } else {
        const kb = Math.round(num * 1024);
        setCustomValue(kb.toString());
        setLimitKbs(kb);
      }
    }
  };

  const handleSave = async () => {
    const finalKbs = limitKbs > 0 ? limitKbs : null;
    await setSpeedLimit(download.id, finalKbs);
    toast({
      title: finalKbs
        ? `Speed limit set to ${limitKbs >= 1024 ? `${(limitKbs / 1024).toFixed(1)} MB/s` : `${limitKbs} KB/s`}`
        : "Speed limit removed (Unlimited)",
      description: download.filename,
      variant: "success",
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gauge className="h-5 w-5 text-accent" />
            Download Speed Limit
          </DialogTitle>
          <p className="text-xs text-muted-foreground truncate">
            {download.filename}
          </p>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Quick Presets */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-2 block">
              Quick Presets
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((preset) => {
                const isSelected = limitKbs === preset.kbs;
                return (
                  <Button
                    key={preset.label}
                    type="button"
                    variant={isSelected ? "default" : "outline"}
                    size="sm"
                    className="text-xs justify-between"
                    onClick={() => handlePreset(preset.kbs)}
                  >
                    <span>{preset.label}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 ml-1" />}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Custom value input */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground block">
              Custom Limit
            </label>
            <div className="flex gap-2">
              <Input
                type="number"
                min="1"
                step="any"
                placeholder="Unlimited (0)"
                value={customValue}
                onChange={(e) => handleCustomChange(e.target.value)}
                className="flex-1 font-mono"
              />
              <div className="flex border border-border rounded-md overflow-hidden bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  className={`px-2.5 py-1 rounded transition-colors ${
                    unit === "KB/s"
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => handleUnitToggle("KB/s")}
                >
                  KB/s
                </button>
                <button
                  type="button"
                  className={`px-2.5 py-1 rounded transition-colors ${
                    unit === "MB/s"
                      ? "bg-accent text-accent-foreground font-medium"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  onClick={() => handleUnitToggle("MB/s")}
                >
                  MB/s
                </button>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {limitKbs > 0
                ? `Capped at approximately ${limitKbs >= 1024 ? `${(limitKbs / 1024).toFixed(1)} MB/s` : `${limitKbs} KB/s`}`
                : "No speed restriction applied to this download."}
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={handleSave}>
            Apply Limit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
