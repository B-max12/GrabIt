import { tauriInvoke } from "./tauri";

export interface WebRemoteInfo {
  isRunning: boolean;
  port: number;
  pin: string;
  localIp: string;
  url: string;
}

export async function getWebRemoteInfo(): Promise<WebRemoteInfo> {
  return tauriInvoke<WebRemoteInfo>("get_web_remote_info");
}

export async function startWebRemote(port?: number, pin?: string): Promise<string> {
  return tauriInvoke<string>("start_web_remote", {
    port: port || null,
    pin: pin || null,
  });
}

export async function stopWebRemote(): Promise<void> {
  return tauriInvoke<void>("stop_web_remote");
}
