import { describe, it, expect } from "vitest";
import {
  exportToGrabitJson,
  exportToCsv,
  exportToWgetScript,
  exportToAria2Input,
  detectImportFormat,
  parseImportContent,
} from "../importExportService";
import type { Download } from "@/types/download";

const mockDownloads: Download[] = [
  {
    id: "dl-1",
    url: "https://example.com/videos/movie.mp4",
    filename: "movie.mp4",
    status: "completed",
    totalBytes: 104857600,
    downloadedBytes: 104857600,
    speedBps: 0,
    destinationPath: "/downloads",
    createdAt: "2026-10-29T00:00:00.000Z",
    updatedAt: "2026-10-29T00:00:00.000Z",
    categoryId: "videos",
    supportsResume: true,
    connectionCount: 4,
  },
  {
    id: "dl-2",
    url: "https://example.com/files/archive.zip",
    filename: "archive.zip",
    status: "downloading",
    totalBytes: 52428800,
    downloadedBytes: 23592960,
    speedBps: 1048576,
    destinationPath: "/downloads",
    createdAt: "2026-10-29T01:00:00.000Z",
    updatedAt: "2026-10-29T01:00:00.000Z",
    categoryId: "archives",
    supportsResume: true,
    connectionCount: 4,
  },
];

describe("importExportService", () => {
  describe("Export Functions", () => {
    it("exports to Grabit JSON format", () => {
      const jsonStr = exportToGrabitJson(mockDownloads);
      const parsed = JSON.parse(jsonStr);
      expect(parsed.version).toBe("2.7.0");
      expect(parsed.downloads).toHaveLength(2);
      expect(parsed.downloads[0].filename).toBe("movie.mp4");
      expect(parsed.downloads[1].url).toBe("https://example.com/files/archive.zip");
    });

    it("exports to CSV format with proper headers and escaping", () => {
      const csv = exportToCsv(mockDownloads);
      const lines = csv.split("\n");
      expect(lines[0]).toBe("URL,Filename,Category,Status,SizeBytes,Destination,CreatedAt");
      expect(lines[1]).toContain("https://example.com/videos/movie.mp4");
      expect(lines[1]).toContain('"movie.mp4"');
      expect(lines[2]).toContain("https://example.com/files/archive.zip");
    });

    it("exports to Wget shell script", () => {
      const script = exportToWgetScript(mockDownloads);
      expect(script).toContain("#!/usr/bin/env bash");
      expect(script).toContain("wget -c --show-progress -O \"/downloads/movie.mp4\" \"https://example.com/videos/movie.mp4\"");
      expect(script).toContain("wget -c --show-progress -O \"/downloads/archive.zip\" \"https://example.com/files/archive.zip\"");
    });

    it("exports to Aria2 input file format", () => {
      const aria2 = exportToAria2Input(mockDownloads);
      expect(aria2).toContain("https://example.com/videos/movie.mp4");
      expect(aria2).toContain("  out=movie.mp4");
      expect(aria2).toContain("https://example.com/files/archive.zip");
      expect(aria2).toContain("  out=archive.zip");
    });
  });

  describe("Format Detection", () => {
    it("detects IDM .ef2 format", () => {
      const ef2 = `<\r\nhttps://example.com/test.zip\r\nfile=test.zip\r\nfilepath=C:\\Downloads\r\n>`;
      expect(detectImportFormat(ef2)).toBe("ef2");
    });

    it("detects JDownloader .crawljob format", () => {
      const jdownloader = `text=https://example.com/file.mkv\r\ndownloadFolder=/downloads\r\npackageName=Movies`;
      expect(detectImportFormat(jdownloader)).toBe("jdownloader");
    });

    it("detects Grabit JSON format", () => {
      const json = JSON.stringify({ version: "1.0.0", downloads: [{ url: "https://example.com" }] });
      expect(detectImportFormat(json)).toBe("json");
    });

    it("detects CSV format", () => {
      const csv = "URL,Filename,Category\nhttps://example.com/1.pdf,doc.pdf,documents";
      expect(detectImportFormat(csv)).toBe("csv");
    });

    it("falls back to text list format", () => {
      const plain = "https://example.com/video1.mp4\nhttps://example.com/video2.mp4";
      expect(detectImportFormat(plain)).toBe("text");
    });
  });

  describe("Import Parsing", () => {
    it("parses IDM .ef2 content accurately", () => {
      const content = `<\r\nhttps://cdn.example.org/setup.exe\r\nfile=setup.exe\r\nfilepath=D:\\Games\r\n>\r\n<\r\nhttps://cdn.example.org/patch.zip\r\nfile=patch.zip\r\n>`;
      const items = parseImportContent(content, "ef2");
      expect(items).toHaveLength(2);
      expect(items[0].url).toBe("https://cdn.example.org/setup.exe");
      expect(items[0].filename).toBe("setup.exe");
      expect(items[0].destinationDir).toBe("D:\\Games");
      expect(items[1].url).toBe("https://cdn.example.org/patch.zip");
      expect(items[1].filename).toBe("patch.zip");
    });

    it("parses JDownloader .crawljob content", () => {
      const content = `
text=https://downloads.example.com/distro.iso
downloadFolder=/home/user/Downloads
packageName=Linux
`;
      const items = parseImportContent(content, "jdownloader");
      expect(items).toHaveLength(1);
      expect(items[0].url).toBe("https://downloads.example.com/distro.iso");
      expect(items[0].filename).toBe("distro.iso");
      expect(items[0].destinationDir).toBe("/home/user/Downloads");
    });

    it("parses CSV content with quotes", () => {
      const csv = `URL,Filename,Category
https://site.org/doc.pdf,"My Document.pdf",documents
https://site.org/music.flac,Song.flac,audio`;
      const items = parseImportContent(csv, "csv");
      expect(items).toHaveLength(2);
      expect(items[0].url).toBe("https://site.org/doc.pdf");
      expect(items[0].filename).toBe("My Document.pdf");
      expect(items[1].url).toBe("https://site.org/music.flac");
    });

    it("parses plain text list with comments and blank lines", () => {
      const text = `
# List of downloads
https://mirror.org/file1.tar.gz

https://mirror.org/file2.tar.gz  # secondary mirror
`;
      const items = parseImportContent(text, "text");
      expect(items).toHaveLength(2);
      expect(items[0].url).toBe("https://mirror.org/file1.tar.gz");
      expect(items[0].filename).toBe("file1.tar.gz");
      expect(items[1].url).toBe("https://mirror.org/file2.tar.gz");
    });
  });
});
