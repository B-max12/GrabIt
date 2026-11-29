import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowDownToLine,
  CheckCircle2,
  FolderOpen,
  HardDrive,
  ListOrdered,
  Play,
  Plus,
} from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { MetricCard } from "@/components/common/MetricCard";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadCard } from "@/components/downloads/DownloadCard";
import { DownloadStatusBadge } from "@/components/downloads/DownloadStatusBadge";
import { StorageIndicator } from "@/components/analytics/StorageIndicator";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { Button } from "@/components/ui/button";
import { useDownloads } from "@/hooks/useDownloads";
import { useQueueStore } from "@/stores/queueStore";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/notificationStore";
import { isTauri } from "@/services/tauri";
import { getStatistics } from "@/services/statisticsService";
import { openDownloadsFolder } from "@/services/systemService";
import { formatBytes } from "@/utils/formatBytes";
import { formatSpeed } from "@/utils/formatSpeed";

export default function OverviewPage() {
  const { active, queued, totalSpeed, completed, downloads } = useDownloads();
  const setAddOpen = useUiStore((s) => s.setAddDialogOpen);
  const startQueue = useQueueStore((s) => s.startQueue);

  const [todayBytes, setTodayBytes] = useState<number | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    getStatistics(1)
      .then((res) => {
        setTodayBytes(res.totalBytes);
      })
      .catch(() => undefined);
  }, [completed.length]);

  const recent = downloads.slice(0, 5);

  return (
    <PageContainer>
      <PageHeader
        title="Overview"
        description="Monitor active downloads and system throughput."
        actions={
          <Button onClick={() => setAddOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add Download
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Download Speed" value={formatSpeed(totalSpeed)} icon={ArrowDownToLine} />
        <MetricCard label="Active Downloads" value={String(active.length)} icon={Activity} />
        <MetricCard
          label="Downloaded Today"
          value={todayBytes == null ? "0 B" : formatBytes(todayBytes)}
          icon={HardDrive}
        />
        <MetricCard label="Queue Size" value={String(queued.length)} icon={ListOrdered} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight">Active Downloads</h2>
              {active.length > 0 && (
                <Link to="/downloads" className="text-xs text-accent hover:underline">
                  View all ({active.length})
                </Link>
              )}
            </div>

            {active.length > 0 ? (
              <div className="space-y-3">
                {active.map((d) => (
                  <DownloadCard key={d.id} download={d} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={CheckCircle2}
                title="No active downloads"
                description="Your download queue is idle. Add a URL to begin downloading."
                action={
                  <Button size="sm" onClick={() => setAddOpen(true)}>
                    <Plus className="h-4 w-4" /> Add Download
                  </Button>
                }
              />
            )}
          </section>

          <section className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border p-4">
              <h2 className="text-sm font-semibold">Recent Downloads</h2>
              <Link to="/downloads" className="text-xs text-accent hover:underline">
                View all
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2.5 font-medium">File</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Size</th>
                    <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recent.map((d) => (
                    <tr key={d.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CategoryIcon categoryId={d.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <Link
                            to={`/download/${d.id}`}
                            className="truncate max-w-[200px] sm:max-w-xs font-medium hover:text-accent hover:underline"
                          >
                            {d.filename}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <DownloadStatusBadge status={d.status} />
                      </td>
                      <td className="hidden px-4 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell">
                        {formatBytes(d.totalBytes ?? d.downloadedBytes)}
                      </td>
                      <td className="hidden px-4 py-2.5 text-right text-xs text-muted-foreground sm:table-cell">
                        {new Date(d.createdAt).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="space-y-6">
          <StorageIndicator />
          <section className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">Quick Actions</h2>
            <div className="space-y-2">
              <Button className="w-full justify-start overflow-hidden" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4 shrink-0" />
                <span className="truncate">Add Download</span>
              </Button>
              <Button
                variant="secondary"
                className="w-full justify-start overflow-hidden"
                onClick={() => {
                  void openDownloadsFolder().catch(() =>
                    toast({ title: "Could not open the folder", variant: "error" })
                  );
                }}
              >
                <FolderOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">Open Downloads Folder</span>
              </Button>
              <Button
                variant="secondary"
                className="w-full justify-start overflow-hidden"
                onClick={() => {
                  void startQueue();
                }}
              >
                <Play className="h-4 w-4 shrink-0" />
                <span className="truncate">Start Queue</span>
              </Button>
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
