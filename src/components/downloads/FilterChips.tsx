import React from "react";
import { X, Filter } from "lucide-react";
import { CATEGORIES } from "@/types/download";

export interface ActiveFilters {
  query?: string;
  status?: string;
  category?: string;
  dateRange?: string;
}

interface FilterChipsProps {
  filters: ActiveFilters;
  onRemoveQuery?: () => void;
  onRemoveStatus?: () => void;
  onRemoveCategory?: () => void;
  onRemoveDateRange?: () => void;
  onClearAll?: () => void;
}

export const FilterChips: React.FC<FilterChipsProps> = ({
  filters,
  onRemoveQuery,
  onRemoveStatus,
  onRemoveCategory,
  onRemoveDateRange,
  onClearAll,
}) => {
  const activeCount = [
    Boolean(filters.query?.trim()),
    Boolean(filters.status && filters.status !== "all"),
    Boolean(filters.category && filters.category !== "all"),
    Boolean(filters.dateRange && filters.dateRange !== "all"),
  ].filter(Boolean).length;

  if (activeCount === 0) return null;

  const categoryName =
    CATEGORIES.find((c) => c.id === filters.category)?.name ?? filters.category;

  return (
    <div className="flex flex-wrap items-center gap-2 py-1.5 animate-fade-in text-xs">
      <span className="flex items-center gap-1 text-muted-foreground mr-1 text-[11px] font-medium uppercase tracking-wider">
        <Filter className="w-3 h-3 text-accent" /> Active filters:
      </span>

      {filters.query && filters.query.trim().length > 0 && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/15 text-accent border border-accent/30 font-medium">
          Query: &ldquo;{filters.query}&rdquo;
          {onRemoveQuery && (
            <button
              onClick={onRemoveQuery}
              className="hover:text-text-primary p-0.5 rounded-full transition-colors"
              aria-label="Remove query filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      )}

      {filters.status && filters.status !== "all" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-text-secondary border border-border font-medium capitalize">
          Status: {filters.status}
          {onRemoveStatus && (
            <button
              onClick={onRemoveStatus}
              className="hover:text-text-primary p-0.5 rounded-full transition-colors"
              aria-label="Remove status filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      )}

      {filters.category && filters.category !== "all" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-text-secondary border border-border font-medium">
          Category: {categoryName}
          {onRemoveCategory && (
            <button
              onClick={onRemoveCategory}
              className="hover:text-text-primary p-0.5 rounded-full transition-colors"
              aria-label="Remove category filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      )}

      {filters.dateRange && filters.dateRange !== "all" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-text-secondary border border-border font-medium">
          Date: {filters.dateRange}
          {onRemoveDateRange && (
            <button
              onClick={onRemoveDateRange}
              className="hover:text-text-primary p-0.5 rounded-full transition-colors"
              aria-label="Remove date filter"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      )}

      {activeCount > 1 && onClearAll && (
        <button
          onClick={onClearAll}
          className="text-[11px] text-muted-foreground hover:text-text-primary underline transition-colors ml-1"
        >
          Clear all
        </button>
      )}
    </div>
  );
};
