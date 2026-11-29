import { DEFAULT_SETTINGS, type Settings } from "@/types/settings";
import { appSettingsSchema } from "@/utils/validators";
import { isTauri, tauriInvoke } from "./tauri";

const WEB_KEY = "grabit-settings-web";
const CACHE_KEY = "grabit-ui-cache";
const SAVE_DEBOUNCE_MS = 400;

let pending: Settings | null = null;
let timer: number | undefined;

function writeUiCache(s: Settings) {
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        theme: s.theme,
        accent: s.accent,
        density: s.density,
        animations: s.animations,
      })
    );
  } catch {
    /* ignore */
  }
}

export async function loadSettings(): Promise<Settings> {
  if (isTauri()) {
    try {
      const raw = await tauriInvoke<unknown>("get_settings");
      const parsed = appSettingsSchema.safeParse(raw);
      if (parsed.success) {
        const full: Settings = {
          ...parsed.data,
          telemetry: false,
        };
        writeUiCache(full);
        return full;
      }
    } catch {
      /* fall back to web storage */
    }
  }

  // Web fallback (pnpm dev)
  try {
    const raw = localStorage.getItem(WEB_KEY);
    if (raw) {
      const parsed = appSettingsSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        const full: Settings = { ...parsed.data, telemetry: false };
        writeUiCache(full);
        return full;
      }
    }
  } catch {
    /* ignore */
  }

  writeUiCache(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

function flush(): void {
  if (!pending) return;
  const toSave = pending;
  pending = null;
  writeUiCache(toSave);

  if (isTauri()) {
    tauriInvoke("update_settings", { patch: toSave }).catch((err) => {
      console.error("Failed to persist settings via Tauri:", err);
    });
  } else {
    try {
      localStorage.setItem(WEB_KEY, JSON.stringify(toSave));
    } catch {
      /* ignore */
    }
  }
}

/** Debounced persistence — one DB write per burst of changes, not per keystroke. */
export function saveSettings(settings: Settings): void {
  pending = settings;
  if (timer !== undefined) window.clearTimeout(timer);
  timer = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
}

/** Immediate write of anything pending (used on unload). */
export function flushSettings(): void {
  if (timer !== undefined) window.clearTimeout(timer);
  flush();
}

export async function resetSettings(): Promise<void> {
  // Cancel any pending save so stale values can't resurrect after reset.
  if (timer !== undefined) window.clearTimeout(timer);
  pending = null;
  timer = undefined;

  if (isTauri()) {
    await tauriInvoke("reset_settings");
  } else {
    try {
      localStorage.removeItem(WEB_KEY);
    } catch {
      /* ignore */
    }
  }
  writeUiCache(DEFAULT_SETTINGS);
}

// Best-effort flush if the window closes mid-debounce.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => flushSettings());
}

export interface ProxyTestResult {
  success: boolean;
  latencyMs?: number;
  message: string;
}

export async function testProxyConnection(settings: Settings): Promise<ProxyTestResult> {
  if (isTauri()) {
    try {
      return await tauriInvoke<ProxyTestResult>("test_proxy_connection", { settings });
    } catch (err: any) {
      return {
        success: false,
        message: err?.message || String(err),
      };
    }
  }
  return {
    success: true,
    latencyMs: 42,
    message: "Proxy simulation ok (web mode)",
  };
}

