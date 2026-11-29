import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauri, tauriInvoke } from "./tauri";

export interface ToolStatus {
  name: string;
  installed: boolean;
  path: string | null;
  version: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  isManaged: boolean;
}

export interface ToolchainStatus {
  ytdlp: ToolStatus;
  ffmpeg: ToolStatus;
  binDir: string;
}

export interface ToolchainProgress {
  tool: string;
  percent: number;
  status: "downloading" | "extracting" | "verifying" | "completed" | "error";
  message: string;
}

export async function getToolchainStatus(checkUpdates = false): Promise<ToolchainStatus> {
  if (!isTauri()) {
    return {
      ytdlp: {
        name: "yt-dlp",
        installed: false,
        path: null,
        version: null,
        latestVersion: "2025.01.26",
        updateAvailable: false,
        isManaged: false,
      },
      ffmpeg: {
        name: "ffmpeg",
        installed: false,
        path: null,
        version: null,
        latestVersion: "7.1",
        updateAvailable: false,
        isManaged: false,
      },
      binDir: "/mock/bin",
    };
  }

  return tauriInvoke<ToolchainStatus>("get_toolchain_status", { checkUpdates });
}

export async function installToolchainTool(tool: "yt-dlp" | "ffmpeg"): Promise<void> {
  if (!isTauri()) return;
  return tauriInvoke<void>("install_toolchain_tool", { tool });
}

export async function updateToolchainTool(tool: "yt-dlp" | "ffmpeg"): Promise<void> {
  if (!isTauri()) return;
  return tauriInvoke<void>("update_toolchain_tool", { tool });
}

export function subscribeToolchainProgress(
  callback: (payload: ToolchainProgress) => void
): () => void {
  if (!isTauri()) return () => {};

  let unlisten: UnlistenFn | null = null;
  listen<ToolchainProgress>("toolchain-install-progress", (event) => {
    callback(event.payload);
  }).then((fn) => {
    unlisten = fn;
  });

  return () => {
    if (unlisten) {
      unlisten();
    }
  };
}
