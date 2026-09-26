import { useSettingsStore } from "@/stores/settingsStore";

export function useSettings() {
  const settings = useSettingsStore();
  return { settings, update: settings.update, reset: settings.reset };
}
