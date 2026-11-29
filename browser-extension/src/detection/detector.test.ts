import { describe, expect, it } from "vitest";
import { detectResources, describeResource, hasFileExtension } from "./detector";

const page = "https://example.org/videos/page.html";

function dom(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("detector", () => {
  it("finds media elements, og tags, and file links — resolving relative URLs", () => {
    const result = detectResources(
      dom(`<html><head><title>My Videos</title>
        <meta property="og:video" content="https://cdn.example.org/v/clip.mp4">
        </head><body>
        <video src="../trailers/t1.webm"></video>
        <a href="/files/movie.mp4">Movie</a>
        <a href="/about">about</a>
        <a href="#top">top</a>
        <a href="/files/movie.mp4">duplicate</a>
        </body></html>`),
      page
    );
    const urls = result.resources.map((r) => r.url);
    expect(urls).toContain("https://example.org/trailers/t1.webm");
    expect(urls).toContain("https://example.org/files/movie.mp4");
    expect(urls).toContain("https://cdn.example.org/v/clip.mp4");
    expect(result.resources).toHaveLength(3); // no dupes, no non-media links
    expect(result.title).toBe("My Videos");
  });

  it("skips blob and data URLs and caps candidates", () => {
    const links = Array.from({ length: 20 }, (_, i) => `<a href="/f/file${i}.zip">f</a>`).join("");
    const result = detectResources(
      dom(`<html><body><video src="blob:https://x/y"></video>${links}</body></html>`),
      page
    );
    expect(result.resources.length).toBeLessThanOrEqual(12);
    expect(result.resources.some((r) => r.url.startsWith("blob:"))).toBe(false);
  });

  it("describeResource and hasFileExtension work correctly", () => {
    expect(describeResource("video", "mp4")).toBe("Video · MP4");
    expect(describeResource("audio", "flac")).toBe("Audio · FLAC");
    expect(hasFileExtension("https://x/a.zip")).toBe(true);
    expect(hasFileExtension("https://x/page")).toBe(false);
  });
});
