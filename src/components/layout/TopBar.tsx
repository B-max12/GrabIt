import { Link } from "react-router-dom";
import { Inbox, Menu, Moon, Plus, Settings, Sun } from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { SearchCommand } from "@/components/common/SearchCommand";
import { Button } from "@/components/ui/button";
import { useUiStore } from "@/stores/uiStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useCollectorStore } from "@/stores/collectorStore";

export function TopBar() {
  const setMobileNav = useUiStore((s) => s.setMobileNavOpen);
  const setAddOpen = useUiStore((s) => s.setAddDialogOpen);
  const theme = useSettingsStore((s) => s.theme);
  const update = useSettingsStore((s) => s.update);
  const collectorCount = useCollectorStore((s) => s.items.length);
  const toggleCollector = useCollectorStore((s) => s.toggleDrawer);

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface/60 px-3 sm:gap-3 sm:px-4">
      <button
        className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
        aria-label="Open navigation"
        onClick={() => setMobileNav(true)}
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link
        to="/"
        className="flex items-center gap-2.5 rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Logo className="h-6 w-6 text-accent" />
        <span className="hidden text-sm font-semibold tracking-[0.22em] sm:block">GRABIT</span>
      </Link>
      <div className="mx-2 hidden min-w-0 flex-1 justify-center md:flex">
        <SearchCommand />
      </div>
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={toggleCollector}
          title="Link Collector (Ctrl+Shift+L)"
          className="relative gap-1.5"
        >
          <Inbox className="h-4 w-4 text-accent" />
          <span className="hidden md:inline">Collector</span>
          {collectorCount > 0 && (
            <span className="rounded-full bg-accent px-1.5 py-0.2 text-[10px] font-semibold text-accent-foreground">
              {collectorCount > 99 ? "99+" : collectorCount}
            </span>
          )}
        </Button>
        <Button onClick={() => setAddOpen(true)} size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">Add Download</span>
        </Button>
        <button
          aria-label="Toggle theme"
          title="Toggle theme"
          onClick={() => update({ theme: theme === "dark" ? "light" : "dark" })}
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        <Link
          to="/settings"
          aria-label="Settings"
          title="Settings"
          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Settings className="h-5 w-5" />
        </Link>
      </div>
    </header>
  );
}
