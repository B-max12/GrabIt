import { ext, storageGet, storageSet, sendMessage } from "../messaging/webext";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function testConnection() {
  const line = el<HTMLSpanElement>("connection");
  line.className = "status-text";
  line.textContent = "Testing…";
  const status = (await sendMessage({ type: "ext.status" })) as
    | { connected: boolean; via?: string; appVersion?: string; appRunning?: boolean; message?: string }
    | undefined;
  if (status?.connected) {
    line.className = "status-text ok";
    const mode = status.via === "bridge" ? "Loopback Bridge" : "Native Host";
    line.textContent = status.appRunning
      ? `Connected via ${mode}. Grabit ${status.appVersion ?? ""} is running`
      : `Connected (${mode}). Open Grabit desktop to start transfers.`;
  } else {
    line.className = "status-text err";
    line.textContent = "Not connected. Launch Grabit desktop app.";
  }
}

async function init() {
  el<HTMLElement>("extension-id").textContent = ext.runtime.id ?? "Unavailable";
  el<HTMLButtonElement>("test").addEventListener("click", () => void testConnection());

  el<HTMLButtonElement>("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(ext.runtime.id ?? "");
      el<HTMLButtonElement>("copy").textContent = "Copied ✓";
      setTimeout(() => (el<HTMLButtonElement>("copy").textContent = "Copy"), 1_500);
    } catch {
      /* clipboard unavailable */
    }
  });

  const autoInterceptCb = el<HTMLInputElement>("auto-intercept");
  const minSizeInput = el<HTMLInputElement>("min-size");
  const localPrefs = await storageGet<{ autoIntercept: boolean; minSizeMb: number }>(
    { autoIntercept: true, minSizeMb: 1 },
    "local"
  );
  autoInterceptCb.checked = localPrefs.autoIntercept;
  minSizeInput.value = String(localPrefs.minSizeMb ?? 1);

  autoInterceptCb.addEventListener("change", () => {
    void storageSet({ autoIntercept: autoInterceptCb.checked }, "local");
  });
  minSizeInput.addEventListener("change", () => {
    const val = Math.max(0.5, parseFloat(minSizeInput.value) || 1);
    void storageSet({ minSizeMb: val }, "local");
  });

  const checkbox = el<HTMLInputElement>("detection");
  const options = await storageGet<{ detectionEnabled: boolean }>({ detectionEnabled: true });
  checkbox.checked = options.detectionEnabled;
  checkbox.addEventListener("change", () => {
    void storageSet({ detectionEnabled: checkbox.checked });
  });

  void testConnection();
}

document.addEventListener("DOMContentLoaded", () => void init());
