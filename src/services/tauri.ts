import { invoke } from "@tauri-apps/api/core";

/** True when running inside the Tauri shell (desktop app). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Typed invoke wrapper — every Rust command goes through here. */
export async function tauriInvoke<T>(
  command: string,
  args?: Record<string, unknown>
): Promise<T> {
  return invoke<T>(command, args);
}

/**
 * Normalizes command errors. Rust serializes `AurelisError` as
 * `{ code, message }` — code maps to the friendly frontend messages.
 */
export function tauriCommandError(err: unknown): { code?: string; message: string } {
  if (typeof err === "object" && err !== null && "code" in err) {
    const e = err as { code?: string; message?: string };
    return { code: e.code, message: e.message ?? "Command failed." };
  }
  return { message: typeof err === "string" ? err : "Command failed." };
}
