import { detectBrowser } from "./webext";
import { native } from "./native";
import { TYPES } from "./protocol";

export const BRIDGE_BASE = "http://127.0.0.1:49876";

export interface BridgeDownloadSummary {
  id: string;
  filename: string;
  status: string;
  downloadedBytes: number;
  fileSize: number | null;
  speed: number;
  eta: number | null;
}

export interface BridgeStatus {
  connected: boolean;
  via?: "bridge" | "native";
  appVersion?: string;
  appRunning?: boolean;
  queued?: number;
  activeCount?: number;
  totalSpeed?: number;
  downloads?: BridgeDownloadSummary[];
  message?: string;
}

export interface DownloadRequestPayload {
  url: string;
  filename?: string;
  formatSource?: unknown;
  headers?: Record<string, string>;
  autoStart?: boolean;
}

export interface BatchRequestItem {
  url: string;
  filename?: string;
  headers?: Record<string, string>;
}

async function fetchJson<T>(path: string, init: RequestInit, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BRIDGE_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Grabit-Client": detectBrowser(),
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
    const text = await res.text();
    let data: unknown = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { ok: res.ok, message: text };
    }
    if (!res.ok) {
      const errObj = data as { error?: string; message?: string };
      throw new Error(errObj?.message || errObj?.error || `HTTP ${res.status}`);
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export const bridge = {
  async ping(): Promise<boolean> {
    try {
      const data = await fetchJson<{ ok?: boolean; connected?: boolean }>(
        "/ping",
        { method: "GET" },
        1_000
      );
      return Boolean(data?.ok || data?.connected);
    } catch {
      return false;
    }
  },

  async status(): Promise<BridgeStatus> {
    try {
      const data = await fetchJson<BridgeStatus>("/status", { method: "GET" }, 1_500);
      return {
        connected: true,
        via: "bridge",
        appRunning: true,
        appVersion: data.appVersion,
        queued: data.queued ?? 0,
        activeCount: data.activeCount ?? 0,
        totalSpeed: data.totalSpeed ?? 0,
        downloads: Array.isArray(data.downloads) ? data.downloads : [],
      };
    } catch {
      // Fallback to native messaging if Grabit desktop isn't listening yet
      try {
        const res = await native.request<{ appVersion: string; appRunning: boolean; queued: number }>(
          TYPES.status,
          {},
          3_000
        );
        return {
          connected: true,
          via: "native",
          appVersion: res.appVersion,
          appRunning: res.appRunning,
          queued: res.queued ?? 0,
          activeCount: 0,
          totalSpeed: 0,
          downloads: [],
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : (err as { message?: string })?.message;
        return {
          connected: false,
          appRunning: false,
          message: msg || "Grabit is not running.",
        };
      }
    }
  },

  async analyze(
    url: string,
    headers?: Record<string, string>
  ): Promise<{ ok: boolean; resource?: unknown; message?: string }> {
    try {
      const data = await fetchJson<{ ok: boolean; resource?: unknown; message?: string }>(
        "/analyze",
        {
          method: "POST",
          body: JSON.stringify({ url, headers }),
        },
        20_000
      );
      return { ok: Boolean(data.ok), resource: data.resource, message: data.message };
    } catch {
      try {
        const result = await native.request<{ resource?: unknown }>(TYPES.analyze, { url }, 18_000);
        return { ok: true, resource: result?.resource ?? result };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : (err as { message?: string })?.message;
        return { ok: false, message: msg || "Analysis failed" };
      }
    }
  },

  async download(
    payload: DownloadRequestPayload
  ): Promise<{ ok: boolean; id?: string; appRunning?: boolean; message?: string; code?: string }> {
    try {
      const data = await fetchJson<{ ok: boolean; id?: string; appRunning?: boolean; message?: string }>(
        "/download",
        {
          method: "POST",
          body: JSON.stringify({
            url: payload.url,
            filename: payload.filename,
            formatSource: payload.formatSource,
            headers: payload.headers,
            autoStart: payload.autoStart ?? true,
          }),
        },
        10_000
      );
      return { ok: Boolean(data.ok), id: data.id, appRunning: data.appRunning ?? true, message: data.message };
    } catch {
      try {
        const result = await native.request<{ id: string; appRunning?: boolean }>(
          TYPES.download,
          {
            url: payload.url,
            filename: payload.filename,
            formatSource: payload.formatSource,
          },
          10_000
        );
        return { ok: true, id: result.id, appRunning: result.appRunning };
      } catch (err: unknown) {
        const e = err as { code?: string; message?: string };
        return { ok: false, code: e?.code, message: e?.message || "Failed to send download" };
      }
    }
  },

  async batch(
    items: BatchRequestItem[]
  ): Promise<{ ok: boolean; ids?: string[]; count?: number; message?: string }> {
    try {
      const data = await fetchJson<{ ok: boolean; ids?: string[]; count?: number; message?: string }>(
        "/batch",
        {
          method: "POST",
          body: JSON.stringify({ items }),
        },
        15_000
      );
      return {
        ok: Boolean(data.ok),
        ids: data.ids,
        count: data.count ?? data.ids?.length ?? items.length,
        message: data.message,
      };
    } catch {
      const ids: string[] = [];
      for (const item of items) {
        try {
          const r = await native.request<{ id: string }>(
            TYPES.download,
            { url: item.url, filename: item.filename },
            10_000
          );
          if (r?.id) ids.push(r.id);
        } catch {
          /* continue batch */
        }
      }
      if (ids.length > 0) {
        return { ok: true, ids, count: ids.length };
      }
      return { ok: false, message: "Grabit is not reachable. Open Grabit desktop app." };
    }
  },

  async control(action: "pause" | "resume" | "focus" | "open_folder", id?: string): Promise<{ ok: boolean; message?: string }> {
    try {
      const data = await fetchJson<{ ok?: boolean; message?: string }>(
        "/control",
        {
          method: "POST",
          body: JSON.stringify({ action, id }),
        },
        5_000
      );
      return { ok: Boolean(data?.ok ?? true), message: data?.message };
    } catch {
      if (action === "focus") {
        try {
          await native.request(TYPES.openApp, {}, 8_000);
          return { ok: true };
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : (err as { message?: string })?.message;
          return { ok: false, message: msg || "Could not open Grabit" };
        }
      }
      return { ok: false, message: "Grabit bridge offline" };
    }
  },
};
