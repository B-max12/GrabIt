import { useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  ClipboardPaste,
  Download,
  File as FileIcon,
  FolderOpen,
  Inbox,
  ListPlus,
  ListVideo,
  Magnet,
  Music,
  Plus,
  Square,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useCollectorStore, type CollectorItem, type CollectorItemKind } from "@/stores/collectorStore";
import { useDownloadStore } from "@/stores/downloadStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/notificationStore";
import { pickFolder } from "@/services/systemService";
import { tauriCommandError } from "@/services/tauri";
import { cn } from "@/lib/utils";

type FilterKind = "all" | "media" | "files" | "selected";

function kindIcon(kind: CollectorItemKind) {
  switch (kind) {
    case "video":
      return <Video className="h-3.5 w-3.5 text-cyan-400 shrink-0" />;
    case "audio":
      return <Music className="h-3.5 w-3.5 text-violet-400 shrink-0" />;
    case "playlist":
      return <ListVideo className="h-3.5 w-3.5 text-amber-400 shrink-0" />;
    case "torrent":
      return <Magnet className="h-3.5 w-3.5 text-rose-400 shrink-0" />;
    default:
      return <FileIcon className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
  }
}

function buildSourceForItem(item: CollectorItem) {
  const lower = item.url.toLowerCase();
  if (lower.includes(".m3u8")) {
    return { kind: "hls" as const, playlistUrl: item.url };
  }
  if (lower.includes(".mpd")) {
    return { kind: "dash" as const, mpdUrl: item.url, representationId: "" };
  }
  const isMediaSite =
    item.kind === "video" &&
    !/\.(mp4|mkv|webm|mov|avi)(\?|$)/i.test(lower);
  if (isMediaSite) {
    return {
      kind: "mediaExtractor" as const,
      url: item.url,
      formatSpec: "bv*+ba/b",
      convertToAudio: false,
    };
  }
  if (item.kind === "audio" && !/\.(mp3|m4a|flac|opus|wav|aac|ogg)(\?|$)/i.test(lower)) {
    return {
      kind: "mediaExtractor" as const,
      url: item.url,
      formatSpec: "ba/b",
      convertToAudio: true,
      audioFormat: "mp3",
    };
  }
  return { kind: "direct" as const, url: item.url };
}

