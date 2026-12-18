/**
 * A cookie line of a cookies.txt (Netscape format), tab-separated: domain, subdomains flag,
 * path, secure flag, expiry, name, value. "#HttpOnly_" in front of the domain marks HttpOnly ones.
 */
const COOKIE_LINE = /^[^\t\n]+\t(?:TRUE|FALSE)\t[^\t\n]*\t(?:TRUE|FALSE)\t-?\d+\t[^\t\n]+\t/gim;

/** How many cookies a cookies.txt holds. */
export const countCookies = (text: string): number => text.match(COOKIE_LINE)?.length ?? 0;

/**
 * Reads a cookies setting (YOUTUBE_COOKIES): the text of a cookies.txt file, or that text as
 * base64 (hosts' env var editors tend to mangle the tabs and line breaks a cookies.txt needs).
 * Returns the file's text, nothing when the setting is empty, and throws when it is neither.
 * The error never repeats the value: cookies are as good as a password.
 */
export function parseCookies(value: string | undefined, name: string): string | undefined {
  const raw = value?.trim().replace(/^(["'])([\s\S]*)\1$/, "$2").trim();
  if (!raw) return undefined;
  const decoded = /^[A-Za-z0-9+/_=\s-]+$/.test(raw) ? Buffer.from(raw.replace(/\s+/g, ""), "base64").toString("utf8") : "";
  const text = [raw, decoded].find((t) => countCookies(t) > 0);
  if (!text) throw new Error(`${name} must be the text of a cookies.txt file (Netscape format), or that file as base64.`);
  return `${text.replace(/\r\n?/g, "\n").trim()}\n`;
}
