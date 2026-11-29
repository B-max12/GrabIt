import React from "react";
import { Calendar, HardDrive, Globe, Tag, CheckCircle2 } from "lucide-react";
import { CATEGORIES } from "@/types/download";

export interface HistoryFilterState {
  status: string;
  category: string;
  dateRange: "all" | "today" | "7d" | "30d";
  sizeRange: "all" | "small" | "medium" | "large" | "huge";
  domain: string;
}

interface HistoryFiltersProps {
  filters: HistoryFilterState;
  onChange: (filters: HistoryFilterState) => void;
  availableDomains: string[];
}

export const HistoryFilters: React.FC<HistoryFiltersProps> = ({
  filters,
  onChange,
  availableDomains,
}) => {
  const update = (partial: Partial<HistoryFilterState>) => {
    onChange({ ...filters, ...partial });
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 p-3.5 rounded-xl border border-border bg-surface/70 backdrop-blur-md text-xs">
      {/* Status */}
      <div className="space-y-1">
        <label className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
          <CheckCircle2 className="w-3 h-3 text-accent" /> Status
        </label>
        <select
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="all">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Category */}
      <div className="space-y-1">
        <label className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
          <Tag className="w-3 h-3 text-accent" /> Category
        </label>
        <select
          value={filters.category}
          onChange={(e) => update({ category: e.target.value })}
          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="all">All Categories</option>
          {CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      {/* Date Range */}
      <div className="space-y-1">
        <label className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
          <Calendar className="w-3 h-3 text-accent" /> Date Range
        </label>
        <select
          value={filters.dateRange}
          onChange={(e) => update({ dateRange: e.target.value as HistoryFilterState["dateRange"] })}
          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
      </div>

      {/* Size Range */}
      <div className="space-y-1">
        <label className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
          <HardDrive className="w-3 h-3 text-accent" /> File Size
        </label>
        <select
          value={filters.sizeRange}
          onChange={(e) => update({ sizeRange: e.target.value as HistoryFilterState["sizeRange"] })}
          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="all">Any Size</option>
          <option value="small">&lt; 10 MB</option>
          <option value="medium">10 MB – 100 MB</option>
          <option value="large">100 MB – 1 GB</option>
          <option value="huge">&gt; 1 GB</option>
        </select>
      </div>

      {/* Domain */}
      <div className="space-y-1 col-span-2 sm:col-span-1">
        <label className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
          <Globe className="w-3 h-3 text-accent" /> Source Domain
        </label>
        <select
          value={filters.domain}
          onChange={(e) => update({ domain: e.target.value })}
          className="w-full h-8 px-2 rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent truncate"
        >
          <option value="all">All Domains</option>
          {availableDomains.map((dom) => (
            <option key={dom} value={dom}>
              {dom}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
