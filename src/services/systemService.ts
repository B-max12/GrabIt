import { isTauri, tauriInvoke } from "./tauri";

export interface AppInfo {
  name: string;
  version: string;
  zero_telemetry: boolean;
  platform: string;
}

export async function getAppInfo(): Promise<AppInfo> {
  if (!isTauri()) {
    return { name: "Grabit", version: "2.7.0", zero_telemetry: true, platform: "web" };
  }
  return tauriInvoke<AppInfo>("get_app_info");
}

export async function checkDiskSpace(path?: string): Promise<number> {
  if (!isTauri()) return 0;
  return tauriInvoke<number>("check_disk_space", { path });
}

export async function openDownloadsFolder(): Promise<void> {
  await tauriInvoke<void>("open_downloads_folder");
}

export async function openDownloadFile(id: string): Promise<void> {
  await tauriInvoke<void>("open_download_file", { id });
}

export async function revealDownloadFile(id: string): Promise<void> {
  await tauriInvoke<void>("reveal_download_file", { id });
}

/** Native directory picker; null = cancelled. Web preview: null. */
export async function pickFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  return tauriInvoke<string | null>("pick_folder");
}

export interface CliLaunchInfo {
  isMini: boolean;
  downloadId?: string;
}

export async function getCliLaunchInfo(): Promise<CliLaunchInfo> {
  if (!isTauri()) return { isMini: false };
  try {
    return await tauriInvoke<CliLaunchInfo>("get_cli_launch_info");
  } catch {
    return { isMini: false };
  }
}

export async function closeMiniWindow(): Promise<void> {
  if (!isTauri()) {
    window.close();
    return;
  }
  await tauriInvoke<void>("close_mini_window");
}

export async function expandToFullWindow(): Promise<void> {
  if (!isTauri()) return;
  await tauriInvoke<void>("expand_to_full_window");
}
