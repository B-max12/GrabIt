import { useMemo, useRef, useState } from "react";
import { Download as DownloadIcon, Pause, Play, Plus, Upload } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { DownloadRow, DOWNLOAD_ROW_COLS } from "@/components/downloads/DownloadRow";
import { SearchBar } from "@/components/downloads/SearchBar";
import { FilterChips } from "@/components/downloads/FilterChips";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useDownloadStore } from "@/stores/downloadStore";
import { useUiStore } from "@/stores/uiStore";
import { useKeyboard } from "@/hooks/useKeyboard";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nContext";
import { ImportDownloadsDialog } from "@/components/dialogs/ImportDownloadsDialog";
import { ExportDownloadsDialog } from "@/components/dialogs/ExportDownloadsDialog";

type FilterStatus = "all" | "active" | "completed" | "paused" | "failed";

export default function DownloadsPage() {
  const { t } = useI18n();
  const downloads = useDownloadStore((s) => s.downloads);
  const pauseAll = useDownloadStore((s) => s.pauseAll);
  const resumeAll = useDownloadStore((s) => s.resumeAll);
  const setAddOpen = useUiStore((s) => s.setAddDialogOpen);

  const searchRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = downloads.filter((d) => {
      if (q && !d.filename.toLowerCase().includes(q) && !d.url.toLowerCase().includes(q)) {
        return false;
      }
      if (categoryFilter !== "all" && d.categoryId !== categoryFilter) {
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
  }, [downloads, query, filter, categoryFilter, sort]);

  const downloadIds = useMemo(() => filtered.map((d) => d.id), [filtered]);

  // Global keyboard shortcuts (Ctrl+K, j/k, Space, Delete, etc.)
  useKeyboard({ downloadIds, searchRef });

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
        title={t("downloads.title")}
        description={t("downloads.description")}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setImportOpen(true)}
              className="gap-1.5"
            >
              <Upload className="h-4 w-4" /> {t("action.import")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExportOpen(true)}
              className="gap-1.5"
            >
              <DownloadIcon className="h-4 w-4" /> {t("action.export")}
            </Button>
            <Button onClick={() => setAddOpen(true)} size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" /> {t("nav.newDownload")}
            </Button>
          </div>
        }
      />

      <div className="space-y-3">
        <SearchBar
          ref={searchRef}
          value={query}
          onChange={setQuery}
          categoryFilter={categoryFilter}
          onCategoryFilterChange={setCategoryFilter}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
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

          <div className="flex items-center gap-2">
            <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-36" aria-label="Sort downloads">
              <option value="recent">Most recent</option>
              <option value="name">Name</option>
              <option value="size">Size</option>
              <option value="speed">Speed</option>
            </Select>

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

        <FilterChips
          filters={{
            query,
            status: filter === "all" ? undefined : filter,
            category: categoryFilter === "all" ? undefined : categoryFilter,
          }}
          onRemoveQuery={() => setQuery("")}
          onRemoveStatus={() => setFilter("all")}
          onRemoveCategory={() => setCategoryFilter("all")}
          onClearAll={() => {
            setQuery("");
            setFilter("all");
            setCategoryFilter("all");
          }}
        />
      </div>

      <div className="card overflow-hidden mt-2">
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
                  setCategoryFilter("all");
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}
      </div>

      <ImportDownloadsDialog
        open={importOpen}
        onOpenChange={setImportOpen}
      />

      <ExportDownloadsDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        downloads={downloads}
      />
    </PageContainer>
  );
}
