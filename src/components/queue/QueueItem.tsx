import { ChevronDown, ChevronUp, GripVertical, Trash2 } from "lucide-react";
import { DownloadStatusBadge } from "@/components/downloads/DownloadStatusBadge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { formatBytes } from "@/utils/formatBytes";
import type { QueueEntry } from "@/services/queueService";
import type { QueuePriority } from "@/types/queue";
import { cn } from "@/lib/utils";

const PRIORITY_LABEL: Record<QueuePriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
};

export function QueueItem({
  entry,
  dragging,
  dropTarget,
  canMoveUp,
  canMoveDown,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onMoveUp,
  onMoveDown,
  onPriority,
  onRemove,
}: {
  entry: QueueEntry;
  dragging: boolean;
  dropTarget: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDrop: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onPriority: (p: QueuePriority) => void;
  onRemove: () => void;
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOver();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={cn(
        "card card-hover flex items-center gap-3 p-3 transition-colors",
        dragging && "opacity-50",
        dropTarget && "border-primary bg-primary/5"
      )}
    >
      <span className="cursor-grab text-muted-foreground/50 hover:text-foreground">
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </span>
      <span
        className="w-8 shrink-0 text-xs tabular-nums text-muted-foreground"
        aria-label={`Position ${entry.position + 1}`}
      >
        #{entry.position + 1}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{entry.filename}</p>
        <p className="text-xs text-muted-foreground">
          {entry.totalBytes ? formatBytes(entry.totalBytes) : "Size unknown"}
        </p>
      </div>
      <DownloadStatusBadge status={entry.status} />
      <Select
        className="h-7 w-24 text-xs"
        value={entry.priority}
        aria-label={`Priority for ${entry.filename}`}
        onChange={(e) => onPriority(e.target.value as QueuePriority)}
      >
        {(["high", "normal", "low"] as QueuePriority[]).map((p) => (
          <option key={p} value={p}>
            {PRIORITY_LABEL[p]}
          </option>
        ))}
      </Select>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onMoveUp}
          disabled={!canMoveUp}
          aria-label={`Move ${entry.filename} up`}
          title="Move up"
        >
          <ChevronUp className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onMoveDown}
          disabled={!canMoveDown}
          aria-label={`Move ${entry.filename} down`}
          title="Move down"
        >
          <ChevronDown className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onRemove}
          aria-label={`Remove ${entry.filename} from queue`}
          title="Remove"
          className="text-muted-foreground hover:text-danger"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
