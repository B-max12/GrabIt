import { create } from "zustand";
import { DEFAULT_SETTINGS, type Settings } from "@/types/settings";
import { loadSettings, resetSettings, saveSettings } from "@/services/settingsService";
import { tauriCommandError } from "@/services/tauri";
import { toast } from "./notificationStore";

interface SettingsStore extends Settings {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

/** Strips store internals so only real settings are persisted. */
function snapshot(s: SettingsStore): Settings {
  const { hydrated: _hydrated, hydrate: _hydrate, update: _update, reset: _reset, ...rest } = s;
  return rest;
}

export const useSettingsStore = create<SettingsStore>()((set, get) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const settings = await loadSettings();
      set({ ...settings, hydrated: true });
    } catch {
      // Service already surfaced the error; fall back to defaults.
      set({ hydrated: true });
    }
  },

  update: (patch) => {
    set(patch);
    saveSettings(snapshot(get()));
  },

  reset: () => {
    resetSettings()
      .then(() => set({ ...DEFAULT_SETTINGS, hydrated: true }))
      .catch((err) => {
        const e = tauriCommandError(err);
        toast({ title: "Could not reset settings", description: e.message, variant: "error" });
      });
  },
}));
