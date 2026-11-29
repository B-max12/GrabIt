import { isTauri, tauriInvoke } from "./tauri";
import type { PluginMetadata } from "@/types/plugin";
import type { AnalyzedResource } from "@/types/media";

const LOCAL_STORAGE_KEY = "grabit-mock-plugins";

const DEFAULT_SAMPLE_PLUGINS: PluginMetadata[] = [
  {
    id: "sample-video-extractor",
    name: "Sample Custom Extractor",
    version: "1.0.0",
    author: "Grabit Core Team",
    description: "Demonstrates custom QuickJS extractor scripts for direct media links",
    urlPatterns: [
      "^https?://(?:www\\.)?sample-media\\.org/watch/.*",
      "^https?://(?:www\\.)?stream-test\\.grabit\\.app/.*",
    ],
    enabled: true,
    builtin: true,
    dirPath: "~/.config/grabit/plugins/sample-video-extractor",
    scriptPath: "~/.config/grabit/plugins/sample-video-extractor/extractor.js",
  },
];

function getMockPlugins(): PluginMetadata[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Malformed storage fallback
  }
  return DEFAULT_SAMPLE_PLUGINS;
}

function saveMockPlugins(plugins: PluginMetadata[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(plugins));
  } catch {
    // Storage quota or restriction fallback
  }
}

export async function getPlugins(): Promise<PluginMetadata[]> {
  if (isTauri()) {
    return tauriInvoke<PluginMetadata[]>("get_plugins");
  }
  return getMockPlugins();
}

export async function togglePlugin(id: string, enabled: boolean): Promise<void> {
  if (isTauri()) {
    return tauriInvoke<void>("toggle_plugin", { id, enabled });
  }
  const list = getMockPlugins().map((p) => (p.id === id ? { ...p, enabled } : p));
  saveMockPlugins(list);
}

export async function reloadPlugins(): Promise<PluginMetadata[]> {
  if (isTauri()) {
    return tauriInvoke<PluginMetadata[]>("reload_plugins");
  }
  return getMockPlugins();
}

export async function installPlugin(manifestJson: string, scriptCode: string): Promise<PluginMetadata> {
  if (isTauri()) {
    return tauriInvoke<PluginMetadata>("install_plugin", { manifestJson, scriptCode });
  }
  const manifest = JSON.parse(manifestJson);
  const newPlugin: PluginMetadata = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    author: manifest.author || "Community",
    description: manifest.description || "",
    urlPatterns: manifest.urlPatterns || [],
    enabled: true,
    builtin: false,
    dirPath: `/mock/plugins/${manifest.id}`,
    scriptPath: `/mock/plugins/${manifest.id}/extractor.js`,
  };
  const list = [...getMockPlugins().filter((p) => p.id !== manifest.id), newPlugin];
  saveMockPlugins(list);
  return newPlugin;
}

export async function installPluginZip(zipBase64: string): Promise<PluginMetadata> {
  if (isTauri()) {
    return tauriInvoke<PluginMetadata>("install_plugin_zip", { zipBase64 });
  }
  throw new Error("Zip installation requires native desktop runtime");
}

export async function deletePlugin(id: string): Promise<void> {
  if (isTauri()) {
    return tauriInvoke<void>("delete_plugin", { id });
  }
  const list = getMockPlugins().filter((p) => p.id !== id);
  saveMockPlugins(list);
}

export async function testPluginExtractor(id: string, testUrl: string): Promise<AnalyzedResource> {
  if (isTauri()) {
    return tauriInvoke<AnalyzedResource>("test_plugin_extractor", { id, testUrl });
  }
  // Mock response for web preview
  return {
    title: "Sample Extracted Media (Browser Simulation)",
    filename: "sample-media.mp4",
    mimeType: "video/mp4",
    finalUrl: testUrl,
    durationSeconds: null,
    formats: [
      {
        id: "1080p",
        label: "1080p Full HD",
        container: "mp4",
        group: "video",
        tag: null,
        durationSeconds: null,
        sizeBytes: 157286400,
        sizeIsEstimate: false,
        source: { kind: "direct", url: testUrl },
      },
    ],
  };
}
