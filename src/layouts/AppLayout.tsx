import { useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar, SidebarContent } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { StatusBar } from "@/components/layout/StatusBar";
import { CommandPalette } from "@/components/common/CommandPalette";
import { AddDownloadDialog } from "@/components/dialogs/AddDownloadDialog";
import { PlaylistDialog } from "@/components/dialogs/PlaylistDialog";
import { TorrentDialog } from "@/components/dialogs/TorrentDialog";
import { ToolchainSetupDialog } from "@/components/dialogs/ToolchainSetupDialog";
import { ClipboardToast } from "@/components/common/ClipboardToast";
import { LinkCollectorDrawer } from "@/components/collector/LinkCollectorDrawer";
import { ShortcutsOverlay } from "@/components/common/ShortcutsOverlay";
import { Toaster } from "@/components/ui/toaster";
import { useUiStore } from "@/stores/uiStore";
import { useDownloads } from "@/hooks/useDownloads";

export default function AppLayout() {
  const location = useLocation();
  const mobileNav = useUiStore((s) => s.mobileNavOpen);
  const setMobileNav = useUiStore((s) => s.setMobileNavOpen);
  const { active, totalSpeed } = useDownloads();

  useEffect(() => {
    setMobileNav(false);
  }, [location.pathname, setMobileNav]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background text-foreground">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        {mobileNav && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-black/50 animate-fade-in"
              onClick={() => setMobileNav(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-border bg-surface shadow-xl animate-slide-up"
            >
              <SidebarContent onNavigate={() => setMobileNav(false)} />
            </aside>
          </div>
        )}
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <StatusBar totalSpeed={totalSpeed} activeCount={active.length} />
      <CommandPalette />
      <AddDownloadDialog />
      <PlaylistDialog />
      <TorrentDialog />
      <ClipboardToast />
      <LinkCollectorDrawer />
      <ShortcutsOverlay />
      <ToolchainSetupDialog />
      <Toaster />
    </div>
  );
}
