import { useMemo, useState } from "react";
import { CheckCircle2, Search } from "lucide-react";
import { PageContainer } from "@/components/common/PageContainer";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { HistoryRow } from "@/components/history/HistoryRow";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useDownloads } from "@/hooks/useDownloads";
import { CATEGORIES } from "@/types/download";

export default function CompletedPage() {
  const { completed } = useDownloads();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("newest");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = completed.filter(
      (d) => (category === "all" || d.categoryId === category) && (!q || d.filename.toLowerCase().includes(q))
    );
    const by: Record<string, (a: typeof list[0], b: typeof list[0]) => number> = {
      newest: (a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""),
      oldest: (a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? ""),
      largest: (a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0),
      smallest: (a, b) => (a.totalBytes ?? 0) - (b.totalBytes ?? 0),
    };
    return [...list].sort(by[sort] ?? by.newest);
  }, [completed, query, category, sort]);

  return (
    <PageContainer>
      <PageHeader title="Completed" description="Your finished downloads." />

      <div className="flex flex-wrap gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search completed…" className="pl-9" aria-label="Search completed downloads" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-40" aria-label="Filter by category">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-40" aria-label="Sort completed downloads">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="largest">Largest first</option>
          <option value="smallest">Smallest first</option>
        </Select>
      </div>

      {filtered.length > 0 ? (
        <div className="card divide-y divide-border overflow-hidden">
          {filtered.map((d) => (
            <HistoryRow key={d.id} download={d} />
          ))}
        </div>
      ) : (
        <EmptyState icon={CheckCircle2} title="No completed downloads" description="Finished downloads will appear here." />
      )}
    </PageContainer>
  );
}
