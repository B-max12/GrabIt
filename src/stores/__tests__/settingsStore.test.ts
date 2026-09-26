import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettingsStore } from "../settingsStore";
import { DEFAULT_SETTINGS } from "@/types/settings";

describe("settingsStore", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    useSettingsStore.setState({ ...DEFAULT_SETTINGS, hydrated: false });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hydrates from persisted web settings", async () => {
    localStorage.setItem(
      "aurelis-settings-web",
      JSON.stringify({ ...DEFAULT_SETTINGS, theme: "light", maxConcurrent: 9 })
    );
    await useSettingsStore.getState().hydrate();

    const s = useSettingsStore.getState();
    expect(s.hydrated).toBe(true);
    expect(s.theme).toBe("light");
    expect(s.maxConcurrent).toBe(9);
  });

  it("persists updates through the debounced service", async () => {
    await useSettingsStore.getState().hydrate();
    useSettingsStore.getState().update({ theme: "light" });
    await vi.advanceTimersByTimeAsync(600);

    const stored = JSON.parse(localStorage.getItem("aurelis-settings-web") ?? "{}");
    expect(stored.theme).toBe("light");
    expect(stored.hydrated).toBeUndefined(); // store internals are never persisted
  });
});
