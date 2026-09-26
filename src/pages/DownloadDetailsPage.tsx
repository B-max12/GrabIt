import { useState } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Copy,
  FolderOpen,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { CategoryIcon } from "@/components/common/CategoryIcon";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadProgress } from "@/components/downloads/DownloadProgress";
import { DownloadStatusBadge } from "@/components/downloads/DownloadStatusBadge";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { etaOf, percentOf } from "@/hooks/useDownloads";
import { formatBytes } from "@/utils/formatBytes";
import { formatDuration } from "@/utils/formatDuration";
import { formatSpeed } from "@/utils/formatSpeed";
import { hostOf } from "@/types/common";

const MOCK_SEGMENTS = [100, 100, 85, 72, 60, 45, 30, 15];

function InfoRow({
  label,
  value,
  mono,
  copyValue,
}: {
  label: string;
  value: string;
  mono?: boolean;
  copyValue?: string;
}) {
  const copy = async () => {
    if (!copyValue) return;
    try {
      await navigator.clipboard.writeText(copyValue);
      toast({ title: `${label} copied` });
    } catch {
      toast({ title: `Could not copy ${label}`, variant: "error" });
    }
  };

  return (
    <div className="flex items-center justify-between py-2 text-xs border-b border-border/50 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2 max-w-[65%]">
        <span className={`truncate text-right ${mono ? "font-mono" : ""}`} title={value}>
          {value}
        </span>
        {copyValue && (
          <button
            onClick={copy}
            className="text-muted-foreground hover:text-foreground p-0.5 rounded transition-colors"
            title={`Copy ${label}`}
          >
            <Copy className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

export default function DownloadDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const downloads = useDownloadStore((s) => s.downloads);
  const pause = useDownloadStore((s) => s.pause);
  const resume = useDownloadStore((s) => s.resume);
  const retry = useDownloadStore((s) => s.retry);
  const remove = useDownloadStore((s) => s.remove);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const download = downloads.find((d) => d.id === id);

  if (!download) {
    return (
      <PageContainer>
        <EmptyState
          icon={FolderOpen}
          title="Download not found"
          description="The requested download item could not be found."
          action={
            <Button variant="secondary" onClick={() => navigate("/downloads")}>
              Go to Downloads
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const pct = percentOf(download);
  const fmtDate = (d?: string) => (d ? new Date(d).toLocaleString() : "—");

  return (
    <PageContainer>
      <div className="flex items-center gap-2">
        <Link
          to="/downloads"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Downloads
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
            <CategoryIcon categoryId={download.categoryId} className="h-5 w-5 text-muted-foreground" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight truncate">{download.filename}</h1>
            <p className="text-xs text-muted-foreground truncate">{download.url}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <DownloadStatusBadge status={download.status} />
          {download.status === "downloading" ? (
            <Button size="sm" variant="secondary" onClick={() => pause(download.id)}>
              <Pause className="h-4 w-4" /> Pause
            </Button>
          ) : ["paused", "queued"].includes(download.status) ? (
            <Button size="sm" onClick={() => resume(download.id)}>
              <Play className="h-4 w-4" /> Resume
            </Button>
          ) : download.status === "failed" ? (
            <Button size="sm" onClick={() => retry(download.id)}>
              <RefreshCw className="h-4 w-4" /> Retry
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:text-danger"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="card p-6">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold">Progress</span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {Math.round(pct)}% · {formatBytes(download.downloadedBytes)}
                {download.totalBytes ? ` / ${formatBytes(download.totalBytes)}` : ""}
              </span>
            </div>
            <DownloadProgress
              className="mt-4"
              size="lg"
              value={pct}
              indeterminate={download.status === "retrying" || download.status === "verifying"}
              ariaLabel={`Progress of ${download.filename}`}
            />
            <div className="mt-4 flex gap-8 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Speed</p>
                <p className="mt-0.5 font-medium tabular-nums">{formatSpeed(download.speedBps)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">ETA</p>
                <p className="mt-0.5 font-medium tabular-nums">{formatDuration(etaOf(download))}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Connections</p>
                <p className="mt-0.5 font-medium tabular-nums">{download.connectionCount}</p>
              </div>
            </div>
          </section>

          <section className="card p-6">
            <h2 className="text-sm font-semibold">Segments</h2>
            {/* PHASE 1 MOCK — real segment state arrives with the engine (Phase 5). */}
            <div className="mt-4 flex gap-1.5" aria-label="Segment progress">
              {MOCK_SEGMENTS.map((v, i) => (
                <div key={i} className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-accent/80 transition-all duration-300" style={{ width: `${v}%` }} />
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{MOCK_SEGMENTS.length} segments · 6 active</p>
          </section>

          <section className="card p-6">
            <h2 className="text-sm font-semibold">Advanced</h2>
            <dl className="mt-3">
              <InfoRow label="HTTP response" value="200 OK · Accept-Ranges: bytes" mono />
              <InfoRow label="Resume support" value={download.supportsResume ? "Supported" : "Not supported"} />
              <InfoRow label="ETag" value={download.etag ?? '"3f80f-1a3b4c5d6e7f"'} mono />
              <InfoRow label="Last modified" value={download.lastModified ?? "Tue, 12 Nov 2025 08:24:00 GMT"} mono />
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">Sensitive headers are never displayed by default.</p>
          </section>
        </div>

        <section className="card h-fit p-6">
          <h2 className="text-sm font-semibold">Information</h2>
          <dl className="mt-3">
            <InfoRow label="URL" value={download.url} mono copyValue={download.url} />
            <InfoRow
              label="Destination"
              value={`${download.destinationPath}/${download.filename}`}
              mono
              copyValue={`${download.destinationPath}/${download.filename}`}
            />
            <InfoRow label="File size" value={formatBytes(download.totalBytes)} />
            <InfoRow label="Downloaded" value={formatBytes(download.downloadedBytes)} />
            <InfoRow label="Speed" value={formatSpeed(download.speedBps)} />
            <InfoRow label="ETA" value={formatDuration(etaOf(download))} />
            <InfoRow label="Server" value={hostOf(download.url)} />
            <InfoRow label="Content type" value={download.mimeType ?? "application/octet-stream"} mono />
            <InfoRow label="Created" value={fmtDate(download.createdAt)} />
            <InfoRow label="Started" value={fmtDate(download.startedAt)} />
            <InfoRow label="Completed" value={fmtDate(download.completedAt)} />
          </dl>
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete download?"
        description={`“${download.filename}” will be removed from your downloads.`}
        confirmLabel="Delete"
        onConfirm={() => {
          remove(download.id);
          toast({ title: "Download removed", description: download.filename });
          navigate("/downloads");
        }}
      />
    </PageContainer>
  );
}
