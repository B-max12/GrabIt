import { useMemo, useState } from "react";
import { Download as DownloadIcon, Pause, Play, Plus, Search } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadRow, DOWNLOAD_ROW_COLS } from "@/components/downloads/DownloadRow";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useDownloadStore } from "@/stores/downloadStore";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";

type FilterStatus = "all" | "active" | "completed" | "paused" | "failed";

export default function DownloadsPage() {
  const downloads = useDownloadStore((s) => s.downloads);
  const pauseAll = useDownloadStore((s) => s.pauseAll);
  const resumeAll = useDownloadStore((s) => s.resumeAll);
  const setAddOpen = useUiStore((s) => s.setAddDialogOpen);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [sort, setSort] = useState("recent");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = downloads.filter((d) => {
      if (q && !d.filename.toLowerCase().includes(q) && !d.url.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === "active") {
        return ["downloading", "retrying", "verifying", "merging"].includes(d.status);
      }
      if (filter === "completed") return d.status === "completed";
      if (filter === "paused") return d.status === "paused";
      if (filter === "failed") return d.status === "failed";
      return true;
    });

    const by: Record<string, (a: typeof list[0], b: typeof list[0]) => number> = {
      recent: (a, b) => b.createdAt.localeCompare(a.createdAt),
      name: (a, b) => a.filename.localeCompare(b.filename),
      size: (a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0),
      speed: (a, b) => b.speedBps - a.speedBps,
    };
    return [...list].sort(by[sort] ?? by.recent);
  }, [downloads, query, filter, sort]);

  const filterTabs: { id: FilterStatus; label: string }[] = [
    { id: "all", label: "All" },
    { id: "active", label: "Active" },
    { id: "completed", label: "Completed" },
    { id: "paused", label: "Paused" },
    { id: "failed", label: "Failed" },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Downloads"
        description="All downloads in your local history."
        actions={
          <Button onClick={() => setAddOpen(true)} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add Download
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search downloads…"
            className="pl-9"
            aria-label="Search downloads"
          />
        </div>

        <div className="flex items-center rounded-lg border border-border bg-surface p-1">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                filter === tab.id
                  ? "bg-accent text-accent-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-36" aria-label="Sort downloads">
          <option value="recent">Most recent</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
          <option value="speed">Speed</option>
        </Select>

        <div className="ml-auto flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              pauseAll();
              toast({ title: "All downloads paused" });
            }}
          >
            <Pause className="h-4 w-4" /> Pause All
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              resumeAll();
              toast({ title: "All downloads resumed" });
            }}
          >
            <Play className="h-4 w-4" /> Resume All
          </Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className={cn(DOWNLOAD_ROW_COLS, "border-b border-border bg-muted/30 text-xs uppercase tracking-wide text-muted-foreground")}>
          <span className="px-3 py-2.5 font-medium">File</span>
          <span className="hidden px-3 py-2.5 font-medium md:block">Progress</span>
          <span className="hidden px-3 py-2.5 text-right font-medium md:block">Speed</span>
          <span className="hidden px-3 py-2.5 text-right font-medium md:block">ETA</span>
          <span />
        </div>
        {filtered.length > 0 ? (
          <div className="divide-y divide-border">
            {filtered.map((d) => (
              <DownloadRow key={d.id} download={d} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={DownloadIcon}
            title="No downloads match"
            description="Try a different search or filter."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}
      </div>
    </PageContainer>
  );
}
