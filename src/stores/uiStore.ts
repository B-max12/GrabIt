import { create } from "zustand";

interface UiState {
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  commandOpen: boolean;
  addDialogOpen: boolean;
  addDialogUrl: string;
  addDialogAutoAnalyze: boolean;
  playlistDialogOpen: boolean;
  playlistDialogUrl: string;
  torrentDialogOpen: boolean;
  torrentDialogUrl: string;
  shortcutsOpen: boolean;
  toolchainDialogOpen: boolean;
  toolchainPromptReason: "startup" | "media_request" | "manual";
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  setAddDialogOpen: (open: boolean, url?: string, autoAnalyze?: boolean) => void;
  setPlaylistDialogOpen: (open: boolean, url?: string) => void;
  setTorrentDialogOpen: (open: boolean, url?: string) => void;
  setShortcutsOpen: (open: boolean) => void;
  setToolchainDialogOpen: (open: boolean, reason?: "startup" | "media_request" | "manual") => void;
}

export const useUiStore = create<UiState>()((set) => ({
  sidebarCollapsed: false,
  mobileNavOpen: false,
  commandOpen: false,
  addDialogOpen: false,
  addDialogUrl: "",
  addDialogAutoAnalyze: false,
  playlistDialogOpen: false,
  playlistDialogUrl: "",
  torrentDialogOpen: false,
  torrentDialogUrl: "",
  shortcutsOpen: false,
  toolchainDialogOpen: false,
  toolchainPromptReason: "startup",
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  setCommandOpen: (open) => set({ commandOpen: open }),
  setAddDialogOpen: (open, url = "", autoAnalyze = false) =>
    set({ addDialogOpen: open, addDialogUrl: url, addDialogAutoAnalyze: autoAnalyze }),
  setPlaylistDialogOpen: (open, url = "") =>
    set({ playlistDialogOpen: open, playlistDialogUrl: url }),
  setTorrentDialogOpen: (open, url = "") =>
    set({ torrentDialogOpen: open, torrentDialogUrl: url }),
  setShortcutsOpen: (open) => set({ shortcutsOpen: open }),
  setToolchainDialogOpen: (open, reason = "startup") =>
    set({ toolchainDialogOpen: open, toolchainPromptReason: reason }),
}));
