import { beforeEach, describe, expect, it } from "vitest";
import {
  classifyCollectedUrl,
  extractUrlsFromBulkText,
  useCollectorStore,
} from "../collectorStore";

describe("collectorStore", () => {
  beforeEach(() => {
    useCollectorStore.getState().clearAll();
  });

  it("extracts and deduplicates multiple URLs from messy text", () => {
    const raw = `
      Check these out:
      https://example.com/archive.zip,
      https://www.youtube.com/watch?v=dQw4w9WgXcQ
      https://example.com/archive.zip
      magnet:?xt=urn:btih:1234567890abcdef&dn=Ubuntu+ISO
    `;
    const urls = extractUrlsFromBulkText(raw);
    expect(urls).toHaveLength(3);
    expect(urls[0]).toBe("https://example.com/archive.zip");
    expect(urls[2]).toContain("magnet:?xt=");
  });

  it("classifies videos, playlists, audio, magnets, and files accurately", () => {
    expect(classifyCollectedUrl("https://www.youtube.com/watch?v=abc").kind).toBe("video");
    expect(classifyCollectedUrl("https://www.youtube.com/playlist?list=PL123").kind).toBe("playlist");
    expect(classifyCollectedUrl("https://cdn.example.com/song.mp3").kind).toBe("audio");
    expect(classifyCollectedUrl("magnet:?xt=urn:btih:abc&dn=Linux").kind).toBe("torrent");
    expect(classifyCollectedUrl("https://cdn.example.com/setup.exe").kind).toBe("file");
  });

  it("adds, deduplicates, toggles, and removes items cleanly", () => {
    const added1 = useCollectorStore
      .getState()
      .addUrls("https://example.com/a.zip\nhttps://example.com/b.mp4");
    expect(added1).toBe(2);

    const added2 = useCollectorStore.getState().addUrls("https://example.com/a.zip");
    expect(added2).toBe(0);
    expect(useCollectorStore.getState().items).toHaveLength(2);

    const firstId = useCollectorStore.getState().items[0].id;
    useCollectorStore.getState().toggleItem(firstId);
    expect(useCollectorStore.getState().items[0].selected).toBe(false);

    useCollectorStore.getState().removeItem(firstId);
    expect(useCollectorStore.getState().items).toHaveLength(1);
  });
});
