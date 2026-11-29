import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauri, tauriInvoke } from "./tauri";
import { browserStatusSchema } from "@/utils/validators";

export type BrowserKind = "chrome" | "chromium" | "brave" | "edge" | "firefox";

export interface BrowserStatus {
  browsers: {
    browser: BrowserKind;
    displayName: string;
    osInstalled: boolean;
    installed: boolean;
    connected: boolean;
  }[];
  chromeExtensionId: string | null;
}

export async function getBrowserStatus(): Promise<BrowserStatus | null> {
  if (!isTauri()) return null;
  try {
    const raw = await tauriInvoke<unknown>("get_browser_status");
    const parsed = browserStatusSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function connectBrowser(
  browser: BrowserKind,
  extensionId?: string
): Promise<void> {
  await tauriInvoke<void>("connect_browser", { browser, extensionId });
}

export async function disconnectBrowser(browser: BrowserKind): Promise<void> {
  await tauriInvoke<void>("disconnect_browser", { browser });
}

export interface ExtensionInfo {
  extensionId: string;
  extensionPath: string;
  isConnected: boolean;
}

export async function getExtensionInfo(browser?: BrowserKind): Promise<ExtensionInfo | null> {
  if (!isTauri()) return null;
  try {
    const raw = await tauriInvoke<Record<string, unknown>>("get_extension_info", { browser });
    return {
      extensionId: String(raw?.extensionId ?? raw?.extension_id ?? ""),
      extensionPath: String(raw?.extensionPath ?? raw?.extension_path ?? ""),
      isConnected: Boolean(raw?.isConnected ?? raw?.is_connected ?? false),
    };
  } catch {
    return null;
  }
}

export async function openExtensionFolder(browser?: BrowserKind): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await tauriInvoke<string>("open_extension_folder", { browser });
  } catch {
    return null;
  }
}

export async function openBrowserExtensionsPage(browser?: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await tauriInvoke<void>("open_browser_extensions_page", { browser });
  } catch {
    // ignore
  }
}

export async function registerAllBrowsers(): Promise<void> {
  if (!isTauri()) return;
  await tauriInvoke<void>("register_all_browsers");
}

/** Fires when another process (the native host or loopback bridge) changed downloads/queue. */
export function subscribeExternalChanges(onChange: () => void): () => void {
  if (!isTauri()) return () => {};
  let unlistenFn: UnlistenFn | undefined;
  listen("browser:external-change", () => onChange()).then((fn) => {
    unlistenFn = fn;
  });
  return () => {
    if (unlistenFn) unlistenFn();
  };
}

/** Fires immediately when any browser extension pings the Grabit loopback bridge. */
export function subscribeBrowserConnected(onConnected: (browser: string) => void): () => void {
  if (!isTauri()) return () => {};
  let unlistenFn: UnlistenFn | undefined;
  listen<string>("browser:connected", (event) => onConnected(event.payload)).then((fn) => {
    unlistenFn = fn;
  });
  return () => {
    if (unlistenFn) unlistenFn();
  };
}