export function LinkCollectorDrawer() {
  const open = useCollectorStore((s) => s.drawerOpen);
  const setOpen = useCollectorStore((s) => s.setDrawerOpen);
  const items = useCollectorStore((s) => s.items);
  const autoCollect = useCollectorStore((s) => s.autoCollectClipboard);
  const setAutoCollect = useCollectorStore((s) => s.setAutoCollectClipboard);
  const addUrls = useCollectorStore((s) => s.addUrls);
  const toggleItem = useCollectorStore((s) => s.toggleItem);
  const selectAll = useCollectorStore((s) => s.selectAll);
  const updateFilename = useCollectorStore((s) => s.updateFilename);
  const removeItem = useCollectorStore((s) => s.removeItem);
  const removeItems = useCollectorStore((s) => s.removeItems);
  const clearAll = useCollectorStore((s) => s.clearAll);

  const start = useDownloadStore((s) => s.start);
  const queue = useDownloadStore((s) => s.queue);
  const defaultPath = useSettingsStore((s) => s.defaultPath);
  const setPlaylistDialogOpen = useUiStore((s) => s.setPlaylistDialogOpen);
  const setTorrentDialogOpen = useUiStore((s) => s.setTorrentDialogOpen);

  const [pasteText, setPasteText] = useState("");
  const [filter, setFilter] = useState<FilterKind>("all");
  const [destinationDir, setDestinationDir] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Global shortcut: Ctrl+Shift+L toggles Link Collector drawer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        useCollectorStore.getState().toggleDrawer();
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (filter === "media") return it.kind === "video" || it.kind === "audio" || it.kind === "playlist";
      if (filter === "files") return it.kind === "file" || it.kind === "torrent";
      if (filter === "selected") return it.selected;
      return true;
    });
  }, [items, filter]);

  const selectedItems = useMemo(() => items.filter((it) => it.selected), [items]);
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  const handleAddPasted = () => {
    if (!pasteText.trim()) return;
    const count = addUrls(pasteText);
    if (count > 0) {
      toast({ title: `Added ${count} link${count > 1 ? "s" : ""} to Link Collector` });
      setPasteText("");
    } else {
      toast({
        title: "No new links found",
        description: "Paste one or more unique http(s):// or magnet:? URLs.",
        variant: "error",
      });
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast({ title: "Clipboard is empty" });
        return;
      }
      const count = addUrls(text);
      if (count > 0) {
        toast({ title: `Collected ${count} link${count > 1 ? "s" : ""} from clipboard` });
      } else {
        toast({ title: "No new downloadable URLs in clipboard" });
      }
    } catch {
      toast({ title: "Could not read clipboard", variant: "error" });
    }
  };

  const handleBrowseFolder = async () => {
    const picked = await pickFolder();
    if (picked) setDestinationDir(picked);
  };

  const dispatchBatch = async (mode: "now" | "queue", list: CollectorItem[]) => {
    if (list.length === 0) return;
    setBusy(true);
    const completedIds: string[] = [];
    const targetDir = destinationDir ?? defaultPath;
    try {
      for (const item of list) {
        if (item.kind === "torrent") {
          setOpen(false);
          setTorrentDialogOpen(true, item.url);
          completedIds.push(item.id);
          continue;
        }
        if (item.kind === "playlist") {
          setOpen(false);
          setPlaylistDialogOpen(true, item.url);
          completedIds.push(item.id);
          continue;
        }
        const source = buildSourceForItem(item);
        if (mode === "now") {
          await start({
            source,
            destinationDir: targetDir,
            filename: item.filename || "download",
          });
        } else {
          await queue({
            source,
            destinationDir: targetDir,
            filename: item.filename || "download",
          });
        }
        completedIds.push(item.id);
      }
      if (completedIds.length > 0) {
        removeItems(completedIds);
        toast({
          title:
            mode === "now"
              ? `Started ${completedIds.length} download${completedIds.length > 1 ? "s" : ""}`
              : `Queued ${completedIds.length} download${completedIds.length > 1 ? "s" : ""}`,
        });
      }
    } catch (err) {
      toast({
        title: "Batch action failed",
        description: tauriCommandError(err).message,
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] animate-fade-in"
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Link Collector"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Inbox className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
                Link Collector
                {items.length > 0 && (
                  <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[11px] font-mono text-accent">
                    {items.length}
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Collect links across tabs &amp; batch download in 1 click
              </p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close Link Collector"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Bulk paste + auto-collect toggle */}
        <div className="border-b border-border/60 p-3.5 space-y-2.5 bg-surface-raised/30">
          <div className="flex gap-1.5">
            <Input
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddPasted();
              }}
              placeholder="Paste 1 or 50 URLs here..."
              className="h-8 text-xs flex-1"
            />
            <Button size="sm" className="h-8 px-2.5 text-xs gap-1" onClick={handleAddPasted}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-8 px-2.5 text-xs"
              title="Paste links from clipboard"
              onClick={() => void handlePasteClipboard()}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <label htmlFor="collector-auto-clip" className="text-muted-foreground cursor-pointer">
              Auto-collect copied URLs in background
            </label>
            <Switch
              id="collector-auto-clip"
              checked={autoCollect}
              onCheckedChange={setAutoCollect}
            />
          </div>

          {/* Filter pills + select controls */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1">
              {(["all", "media", "files", "selected"] as FilterKind[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn(
                    "rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                    filter === f
                      ? "bg-accent/20 text-accent"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {f}
                </button>
              ))}
            </div>
            {items.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectAll(!allSelected)}
                  className="text-[11px] text-muted-foreground hover:text-foreground"
                >
                  {allSelected ? "Unselect all" : "Select all"}
                </button>
                <span className="text-border">•</span>
                <button
                  type="button"
                  onClick={clearAll}
                  className="text-[11px] text-danger/80 hover:text-danger"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Collected links list */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <Inbox className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium text-foreground">
                {items.length === 0 ? "Your Link Collector is empty" : "No links match this filter"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground max-w-xs">
                Copy links anywhere on the web or paste a list of URLs above—Grabit deduplicates and prepares them for 1-click batch downloading.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "rounded-lg border p-2.5 transition-colors space-y-1.5",
                  item.selected
                    ? "border-accent/40 bg-accent/5"
                    : "border-border/60 bg-surface-raised/30 opacity-75"
                )}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    className="text-accent shrink-0"
                    aria-label={`Toggle ${item.filename}`}
                  >
                    {item.selected ? (
                      <CheckSquare className="h-4 w-4" />
                    ) : (
                      <Square className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                  {kindIcon(item.kind)}
                  <input
                    value={item.filename}
                    onChange={(e) => updateFilename(item.id, e.target.value)}
                    className="min-w-0 flex-1 bg-transparent text-xs font-medium text-foreground focus:outline-none focus:underline"
                    aria-label="Filename"
                  />
                  <button
                    type="button"
                    title="Download this item now"
                    disabled={busy}
                    onClick={() => void dispatchBatch("now", [item])}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-accent"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Remove from collector"
                    onClick={() => removeItem(item.id)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-danger"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pl-6 text-[10px] text-muted-foreground">
                  <span className="truncate font-mono" title={item.url}>
                    {item.url}
                  </span>
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 uppercase tracking-wider text-[9px]">
                    {item.host}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="border-t border-border p-3.5 space-y-2.5 bg-surface-raised/40">
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="truncate">
              Save to: <code className="font-mono text-foreground">{destinationDir ?? defaultPath}</code>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px] gap-1 shrink-0"
              onClick={() => void handleBrowseFolder()}
            >
              <FolderOpen className="h-3 w-3" /> Change
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 gap-1.5 text-xs"
              disabled={busy || selectedItems.length === 0}
              onClick={() => void dispatchBatch("queue", selectedItems)}
            >
              <ListPlus className="h-3.5 w-3.5" />
              Queue ({selectedItems.length})
            </Button>
            <Button
              type="button"
              size="sm"
              className="flex-1 gap-1.5 text-xs"
              disabled={busy || selectedItems.length === 0}
              onClick={() => void dispatchBatch("now", selectedItems)}
            >
              <Download className="h-3.5 w-3.5" />
              Download All ({selectedItems.length})
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
