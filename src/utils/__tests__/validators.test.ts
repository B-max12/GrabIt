import { isValidHttpUrl, guessCategoryId } from "../validators";

describe("isValidHttpUrl", () => {
  it("accepts https", () => expect(isValidHttpUrl("https://example.org/file.zip")).toBe(true));
  it("accepts http", () => expect(isValidHttpUrl("http://example.org/file.zip")).toBe(true));
  it("rejects ftp", () => expect(isValidHttpUrl("ftp://example.org/file.zip")).toBe(false));
  it("rejects file", () => expect(isValidHttpUrl("file:///etc/passwd")).toBe(false));
  it("rejects garbage", () => expect(isValidHttpUrl("not a url")).toBe(false));
});

describe("guessCategoryId", () => {
  it("detects video", () => expect(guessCategoryId("movie.mp4")).toBe("videos"));
  it("detects archives", () => expect(guessCategoryId("pack.tar.gz")).toBe("archives"));
  it("falls back to other", () => expect(guessCategoryId("data.xyz")).toBe("other"));
});
