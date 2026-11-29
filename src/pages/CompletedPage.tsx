import { useMemo, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { HistoryRow } from "@/components/history/HistoryRow";
import { HistoryFilters, HistoryFilterState } from "@/components/history/HistoryFilters";
import { SearchBar } from "@/components/downloads/SearchBar";
import { FilterChips } from "@/components/downloads/FilterChips";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useDownloads } from "@/hooks/useDownloads";
import { useKeyboard } from "@/hooks/useKeyboard";
import { hostOf } from "@/types/common";

export default function CompletedPage() {
  const { completed } = useDownloads();
  const searchRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [filters, setFilters] = useState<HistoryFilterState>({
    status: "all",
    category: "all",
    dateRange: "all",
    sizeRange: "all",
    domain: "all",
  });

  const availableDomains = useMemo(() => {
    const set = new Set<string>();
    for (const d of completed) {
      const h = hostOf(d.url);
      if (h) set.add(h);
    }
    return Array.from(set).sort();
  }, [completed]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();

    const list = completed.filter((d) => {
      // Query filter
      if (q && !d.filename.toLowerCase().includes(q) && !d.url.toLowerCase().includes(q)) {
        return false;
      }

      // Status filter
      if (filters.status !== "all" && d.status !== filters.status) {
        return false;
      }

      // Category filter
      if (filters.category !== "all" && d.categoryId !== filters.category) {
        return false;
      }

      // Domain filter
      if (filters.domain !== "all") {
        const h = hostOf(d.url);
        if (h !== filters.domain) return false;
      }

      // Date range filter
      if (filters.dateRange !== "all") {
        const itemTime = d.completedAt ? new Date(d.completedAt).getTime() : new Date(d.createdAt).getTime();
        const diffMs = now - itemTime;
        if (filters.dateRange === "today" && diffMs > 24 * 60 * 60 * 1000) {
          return false;
        }
        if (filters.dateRange === "7d" && diffMs > 7 * 24 * 60 * 60 * 1000) {
          return false;
        }
        if (filters.dateRange === "30d" && diffMs > 30 * 24 * 60 * 60 * 1000) {
          return false;
        }
      }

      // Size range filter
      if (filters.sizeRange !== "all") {
        const size = d.totalBytes ?? d.downloadedBytes;
        if (filters.sizeRange === "small" && size >= 10 * 1024 * 1024) return false;
        if (filters.sizeRange === "medium" && (size < 10 * 1024 * 1024 || size >= 100 * 1024 * 1024)) return false;
        if (filters.sizeRange === "large" && (size < 100 * 1024 * 1024 || size >= 1024 * 1024 * 1024)) return false;
        if (filters.sizeRange === "huge" && size < 1024 * 1024 * 1024) return false;
      }

      return true;
    });

    const by: Record<string, (a: typeof list[0], b: typeof list[0]) => number> = {
      newest: (a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
      oldest: (a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? ""),
      largest: (a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0),
      smallest: (a, b) => (a.totalBytes ?? 0) - (b.totalBytes ?? 0),
    };
    return [...list].sort(by[sort] ?? by.newest);
  }, [completed, query, filters, sort]);

  const downloadIds = useMemo(() => filtered.map((d) => d.id), [filtered]);
  useKeyboard({ downloadIds, searchRef });

  return (
    <PageContainer>
      <PageHeader
        title="Completed"
        description={`${completed.length} finished downloads in your local history.`}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            className="text-xs"
          >
            {showAdvancedFilters ? "Hide Filters" : "Advanced Filters"}
          </Button>
        }
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px]">
            <SearchBar
              ref={searchRef}
              value={query}
              onChange={setQuery}
              categoryFilter={filters.category}
              onCategoryFilterChange={(cat) => setFilters((f) => ({ ...f, category: cat }))}
              placeholder="Search history by name or URL… (Ctrl+K)"
            />
          </div>

          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="w-40"
            aria-label="Sort completed downloads"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="largest">Largest first</option>
            <option value="smallest">Smallest first</option>
          </Select>
        </div>

        {showAdvancedFilters && (
          <HistoryFilters
            filters={filters}
            onChange={setFilters}
            availableDomains={availableDomains}
          />
        )}

        <FilterChips
          filters={{
            query,
            status: filters.status,
            category: filters.category,
            dateRange: filters.dateRange !== "all" ? filters.dateRange : undefined,
          }}
          onRemoveQuery={() => setQuery("")}
          onRemoveStatus={() => setFilters((f) => ({ ...f, status: "all" }))}
          onRemoveCategory={() => setFilters((f) => ({ ...f, category: "all" }))}
          onRemoveDateRange={() => setFilters((f) => ({ ...f, dateRange: "all" }))}
          onClearAll={() => {
            setQuery("");
            setFilters({
              status: "all",
              category: "all",
              dateRange: "all",
              sizeRange: "all",
              domain: "all",
            });
          }}
        />
      </div>

      {filtered.length > 0 ? (
        <div className="card divide-y divide-border overflow-hidden mt-3">
          {filtered.map((d) => (
            <HistoryRow key={d.id} download={d} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={CheckCircle2}
          title="No completed downloads match"
          description="Adjust your search query or filters to find completed downloads."
        />
      )}
    </PageContainer>
  );
}
