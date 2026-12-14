import type { Author, Media, Page, PlatformId, Post } from "./types.js";

/** Small coercions so a scraper's odd value never leaks a wrong type. */
export const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() !== "" ? v : typeof v === "number" ? String(v) : null;

export const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null;

export const bool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

export const arr = <T = any>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export const obj = (v: unknown): Record<string, any> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {};

/** "@NASA" -> "NASA". */
export const stripAt = (v: unknown): string | null => str(v)?.replace(/^@/, "") ?? null;

/** Percent-decodes when the value looks encoded; returns it unchanged if decoding fails. */
export function decodeSafe(v: string | null): string | null {
  if (!v || !/%[0-9A-Fa-f]{2}/.test(v)) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

/** "@GI%D4%BCMAR" -> "GIԼMAR": a handle without "@", percent-decoded (YouTube sends some encoded). */
export const handle = (v: unknown): string | null => decodeSafe(stripAt(v));

/** Entities given as strings or objects ({name}, {tag}, {text}, {username}). */
export function names(list: unknown, ...keys: string[]): string[] {
  const out: string[] = [];
  for (const item of arr(list)) {
    if (typeof item === "string") out.push(item.replace(/^[#@]/, ""));
    else {
      const o = obj(item);
      const hit = keys.map((k) => str(o[k])).find(Boolean);
      if (hit) out.push(hit.replace(/^[#@]/, ""));
    }
  }
  return [...new Set(out)];
}

/** #tags and @mentions out of free text, for platforms that don't list them. */
export const hashtagsIn = (text: string | null): string[] =>
  // "#earth#space" is two tags; "page#anchor" and "&#39;" are none.
  text
    ? [
        ...new Set(
          [...text.matchAll(/(?<![\p{L}\p{N}_&/])#[\p{L}\p{N}_#]+/gu)].flatMap((m) => m[0].split("#").filter(Boolean)),
        ),
      ]
    : [];

export const mentionsIn = (text: string | null): string[] =>
  text ? [...new Set([...text.matchAll(/(?:^|[^\w])@([\w.]{1,30}\w)/g)].map((m) => m[1]!))] : [];

export function author(fields: Partial<Author>): Author | null {
  const a: Author = {
    id: fields.id ?? null,
    username: fields.username ?? null,
    name: fields.name ?? null,
    avatar: fields.avatar ?? null,
    verified: fields.verified ?? null,
    url: fields.url ?? null,
  };
  return a.id || a.username ? a : null;
}

export function media(fields: Partial<Media> & { type: Media["type"] }): Media {
  return {
    type: fields.type,
    url: fields.url ?? null,
    thumbnail: fields.thumbnail ?? null,
    width: fields.width ?? null,
    height: fields.height ?? null,
    duration_seconds: fields.duration_seconds ?? null,
  };
}

export function postType(items: Media[]): Post["type"] {
  if (items.length > 1) return "carousel";
  const only = items[0];
  if (!only) return "text";
  return only.type === "image" ? "image" : "video";
}

export function emptyStats(): Post["stats"] {
  return { views: null, likes: null, comments: null, shares: null, reposts: null, quotes: null, saves: null };
}

export function page<T>(
  platform: PlatformId,
  items: T[],
  opts: { total?: unknown; next_cursor?: unknown; has_more?: unknown },
): Page<T> {
  const next = str(opts.next_cursor);
  return {
    platform,
    items,
    count: items.length,
    total: num(opts.total),
    next_cursor: next,
    has_more: typeof opts.has_more === "boolean" ? opts.has_more && next !== null : next !== null,
  };
}
