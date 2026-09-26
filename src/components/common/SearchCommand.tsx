import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useDownloadStore } from "@/stores/downloadStore";
import { useUiStore } from "@/stores/uiStore";
import { CategoryIcon } from "./CategoryIcon";
import { DownloadStatusBadge } from "@/components/downloads/DownloadStatusBadge";
import { hostOf } from "@/types/common";
import type { Download } from "@/types/download";
import { cn } from "@/lib/utils";

export function SearchCommand() {
  const navigate = useNavigate();
  const setCommandOpen = useUiStore((s) => s.setCommandOpen);
  const downloads = useDownloadStore((s) => s.downloads);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return downloads
      .filter((d) => d.filename.toLowerCase().includes(q) || d.url.toLowerCase().includes(q))
      .slice(0, 6);
  }, [downloads, query]);

  const go = (d: Download) => {
    navigate(`/download/${d.id}`);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[index]) {
      e.preventDefault();
      go(results[index]);
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div className="relative hidden w-full max-w-sm md:block">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setIndex(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
        placeholder="Search downloads…"
        aria-label="Search downloads"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="global-search-list"
        aria-autocomplete="list"
        className="h-9 w-full rounded-md border border-border bg-surface pl-9 pr-14 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <kbd
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
        onClick={() => setCommandOpen(true)}
        title="Open command palette"
      >
        Ctrl K
      </kbd>
      {open && query.trim() !== "" && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-lg border border-border bg-surface-raised shadow-xl animate-slide-up">
          <ul id="global-search-list" role="listbox" aria-label="Search results" className="max-h-80 overflow-y-auto p-1">
            {results.map((d, i) => (
              <li
                key={d.id}
                role="option"
                aria-selected={i === index}
                onMouseEnter={() => setIndex(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(d);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2",
                  i === index && "bg-accent/10 text-accent"
                )}
              >
                <CategoryIcon categoryId={d.categoryId} className="h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 text-left">
                  <p className="truncate text-sm font-medium">{d.filename}</p>
                  <p className="truncate text-xs text-muted-foreground">{hostOf(d.url)}</p>
                </div>
                <DownloadStatusBadge status={d.status} />
              </li>
            ))}
            {results.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">No results for “{query}”</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
