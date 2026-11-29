import { useState } from "react";
import { ListOrdered, Pause, Play } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { QueueItem } from "@/components/queue/QueueItem";
import { ScheduleGrid } from "@/components/queue/ScheduleGrid";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQueueStore } from "@/stores/queueStore";
import { useDownloads } from "@/hooks/useDownloads";
import { toast } from "@/stores/notificationStore";
import type { QueuePriority } from "@/types/queue";

const PRIORITY_LABEL: Record<QueuePriority, string> = {
  high: "High",
  normal: "Normal",
  low: "Low",
};

export default function QueuePage() {
  const items = useQueueStore((s) => s.items);
  const status = useQueueStore((s) => s.status);
  const maxConcurrent = useQueueStore((s) => s.maxConcurrent);
  const pauseQueue = useQueueStore((s) => s.pauseQueue);
  const startQueue = useQueueStore((s) => s.startQueue);
  const reorder = useQueueStore((s) => s.reorder);
  const setPriority = useQueueStore((s) => s.setPriority);
  const remove = useQueueStore((s) => s.remove);

  const { active } = useDownloads();

  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const running = status !== "paused";

  const move = (downloadId: string, delta: number) => {
    const idx = items.findIndex((i) => i.downloadId === downloadId);
    if (idx < 0) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    if (items[targetIdx].priority !== items[idx].priority) return; // stay within group

    const next = [...items];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    void reorder(next.map((i) => i.downloadId));
  };

  const handleDrop = (targetDownloadId: string) => {
    if (!dragId || dragId === targetDownloadId) {
      setDragId(null);
      setOverId(null);
      return;
    }
    const fromIdx = items.findIndex((i) => i.downloadId === dragId);
    const toIdx = items.findIndex((i) => i.downloadId === targetDownloadId);
    if (fromIdx < 0 || toIdx < 0) return;

    if (items[fromIdx].priority !== items[toIdx].priority) {
      toast({
        title: "Cannot drag between priorities",
        description: "Change the priority dropdown to move items between groups.",
        variant: "error",
      });
      setDragId(null);
      setOverId(null);
      return;
    }

    const next = [...items];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setDragId(null);
    setOverId(null);
    void reorder(next.map((i) => i.downloadId));
  };

  return (
    <PageContainer>
      <PageHeader
        title="Download Queue"
        description="Priority-ordered capacity dispatcher. Queued items launch automatically as slots free."
        actions={
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              Slots: {active.length}/{maxConcurrent}
            </span>
            <Badge variant={running ? "success" : "secondary"}>
              {running ? "Running" : "Paused"}
            </Badge>
            {running ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void pauseQueue()}
              >
                <Pause className="h-4 w-4" /> Pause Queue
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => void startQueue()}
              >
                <Play className="h-4 w-4" /> Start Queue
              </Button>
            )}
          </div>
        }
      />

      <ScheduleGrid />

      {items.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title="The queue is empty"
          description="Add a download and choose “Add to Queue” to schedule it here."
        />
      ) : (
        <div className="space-y-2" role="list">
          {items.map((entry, index) => {
            const showGroup =
              index === 0 || items[index - 1].priority !== entry.priority;
            const prevSameGroup =
              index > 0 && items[index - 1].priority === entry.priority;
            const nextSameGroup =
              index < items.length - 1 && items[index + 1].priority === entry.priority;
            return (
              <div key={entry.downloadId} role="listitem">
                {showGroup && (
                  <p className="px-1 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                    {PRIORITY_LABEL[entry.priority]} priority
                  </p>
                )}
                <QueueItem
                  entry={entry}
                  dragging={dragId === entry.downloadId}
                  dropTarget={overId === entry.downloadId}
                  canMoveUp={prevSameGroup}
                  canMoveDown={nextSameGroup}
                  onDragStart={() => setDragId(entry.downloadId)}
                  onDragEnd={() => {
                    setDragId(null);
                    setOverId(null);
                  }}
                  onDragOver={() => setOverId(entry.downloadId)}
                  onDrop={() => handleDrop(entry.downloadId)}
                  onMoveUp={() => move(entry.downloadId, -1)}
                  onMoveDown={() => move(entry.downloadId, 1)}
                  onPriority={(p) => void setPriority(entry.downloadId, p)}
                  onRemove={() => void remove(entry.downloadId)}
                />
              </div>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
}
