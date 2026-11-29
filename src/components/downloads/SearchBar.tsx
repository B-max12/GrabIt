import { forwardRef, useState, useEffect } from "react";
import { Search, X, SlidersHorizontal } from "lucide-react";
import { CATEGORIES } from "@/types/download";
import { cn } from "@/lib/utils";

interface SearchBarProps {
  value: string;
  onChange: (query: string) => void;
  statusFilter?: string;
  onStatusFilterChange?: (status: string) => void;
  categoryFilter?: string;
  onCategoryFilterChange?: (category: string) => void;
  placeholder?: string;
  className?: string;
}

const STATUS_OPTIONS = [
  { id: "all", label: "All Status" },
  { id: "downloading", label: "Downloading" },
  { id: "completed", label: "Completed" },
  { id: "paused", label: "Paused" },
  { id: "failed", label: "Failed" },
  { id: "queued", label: "Queued" },
];

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(
  (
    {
      value,
      onChange,
      statusFilter = "all",
      onStatusFilterChange,
      categoryFilter = "all",
      onCategoryFilterChange,
      placeholder = "Search downloads by filename or URL... (Ctrl+K)",
      className,
    },
    ref
  ) => {
    const [localQuery, setLocalQuery] = useState(value);
    const [showFilters, setShowFilters] = useState(false);

    useEffect(() => {
      setLocalQuery(value);
    }, [value]);

    useEffect(() => {
      const timer = setTimeout(() => {
        if (localQuery !== value) {
          onChange(localQuery);
        }
      }, 250);
      return () => clearTimeout(timer);
    }, [localQuery, value, onChange]);

    const isMac = typeof navigator !== "undefined" && navigator.platform.toUpperCase().includes("MAC");
    const modKey = isMac ? "⌘K" : "Ctrl+K";

    const hasActiveFilters = statusFilter !== "all" || categoryFilter !== "all";

    return (
      <div className={cn("space-y-2.5", className)}>
        <div className="relative flex items-center w-full">
          <div className="absolute left-3.5 flex items-center pointer-events-none text-muted-foreground">
            <Search className="w-4 h-4" />
          </div>

          <input
            ref={ref}
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder={placeholder}
            className="w-full h-10 pl-10 pr-24 text-sm rounded-xl border border-border bg-surface/80 hover:bg-surface focus:bg-surface backdrop-blur-md text-text-primary placeholder:text-muted-foreground/70 focus:outline-none focus:ring-1 focus:ring-accent transition-all shadow-sm"
          />

          <div className="absolute right-3 flex items-center gap-1.5">
            {localQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setLocalQuery("");
                  onChange("");
                }}
                className="p-1 rounded-md text-muted-foreground hover:text-text-primary transition-colors"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={cn(
                "p-1.5 rounded-lg border transition-colors flex items-center justify-center",
                showFilters || hasActiveFilters
                  ? "bg-accent/15 border-accent text-accent"
                  : "border-border text-muted-foreground hover:text-text-primary hover:bg-muted/30"
              )}
              title="Toggle filter dropdowns"
              aria-label="Toggle filter dropdowns"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-medium rounded bg-muted/60 text-muted-foreground border border-border">
              {modKey}
            </kbd>
          </div>
        </div>

        {showFilters && (
          <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl border border-border bg-surface/90 backdrop-blur-md animate-fade-in text-xs">
            {onStatusFilterChange && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Status:
                </span>
                <select
                  value={statusFilter}
                  onChange={(e) => onStatusFilterChange(e.target.value)}
                  className="h-7 px-2 text-xs rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {onCategoryFilterChange && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Category:
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) => onCategoryFilterChange(e.target.value)}
                  className="h-7 px-2 text-xs rounded-lg border border-border bg-background text-text-primary focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="all">All Categories</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
);

SearchBar.displayName = "SearchBar";
