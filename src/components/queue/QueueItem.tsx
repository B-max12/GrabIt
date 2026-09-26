import { ChevronDown, ChevronUp, GripVertical, Trash2 } from "lucide-react";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { Select } from "@/components/ui/select";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/utils/formatBytes";
import { QUEUE_PRIORITIES, type QueuePriority } from "@/types/queue";
import type { Download } from "@/types/download";

const PRIORITY_VARIANT: Record<QueuePriority, BadgeVariant> = {
  low: "secondary",
  normal: "accent",
  high: "warning",
};

export function QueueItem({
  download,
  position,
  priority,
  onPriority,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  download: Download;
  position: number;
  priority: QueuePriority;
  onPriority: (p: QueuePriority) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="card card-hover flex items-center gap-3 p-3">
      <span
        title="Drag reordering arrives with the queue engine (Phase 6)"
        className="cursor-grab text-muted-foreground/50"
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="w-8 shrink-0 text-xs tabular-nums text-muted-foreground" aria-label={`Position ${position}`}>
        #{position}
      </span>
      <CategoryIcon categoryId={download.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{download.filename}</p>
        <p className="text-xs text-muted-foreground">Estimated {formatBytes(download.totalBytes)}</p>
      </div>
      <Select
        className="h-7 w-24 text-xs"
        value={priority}
        aria-label={`Priority for ${download.filename}`}
        onChange={(e) => onPriority(e.target.value as QueuePriority)}
      >
        {QUEUE_PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {p[0].toUpperCase() + p.slice(1)}
          </option>
        ))}
      </Select>
      <Badge variant={PRIORITY_VARIANT[priority]} className="hidden sm:inline-flex">
        {priority}
      </Badge>
      <div className="flex items-center gap-0.5">
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onMoveUp}
          disabled={position === 1}
          aria-label={`Move ${download.filename} up`}
          title="Move up"
        >
          <ChevronUp className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onMoveDown}
          aria-label={`Move ${download.filename} down`}
          title="Move down"
        >
          <ChevronDown className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="iconSm"
          onClick={onRemove}
          aria-label={`Remove ${download.filename} from queue`}
          title="Remove"
          className="text-muted-foreground hover:text-danger"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
