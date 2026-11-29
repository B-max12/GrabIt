import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();
vi.mock("@/services/tauri", () => ({
  isTauri: () => true,
  tauriInvoke: (cmd: string, args?: Record<string, unknown>) => invokeMock(cmd, args),
}));

import { useDownloadStore } from "../downloadStore";

describe("downloadStore", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    useDownloadStore.setState({
      downloads: [],
      hydrated: false,
    });
  });

  it("start passes the chosen source and derives the URL from it", async () => {
    invokeMock.mockResolvedValueOnce("n1");
    await useDownloadStore.getState().start({
      source: { kind: "hls", playlistUrl: "https://example.org/v720.m3u8" },
      filename: "stream.mp4",
    });
    expect(invokeMock).toHaveBeenCalledWith(
      "start_download",
      expect.objectContaining({
        url: "https://example.org/v720.m3u8",
        source: { kind: "hls", playlistUrl: "https://example.org/v720.m3u8" },
        filename: "stream.mp4",
      })
    );
  });

  it("stale cancelled events never clobber queued rows", () => {
    useDownloadStore.setState({
      downloads: [
        {
          id: "eng_1",
          url: "u",
          filename: "q.bin",
          destinationPath: "/d",
          categoryId: "other",
          status: "queued",
          downloadedBytes: 0,
          speedBps: 0,
          supportsResume: false,
          connectionCount: 1,
          createdAt: "2025-01-01T00:00:00Z",
          updatedAt: "2025-01-01T00:00:00Z",
        },
      ],
    });
    useDownloadStore.getState().applyStatusChange({ id: "eng_1", status: "cancelled" });
    expect(useDownloadStore.getState().downloads[0].status).toBe("queued");
  });

  it("applies progress updates including chunks and connection count", () => {
    useDownloadStore.setState({
      downloads: [
        {
          id: "dl_chunks",
          url: "https://example.com/big.iso",
          filename: "big.iso",
          destinationPath: "/downloads",
          categoryId: "other",
          status: "downloading",
          downloadedBytes: 0,
          speedBps: 0,
          supportsResume: true,
          connectionCount: 4,
          createdAt: "2025-01-01T00:00:00Z",
          updatedAt: "2025-01-01T00:00:00Z",
        },
      ],
    });

    useDownloadStore.getState().applyProgress({
      id: "dl_chunks",
      downloadedBytes: 1048576,
      totalBytes: 5242880,
      speed: 524288,
      eta: 8,
      percent: 20,
      activeConnections: 4,
      chunks: [
        { index: 0, startByte: 0, endByte: 1310719, currentByte: 500000, speed: 200000, status: "downloading" },
        { index: 1, startByte: 1310720, endByte: 2621439, currentByte: 1500000, speed: 150000, status: "downloading" },
        { index: 2, startByte: 2621440, endByte: 3932159, currentByte: 2700000, speed: 100000, status: "downloading" },
        { index: 3, startByte: 3932160, endByte: 5242879, currentByte: 4000000, speed: 74288, status: "downloading" },
      ],
    });

    const updated = useDownloadStore.getState().downloads[0];
    expect(updated.downloadedBytes).toBe(1048576);
    expect(updated.speedBps).toBe(524288);
    expect(updated.activeConnections).toBe(4);
    expect(updated.chunks).toHaveLength(4);
    expect(updated.chunks?.[0].status).toBe("downloading");
  });
});
