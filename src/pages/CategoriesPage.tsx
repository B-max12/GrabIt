import { useParams } from "react-router-dom";
import { AlertCircle as AlertIcon, CheckCircle2 as CheckIcon, Download as DownloadIcon, Folder } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { MetricCard } from "@/components/common/MetricCard";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadRow, DOWNLOAD_ROW_COLS } from "@/components/downloads/DownloadRow";
import { useDownloads } from "@/hooks/useDownloads";
import { useKeyboard } from "@/hooks/useKeyboard";
import { categoryById } from "@/types/download";
import { formatBytes } from "@/utils/formatBytes";
import { cn } from "@/lib/utils";

export default function CategoriesPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const { downloads } = useDownloads();

  const category = categoryId ? categoryById(categoryId) : undefined;
  const items = downloads.filter((d) => d.categoryId === category?.id);
  const downloadIds = items.map((d) => d.id);
  useKeyboard({ downloadIds });

  if (!category) {
    return (
      <PageContainer>
        <EmptyState icon={Folder} title="Unknown category" description="This category does not exist." variant="danger" />
      </PageContainer>
    );
  }
  const completed = items.filter((d) => d.status === "completed").length;
  const active = items.filter((d) => ["downloading", "retrying", "verifying", "merging"].includes(d.status)).length;
  const failed = items.filter((d) => d.status === "failed").length;
  const totalSize = items.reduce((sum, d) => sum + (d.totalBytes ?? 0), 0);

  return (
    <PageContainer>
      <PageHeader title={category.name} description={`${items.length} downloads`} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <MetricCard label="Total Size" value={formatBytes(totalSize)} icon={Folder} />
        <MetricCard label="Completed" value={String(completed)} icon={CheckIcon} />
        <MetricCard label="Active" value={String(active)} icon={DownloadIcon} />
        <MetricCard label="Failed" value={String(failed)} icon={AlertIcon} />
      </div>

      {items.length > 0 ? (
        <div className="card overflow-hidden">
          <div className={cn(DOWNLOAD_ROW_COLS, "border-b border-border bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground")}>
            <span className="px-3 py-2.5 font-medium">File</span>
            <span className="hidden px-3 py-2.5 font-medium md:block">Progress</span>
            <span className="hidden px-3 py-2.5 text-right font-medium md:block">Speed</span>
            <span className="hidden px-3 py-2.5 text-right font-medium md:block">ETA</span>
            <span />
          </div>
          <div className="divide-y divide-border">
            {items.map((d) => (
              <DownloadRow key={d.id} download={d} />
            ))}
          </div>
        </div>
      ) : (
        <EmptyState icon={Folder} title={`No ${category.name.toLowerCase()} yet`} description="Files in this category will appear here." />
      )}
    </PageContainer>
  );
}
