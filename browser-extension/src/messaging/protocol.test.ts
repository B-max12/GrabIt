import { describe, expect, it } from "vitest";
import { isResponse, makeEnvelope, asError } from "./protocol";

describe("protocol", () => {
  it("builds envelopes with version, id, type, and auth context", () => {
    const env = makeEnvelope("download.request", { url: "https://x/f.zip" });
    expect(env.v).toBe(1);
    expect(env.id).toBeTruthy();
    expect(env.type).toBe("download.request");
    expect(env.auth).toEqual({ channel: "native-messaging" });
  });

  it("recognizes responses and normalizes errors", () => {
    expect(isResponse({ v: 1, id: "r", ok: true, type: "ping.response" })).toBe(true);
    expect(isResponse({ v: 1, id: "r", ok: "yes" })).toBe(false);
    expect(asError({ code: "INVALID_URL", message: "x" }).code).toBe("INVALID_URL");
    expect(asError(null).code).toBe("UNKNOWN_ERROR");
  });
});
