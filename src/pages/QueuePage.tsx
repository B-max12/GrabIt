import { useState } from "react";
import { ListOrdered, Pause, Play } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { QueueItem } from "@/components/queue/QueueItem";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useQueue } from "@/hooks/useQueue";
import { toast } from "@/stores/notificationStore";
import type { QueuePriority } from "@/types/queue";

export default function QueuePage() {
  const { queueItems, moveQueueItem, remove, resumeAll, pauseAll } = useQueue();
  const [running, setRunning] = useState(true);
  const [priorities, setPriorities] = useState<Record<string, QueuePriority>>({});

  return (
    <PageContainer>
      <PageHeader
        title="Download Queue"
        description="Control what downloads next."
        actions={
          <>
            <Badge variant={running ? "success" : "secondary"}>{running ? "Running" : "Paused"}</Badge>
            {running ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRunning(false);
                  pauseAll();
                  toast({ title: "Queue paused" });
                }}
              >
                <Pause className="h-4 w-4" /> Pause Queue
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setRunning(true);
                  resumeAll();
                  toast({ title: "Queue started" });
                }}
              >
                <Play className="h-4 w-4" /> Start Queue
              </Button>
            )}
          </>
        }
      />

      {queueItems.length > 0 ? (
        <div className="space-y-2">
          {queueItems.map((d, i) => (
            <QueueItem
              key={d.id}
              download={d}
              position={i + 1}
              priority={priorities[d.id] ?? "normal"}
              onPriority={(p) => setPriorities((prev) => ({ ...prev, [d.id]: p }))}
              onMoveUp={() => moveQueueItem(d.id, -1)}
              onMoveDown={() => moveQueueItem(d.id, 1)}
              onRemove={() => {
                remove(d.id);
                toast({ title: "Removed from queue", description: d.filename });
              }}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={ListOrdered}
          title="The queue is empty"
          description="Add a download and choose “Add to Queue” to schedule it here."
        />
      )}
    </PageContainer>
  );
}
