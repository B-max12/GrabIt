import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  CheckCircle2,
  FolderOpen,
  Info,
  ListOrdered,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Sun,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useUiStore } from "@/stores/uiStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useDownloadStore } from "@/stores/downloadStore";
import { toast } from "@/stores/notificationStore";
import { cn } from "@/lib/utils";
import { openDownloadsFolder } from "@/services/systemService";

interface Command {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const open = useUiStore((s) => s.commandOpen);
  const setOpen = useUiStore((s) => s.setCommandOpen);
  const setAddOpen = useUiStore((s) => s.setAddDialogOpen);
  const theme = useSettingsStore((s) => s.theme);
  const updateSettings = useSettingsStore((s) => s.update);
  const pauseAll = useDownloadStore((s) => s.pauseAll);
  const resumeAll = useDownloadStore((s) => s.resumeAll);

  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setIndex(0);
    }
  }, [open]);

  const commands: Command[] = [
    {
      id: "add-download",
      label: "Add New Download",
      icon: Plus,
      run: () => setAddOpen(true),
    },
    {
      id: "nav-overview",
      label: "Go to Overview",
      icon: FolderOpen,
      run: () => navigate("/"),
    },
    {
      id: "nav-downloads",
      label: "Go to All Downloads",
      icon: FolderOpen,
      run: () => navigate("/downloads"),
    },
    {
      id: "nav-queue",
      label: "Go to Queue",
      icon: ListOrdered,
      run: () => navigate("/queue"),
    },
    {
      id: "nav-completed",
      label: "Go to Completed",
      icon: CheckCircle2,
      run: () => navigate("/completed"),
    },
    {
      id: "nav-failed",
      label: "Go to Failed",
      icon: XCircle,
      run: () => navigate("/failed"),
    },
    {
      id: "nav-statistics",
      label: "Go to Statistics",
      icon: BarChart3,
      run: () => navigate("/statistics"),
    },
    {
      id: "nav-settings",
      label: "Go to Settings",
      icon: Settings,
      run: () => navigate("/settings"),
    },
    {
      id: "nav-about",
      label: "Go to About",
      icon: Info,
      run: () => navigate("/about"),
    },
    {
      id: "action-pause-all",
      label: "Pause All Downloads",
      icon: Pause,
      run: () => {
        pauseAll();
        toast({ title: "All downloads paused" });
      },
    },
    {
      id: "action-resume-all",
      label: "Resume All Downloads",
      icon: Play,
      run: () => {
        resumeAll();
        toast({ title: "All downloads resumed" });
      },
    },
    {
      id: "action-open-folder",
      label: "Open Downloads Folder",
      icon: FolderOpen,
      run: () => {
        void openDownloadsFolder().catch(() =>
          toast({ title: "Could not open the folder", variant: "error" })
        );
      },
    },
    {
      id: "action-toggle-theme",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`,
      icon: theme === "dark" ? Sun : Moon,
      run: () => {
        updateSettings({ theme: theme === "dark" ? "light" : "dark" });
      },
    },
  ];

  const filtered = commands.filter((c) => c.label.toLowerCase().includes(query.toLowerCase()));

  const run = (c: Command) => {
    setOpen(false);
    c.run();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[14vh]">
      <div className="absolute inset-0 bg-black/50 animate-fade-in" onClick={() => setOpen(false)} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="relative w-[560px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-surface-raised shadow-2xl animate-slide-up"
      >
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, filtered.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                const c = filtered[index];
                if (c) run(c);
              } else if (e.key === "Escape") {
                setOpen(false);
              }
            }}
            placeholder="Type a command…"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-autocomplete="list"
            aria-activedescendant={filtered[index] ? `cmd-${filtered[index].id}` : undefined}
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground text-foreground"
          />
        </div>
        <ul id="command-list" role="listbox" aria-label="Commands" className="max-h-72 overflow-y-auto p-2">
          {filtered.map((c, i) => (
            <li
              key={c.id}
              id={`cmd-${c.id}`}
              role="option"
              aria-selected={i === index}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(c)}
              className={cn(
                "flex cursor-pointer select-none items-center gap-3 rounded-md px-3 py-2 text-sm",
                i === index ? "bg-accent/10 text-accent" : "text-foreground hover:bg-muted"
              )}
            >
              <c.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{c.label}</span>
              {i === index && (
                <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground">Enter</span>
              )}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">No commands found.</li>
          )}
        </ul>
      </div>
    </div>
  );
}
