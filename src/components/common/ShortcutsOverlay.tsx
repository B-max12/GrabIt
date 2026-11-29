import React from "react";
import { Keyboard, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUiStore } from "@/stores/uiStore";

interface ShortcutItem {
  keys: string[];
  description: string;
}

interface ShortcutCategory {
  title: string;
  shortcuts: ShortcutItem[];
}

const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  {
    title: "Navigation & Search",
    shortcuts: [
      { keys: ["Ctrl", "K"], description: "Focus search bar" },
      { keys: ["j"], description: "Navigate down in download list" },
      { keys: ["k"], description: "Navigate up in download list" },
      { keys: ["Enter"], description: "Open selected download details" },
      { keys: ["Esc"], description: "Close dialogs and overlays" },
    ],
  },
  {
    title: "Download Actions",
    shortcuts: [
      { keys: ["Ctrl", "N"], description: "Open Add Download dialog" },
      { keys: ["Ctrl", "Shift", "N"], description: "Open Add Torrent dialog" },
      { keys: ["Space"], description: "Pause / Resume selected download" },
      { keys: ["Delete"], description: "Delete selected download" },
      { keys: ["Ctrl", "A"], description: "Select all downloads" },
      { keys: ["Ctrl", "Shift", "A"], description: "Deselect all downloads" },
    ],
  },
  {
    title: "Global Queue Controls",
    shortcuts: [
      { keys: ["Ctrl", "P"], description: "Pause all active downloads" },
      { keys: ["Ctrl", "R"], description: "Resume all paused downloads" },
      { keys: ["?"], description: "Toggle this keyboard shortcuts help" },
    ],
  },
];

export const ShortcutsOverlay: React.FC = () => {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-2xl bg-surface/95 backdrop-blur-xl border border-border shadow-2xl p-6">
        <DialogHeader className="flex flex-row items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-accent/15 text-accent">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold text-text-primary">
                Keyboard Shortcuts
              </DialogTitle>
              <p className="text-xs text-text-muted">
                Navigate and control Grabit without touching the mouse
              </p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-muted/50 transition-colors"
            aria-label="Close shortcuts overlay"
          >
            <X className="w-4 h-4" />
          </button>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 max-h-[60vh] overflow-y-auto pr-1">
          {SHORTCUT_CATEGORIES.map((cat, idx) => (
            <div
              key={cat.title}
              className={`space-y-3 ${idx === SHORTCUT_CATEGORIES.length - 1 ? "md:col-span-2" : ""}`}
            >
              <h4 className="text-xs font-semibold uppercase tracking-wider text-accent">
                {cat.title}
              </h4>
              <div className="space-y-2">
                {cat.shortcuts.map((sc) => (
                  <div
                    key={sc.description}
                    className="flex items-center justify-between gap-3 text-xs py-1"
                  >
                    <span className="text-text-secondary">{sc.description}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {sc.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-2 py-0.5 text-[11px] font-mono font-medium rounded bg-muted/60 text-text-primary border border-border shadow-sm min-w-[20px] text-center"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};
