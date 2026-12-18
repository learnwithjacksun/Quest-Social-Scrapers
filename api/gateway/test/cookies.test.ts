import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { countCookies, parseCookies } from "../src/downloads/cookies.js";

const FILE =
  "# Netscape HTTP Cookie File\n" +
  "# https://curl.haxx.se/rfc/cookie_spec.html\n" +
  "\n" +
  ".youtube.com\tTRUE\t/\tTRUE\t1832158225\t__Secure-3PSID\tSECRET-VALUE-1\n" +
  "#HttpOnly_.youtube.com\tTRUE\t/\tFALSE\t0\tSID\tSECRET-VALUE-2\n";
const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("cookies.txt settings", () => {
  it("counts cookie lines, HttpOnly ones included, and not comments", () => {
    expect(countCookies(FILE)).toBe(2);
    expect(countCookies("# Netscape HTTP Cookie File\n")).toBe(0);
    expect(countCookies("not a cookie file")).toBe(0);
  });

  it("takes the file's text as it is", () => {
    expect(parseCookies(FILE, "X")).toBe(FILE);
  });

  it("takes it as base64, plain or URL-safe, with line breaks a host may have added", () => {
    expect(parseCookies(b64(FILE), "X")).toBe(FILE);
    expect(parseCookies(b64(FILE).replace(/\+/g, "-").replace(/\//g, "_"), "X")).toBe(FILE);
    expect(parseCookies(b64(FILE).replace(/(.{60})/g, "$1\n"), "X")).toBe(FILE);
  });

  it("ignores quotes around the value, and Windows line endings in the file", () => {
    expect(parseCookies(`"${b64(FILE)}"`, "X")).toBe(FILE);
    expect(parseCookies(b64(FILE.replace(/\n/g, "\r\n")), "X")).toBe(FILE);
  });

  it("is nothing when empty", () => {
    expect(parseCookies(undefined, "X")).toBeUndefined();
    expect(parseCookies("   ", "X")).toBeUndefined();
    expect(parseCookies('""', "X")).toBeUndefined();
  });

  it("refuses anything else, without repeating the value", () => {
    for (const bad of ["hello world", b64("hello world"), "sk_live_abc123", '[{"name":"SID","value":"SECRET-VALUE-3"}]']) {
      let message = "";
      try {
        parseCookies(bad, "YOUTUBE_COOKIES");
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message, bad).toContain("YOUTUBE_COOKIES must be the text of a cookies.txt file");
      expect(message).not.toContain(bad);
    }
  });

  it("YOUTUBE_COOKIES goes into the downloads config, and a bad one stops the server from starting", () => {
    const base = { API_KEYS: "t:sk_t", NODE_ENV: "test" };
    expect(loadConfig({ ...base }).downloads.youtubeCookies).toBeUndefined();
    expect(loadConfig({ ...base, YOUTUBE_COOKIES: b64(FILE) }).downloads.youtubeCookies).toBe(FILE);
    expect(() => loadConfig({ ...base, YOUTUBE_COOKIES: "oops" })).toThrow("YOUTUBE_COOKIES must be");
  });
});
