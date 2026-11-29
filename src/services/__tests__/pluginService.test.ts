import { describe, it, expect, beforeEach } from "vitest";
import {
  getPlugins,
  togglePlugin,
  installPlugin,
  deletePlugin,
  testPluginExtractor,
  reloadPlugins,
} from "../pluginService";

describe("pluginService (web simulation)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns default built-in sample plugin", async () => {
    const list = await getPlugins();
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].id).toBe("sample-video-extractor");
    expect(list[0].builtin).toBe(true);
    expect(list[0].enabled).toBe(true);
  });

  it("toggles plugin enabled status", async () => {
    await togglePlugin("sample-video-extractor", false);
    const list = await getPlugins();
    const plugin = list.find((p) => p.id === "sample-video-extractor");
    expect(plugin?.enabled).toBe(false);

    await togglePlugin("sample-video-extractor", true);
    const updated = await getPlugins();
    expect(updated.find((p) => p.id === "sample-video-extractor")?.enabled).toBe(true);
  });

  it("installs a custom plugin and parses manifest", async () => {
    const manifest = JSON.stringify({
      id: "dailymotion-extractor",
      name: "Dailymotion Extractor",
      version: "1.0.0",
      author: "TestAuthor",
      description: "Extracts videos from Dailymotion",
      urlPatterns: ["^https://www\\.dailymotion\\.com/video/.*"],
    });

    const script = `
function extract(ctx) {
  return {
    title: "DM Video",
    filename: "video.mp4",
    url: ctx.url,
  };
}
`;

    const created = await installPlugin(manifest, script);
    expect(created.id).toBe("dailymotion-extractor");
    expect(created.name).toBe("Dailymotion Extractor");
    expect(created.builtin).toBe(false);

    const list = await getPlugins();
    expect(list.some((p) => p.id === "dailymotion-extractor")).toBe(true);
  });

  it("deletes user installed plugin", async () => {
    const manifest = JSON.stringify({
      id: "temporary-plugin",
      name: "Temporary",
      version: "0.1.0",
    });
    await installPlugin(manifest, "function extract() {}");

    let list = await getPlugins();
    expect(list.some((p) => p.id === "temporary-plugin")).toBe(true);

    await deletePlugin("temporary-plugin");
    list = await getPlugins();
    expect(list.some((p) => p.id === "temporary-plugin")).toBe(false);
  });

  it("tests plugin extractor with simulated response", async () => {
    const res = await testPluginExtractor("sample-video-extractor", "https://sample-media.org/watch/123");
    expect(res.title).toContain("Sample Extracted Media");
    expect(res.finalUrl).toBe("https://sample-media.org/watch/123");
    expect(res.formats.length).toBeGreaterThan(0);
    expect(res.formats[0].container).toBe("mp4");
  });

  it("reloads plugins list", async () => {
    const list = await reloadPlugins();
    expect(list).toBeDefined();
    expect(Array.isArray(list)).toBe(true);
  });
});
