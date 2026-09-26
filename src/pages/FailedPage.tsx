import { useNavigate } from "react-router-dom";
import { CheckCircle2, RefreshCw, X } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadStatusBadge } from "@/components/downloads/DownloadStatusBadge";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { Button } from "@/components/ui/button";
import { useDownloads } from "@/hooks/useDownloads";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { friendlyError } from "@/types/common";

export default function FailedPage() {
  const { failed } = useDownloads();
  const retry = useDownloadStore((s) => s.retry);
  const remove = useDownloadStore((s) => s.remove);
  const navigate = useNavigate();

  return (
    <PageContainer>
      <PageHeader title="Failed Downloads" description="Downloads that need attention." />

      {failed.length > 0 ? (
        <div className="space-y-3">
          {failed.map((d) => (
            <div key={d.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <CategoryIcon categoryId={d.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <button
                      className="block truncate text-left text-sm font-medium underline-offset-2 hover:text-accent hover:underline"
                      onClick={() => navigate(`/download/${d.id}`)}
                    >
                      {d.filename}
                    </button>
                    <p className="mt-1 text-sm">
                      <span className="text-muted-foreground">Reason: </span>
                      {friendlyError(d.errorCode)}
                    </p>
                    {d.errorMessage && <p className="mt-0.5 text-xs text-muted-foreground">{d.errorMessage}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <DownloadStatusBadge status={d.status} />
                  <Button
                    size="sm"
                    onClick={() => {
                      retry(d.id);
                      toast({ title: "Retrying download", description: d.filename });
                    }}
                  >
                    <RefreshCw className="h-4 w-4" /> Retry
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/download/${d.id}`)}>
                    Details
                  </Button>
                  <Button
                    variant="ghost"
                    size="iconSm"
                    aria-label={`Remove ${d.filename}`}
                    title="Remove"
                    onClick={() => {
                      remove(d.id);
                      toast({ title: "Removed", description: d.filename });
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={CheckCircle2} title="No failed downloads" description="Everything is on track." />
      )}
    </PageContainer>
  );
}
