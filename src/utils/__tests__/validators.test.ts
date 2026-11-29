import { isValidHttpUrl, guessCategoryId, isMagnetUrl, isValidDownloadUrl, isScribdUrl } from "../validators";

describe("isValidHttpUrl", () => {
  it("accepts https", () => expect(isValidHttpUrl("https://example.org/file.zip")).toBe(true));
  it("accepts http", () => expect(isValidHttpUrl("http://example.org/file.zip")).toBe(true));
  it("rejects ftp", () => expect(isValidHttpUrl("ftp://example.org/file.zip")).toBe(false));
  it("rejects file", () => expect(isValidHttpUrl("file:///etc/passwd")).toBe(false));
  it("rejects garbage", () => expect(isValidHttpUrl("not a url")).toBe(false));
});

describe("isScribdUrl", () => {
  it("detects scribd document urls", () => {
    expect(isScribdUrl("https://www.scribd.com/document/123456/Sample-Book")).toBe(true);
    expect(isScribdUrl("https://scribd.com/doc/9876543/Research-Paper")).toBe(true);
    expect(isScribdUrl("https://www.scribd.com/presentation/555555/Slides")).toBe(true);
  });

  it("rejects non-scribd urls", () => {
    expect(isScribdUrl("https://example.com/document/123")).toBe(false);
    expect(isScribdUrl("https://youtube.com/watch?v=123")).toBe(false);
  });
});

describe("isMagnetUrl and isValidDownloadUrl", () => {
  it("accepts valid magnet uri", () => {
    const magnet = "magnet:?xt=urn:btih:c12fe1c06bba254a9dc9f519b335380dc1f74c26&dn=Ubuntu";
    expect(isMagnetUrl(magnet)).toBe(true);
    expect(isValidDownloadUrl(magnet)).toBe(true);
  });

  it("identifies http as valid download url but not magnet", () => {
    expect(isMagnetUrl("https://example.com/file.iso")).toBe(false);
    expect(isValidDownloadUrl("https://example.com/file.iso")).toBe(true);
  });
});

describe("guessCategoryId", () => {
  it("detects video", () => expect(guessCategoryId("movie.mp4")).toBe("videos"));
  it("detects archives", () => expect(guessCategoryId("pack.tar.gz")).toBe("archives"));
  it("falls back to other", () => expect(guessCategoryId("data.xyz")).toBe("other"));
});

