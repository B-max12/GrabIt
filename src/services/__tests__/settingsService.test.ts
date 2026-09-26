import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushSettings, loadSettings, resetSettings, saveSettings } from "../settingsService";
import { DEFAULT_SETTINGS } from "@/types/settings";

describe("settingsService (web fallback)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns defaults when nothing is stored", async () => {
    const s = await loadSettings();
    expect(s.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(s.maxConcurrent).toBe(DEFAULT_SETTINGS.maxConcurrent);
  });

  it("persists (debounced) and reloads a snapshot", async () => {
    const custom = { ...DEFAULT_SETTINGS, theme: "light" as const, maxConcurrent: 7 };
    saveSettings(custom);
    await vi.advanceTimersByTimeAsync(600);

    const loaded = await loadSettings();
    expect(loaded.theme).toBe("light");
    expect(loaded.maxConcurrent).toBe(7);
  });

  it("rejects corrupted snapshots and falls back to defaults", async () => {
    localStorage.setItem("aurelis-settings-web", "{not json at all");
    const s = await loadSettings();
    expect(s.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it("writes the UI cache for pre-paint theming", async () => {
    saveSettings({ ...DEFAULT_SETTINGS, theme: "light" });
    await vi.advanceTimersByTimeAsync(600);
    expect(JSON.parse(localStorage.getItem("aurelis-ui-cache") ?? "{}").theme).toBe("light");
  });

  it("flush writes pending saves immediately", async () => {
    saveSettings({ ...DEFAULT_SETTINGS, maxConcurrent: 12 });
    flushSettings();
    const loaded = await loadSettings();
    expect(loaded.maxConcurrent).toBe(12);
  });

  it("reset clears stored settings and pending saves", async () => {
    saveSettings({ ...DEFAULT_SETTINGS, maxConcurrent: 9 });
    await vi.advanceTimersByTimeAsync(600);
    await resetSettings();

    const s = await loadSettings();
    expect(s.maxConcurrent).toBe(DEFAULT_SETTINGS.maxConcurrent);
  });
});
