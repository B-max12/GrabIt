// One codebase, two namespaces. Firefox exposes `browser` (promises); Chrome
// exposes `chrome`. Callback style works in both — we promisify explicitly.
type Api = typeof chrome;

const globalScope = globalThis as { browser?: unknown; chrome?: unknown };

/* eslint-disable @typescript-eslint/no-explicit-any */
function pick(): Api {
  const browser = globalScope.browser as any;
  if (browser && browser.runtime && browser.runtime.id) return browser as Api;
  return globalScope.chrome as Api;
}

export const ext: Api = pick();

export function detectBrowser(): "chrome" | "edge" | "firefox" | "chromium" | "brave" | "other" {
  const nav = navigator as Navigator & { brave?: unknown };
  if (nav.brave) return "brave";
  const ua = navigator.userAgent;
  if (ua.includes("Firefox/")) return "firefox";
  if (ua.includes("Edg/")) return "edge";
  if (ua.includes("Chromium/")) return "chromium";
  if (ua.includes("Chrome/")) return "chrome";
  return "other";
}

export function extensionVersion(): string {
  try {
    return ext.runtime.getManifest().version;
  } catch {
    return "2.7.1";
  }
}

export function storageGet<T>(defaults: T, area: "sync" | "local" | "session" = "sync"): Promise<T> {
  return new Promise((resolve) => {
    try {
      (ext.storage as any)[area].get(defaults, (result: T) => resolve(result ?? defaults));
    } catch {
      resolve(defaults);
    }
  });
}

export function storageSet(values: Record<string, unknown>, area: "sync" | "local" | "session" = "sync"): Promise<void> {
  return new Promise((resolve) => {
    try {
      (ext.storage as any)[area].set(values, () => resolve());
    } catch {
      resolve();
    }
  });
}

export function sendMessage<T>(message: unknown): Promise<T> {
  return new Promise((resolve) => {
    ext.runtime.sendMessage(message, (res: T) => {
      resolve(res);
    });
  });
}
