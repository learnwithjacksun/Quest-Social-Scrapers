import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { config } from "./config.js";

/** Client for the scraper API gateway (api/). */

const LOOKUP_TIMEOUT_MS = 120_000; // a scrape through a proxy can take a while
const DOWNLOAD_TIMEOUT_MS = 15 * 60_000;

export class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** The file is larger than Telegram takes. */
export class TooBigError extends Error {
  constructor(bytes) {
    super("File too big for Telegram");
    this.bytes = bytes;
  }
}

const headers = () => ({ "X-API-Key": config.apiKey, "User-Agent": "tg-bot" });

/** A gateway path ("/v1/download/...") as a full link. */
export const absolute = (path) => (/^https?:\/\//i.test(path) ? path : `${config.apiUrl}${path}`);

async function fail(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    // not JSON: Cloudflare in front of the gateway swaps its 502/503/504 bodies for a bare "error code: 502"
    if (res.status >= 500) return new ApiError(res.status === 504 ? "upstream_timeout" : "platform_down", `The API answered ${res.status} without details`, res.status);
  }
  const err = body?.error;
  return new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? `The API answered ${res.status}`, res.status);
}

async function getJson(path, params) {
  const url = new URL(`${config.apiUrl}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) throw await fail(res);
  return res.json();
}

function networkError(err) {
  if (err?.name === "TimeoutError") return new ApiError("upstream_timeout", "The API took too long to answer");
  return new ApiError("network", `Could not reach the API: ${err?.message ?? err}`);
}

/** Every file of a post, with qualities and signed links. */
export const getMedia = (link) => getJson("/v1/media", { url: link });

/** The unified post: its full text (caption) and title. */
export const getPost = (link) => getJson("/v1/posts", { url: link });

/** A creator's profile from a profile link. */
export const getProfile = (link) => getJson("/v1/profiles", { url: link });

/** A username on every platform: [{ platform, ok, data | error }]. */
export async function findProfiles(username) {
  const body = await getJson("/v1/profiles", { platform: "all", user: username });
  return body.results ?? [{ platform: body.platform, ok: true, data: body }];
}

/** A creator's latest posts (unified Post list). target: { url } or { platform, user }. */
export async function getUserPosts(target, limit = 8) {
  const body = await getJson("/v1/users/posts", target.url ? { url: target.url } : { platform: target.platform, user: target.user });
  return (body.items ?? []).filter((p) => p.url).slice(0, limit);
}

/** The first page of a post's comments, as plain texts. */
export async function getCommentTexts(link) {
  const body = await getJson("/v1/posts/comments", { url: link });
  return (body.items ?? []).map((c) => c.text).filter((t) => typeof t === "string" && t.trim());
}

// ---- search -----------------------------------------------------------------------------------

/**
 * TikTok refuses keyword video search from the deployed scraper (it needs residential exits,
 * TIKTOK_PROXY), but hashtag videos, people search, trending and profiles still answer. So when
 * keyword search fails or comes back empty, TikTok is searched by hashtag instead:
 * "funny cats" -> #funnycats, then the longest word (#funny). Same trick as Rello's hashtag tab.
 */

/** A raw TikTok video (from /v1/tiktok/hashtags/videos) in the unified Post shape the bot lists. */
function tiktokVideoPost(v) {
  if (!v?.link) return null;
  return {
    platform: "tiktok",
    url: v.link,
    title: null,
    text: v.description ?? null,
    author: { username: v.author?.username ?? null },
    stats: { views: v.stats?.play_count ?? null, likes: v.stats?.like_count ?? null },
  };
}

const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "some", "videos", "video", "about"]);

/** Hashtags to try for a query: its own #tags, else the words joined, then the longest word. */
export function hashtagsFor(query) {
  const own = [...String(query).matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase());
  if (own.length) return [...new Set(own)].slice(0, 3);
  const words = String(query)
    .toLowerCase()
    .normalize("NFKC")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}_]/gu, ""))
    .filter(Boolean);
  const joined = words.join("");
  const longest = words.filter((w) => w.length >= 3 && !STOP.has(w)).sort((a, b) => b.length - a.length)[0];
  return [...new Set([joined, longest].filter((t) => t && t.length >= 2 && t.length <= 60))];
}

/** TikTok videos for a query via hashtags. Returns { posts, tag } (posts may be empty). */
export async function tiktokByHashtag(query, limit = 8) {
  for (const tag of hashtagsFor(query)) {
    try {
      const body = await getJson("/v1/tiktok/hashtags/videos", { hashtag: tag });
      const posts = (body.videos ?? []).map(tiktokVideoPost).filter(Boolean).slice(0, limit);
      if (posts.length) return { posts, tag };
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") throw err;
      // that tag doesn't exist or failed: try the next
    }
  }
  return { posts: [], tag: null };
}

/** Takes turns between lists so one platform doesn't crowd out the rest. */
function interleave(lists, limit) {
  const posts = [];
  for (let i = 0; posts.length < limit && lists.some((l) => i < l.length); i++) {
    for (const list of lists) if (list[i]?.url && posts.length < limit) posts.push(list[i]);
  }
  return posts;
}

/**
 * Posts matching a keyword. platform: one, "all", or a comma list ("youtube,instagram,threads").
 * Returns up to `limit` posts; `posts.viaHashtag` is set when TikTok was searched by hashtag.
 * Throws ApiError when nothing could be searched.
 */
export async function searchPosts(platform, query, limit = 8) {
  if (platform === "tiktok") {
    let posts = [];
    let failure = null;
    try {
      posts = await searchUnified("tiktok", query, limit);
    } catch (err) {
      if (!(err instanceof ApiError) || err.code === "unauthorized") throw err;
      failure = err;
    }
    if (posts.length) return posts;
    const byTag = await tiktokByHashtag(query, limit);
    if (byTag.posts.length) return Object.assign(byTag.posts, { viaHashtag: byTag.tag });
    if (failure) throw failure;
    return [];
  }

  const body = await getJson("/v1/search", { platform, q: query });
  const results = body.results ?? [{ platform, ok: true, data: body }];
  const lists = results.filter((r) => r.ok).map((r) => r.data?.items ?? []);
  // TikTok was asked but refused: its hashtag videos stand in
  let viaHashtag = null;
  const tiktokFailed = results.some((r) => r.platform === "tiktok" && !r.ok);
  if (tiktokFailed) {
    const byTag = await tiktokByHashtag(query, limit).catch(() => ({ posts: [], tag: null }));
    if (byTag.posts.length) {
      lists.unshift(byTag.posts);
      viaHashtag = byTag.tag;
    }
  }
  if (!lists.length) {
    const first = results.find((r) => r.error)?.error;
    if (first) throw new ApiError(first.code, first.message);
  }
  const posts = interleave(lists, limit);
  return viaHashtag ? Object.assign(posts, { viaHashtag }) : posts;
}

async function searchUnified(platform, query, limit) {
  const body = await getJson("/v1/search", { platform, q: query });
  return interleave([body.items ?? []], limit);
}

// ---- the web: DuckDuckGo first, Yandex when DuckDuckGo can't answer ------------------------------

/** Answers that mean "this engine can't search right now" (so the other one is asked). */
const ENGINE_TROUBLE = new Set(["platform_blocked", "platform_down", "upstream_error", "upstream_timeout", "scraper_unavailable", "rate_limited", "not_found"]);

/** Asks DuckDuckGo, then (when it's blocked or down, and there is one) Yandex. Returns { engine, body }. */
async function askEngines(ddgPath, yandexPath, params) {
  try {
    return { engine: "duckduckgo", body: await getJson(`/v1/duckduckgo${ddgPath}`, params) };
  } catch (err) {
    if (!yandexPath || !(err instanceof ApiError) || !ENGINE_TROUBLE.has(err.code)) throw err;
    console.warn(`DuckDuckGo ${ddgPath} failed (${err.code}); asking Yandex`);
    try {
      return { engine: "yandex", body: await getJson(`/v1/yandex${yandexPath}`, params) };
    } catch {
      throw err; // report DuckDuckGo's problem
    }
  }
}

const hasNext = (body) => Boolean(body?.next ?? body?.pagination?.has_next);
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
/** A link given as a string or as { link }. */
const linkOf = (v) => (typeof v === "string" ? str(v) : typeof v?.link === "string" ? str(v.link) : null);

/** Web results: { engine, results: [{ title, link, domain, description }], answer: { text, source, link } | null, hasNext }. */
export async function webSearch(query, page = 1) {
  const { engine, body } = await askEngines("/search", "/search", { query, page });
  const results = (body.results ?? [])
    .filter((r) => r?.link)
    .map((r) => ({ title: str(r.title) ?? r.link, link: r.link, domain: str(r.domain), description: str(r.description) }));
  let answer = null;
  const ai = body.ai_answer;
  const panel = body.knowledge_panel;
  if (str(ai?.text)) answer = { text: ai.text.trim(), source: str(ai.sources?.[0]?.site) ?? str(ai.sources?.[0]?.title), link: ai.sources?.[0]?.link ?? null };
  else if (str(panel?.description)) answer = { text: panel.description.trim(), source: str(panel.source), link: panel.source_link ?? null };
  return { engine, results, answer, hasNext: hasNext(body) };
}

/** Images: { engine, images: [{ title, image, thumbnail, link }], hasNext }. link: the page it's on. */
export async function imageSearch(query, page = 1) {
  const { engine, body } = await askEngines("/images/search", "/images/search", { query, page });
  const images = (body.images ?? [])
    .filter((i) => i?.image || i?.thumbnail)
    // (a string has a .link() method of its own: check the type, don't just reach for .link)
    .map((i) => ({ title: str(i.title), image: str(i.image), thumbnail: linkOf(i.thumbnail), link: str(i.link) ?? linkOf(i.source) }));
  return { engine, images, hasNext: hasNext(body) };
}

/** News (DuckDuckGo only): { articles: [{ title, link, source, ago, excerpt }], hasNext }. */
export async function newsSearch(query, page = 1) {
  const body = await getJson("/v1/duckduckgo/news/search", { query, page });
  const articles = (body.articles ?? [])
    .filter((a) => a?.link)
    .map((a) => ({ title: str(a.title) ?? a.link, link: a.link, source: str(a.source), ago: str(a.published_ago), excerpt: str(a.excerpt) }));
  return { engine: "duckduckgo", articles, hasNext: hasNext(body) };
}

/** Videos from the whole web: { engine, videos: [{ title, link, by, duration, views }], hasNext }. */
export async function videoSearch(query, page = 1) {
  const { engine, body } = await askEngines("/videos/search", "/videos/search", { query, page });
  const videos = (body.videos ?? [])
    .filter((v) => v?.link)
    .map((v) => ({
      title: str(v.title) ?? v.link,
      link: v.link,
      by: str(v.uploader) ?? str(v.channel?.name) ?? str(v.channel) ?? str(v.publisher) ?? str(v.host?.name) ?? str(v.domain),
      duration: str(v.duration) ?? (v.duration_seconds ? clock(v.duration_seconds) : null),
      views: typeof v.views === "number" ? v.views : null,
    }));
  return { engine, videos, hasNext: hasNext(body) };
}

const clock = (s) => {
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/** Places (DuckDuckGo): near a point (latitude + longitude) or a named place in the query. */
export async function placesSearch({ query, latitude = null, longitude = null }) {
  const params = { query, ...(latitude != null && longitude != null ? { latitude, longitude } : {}) };
  const body = await getJson("/v1/duckduckgo/places/search", params);
  const places = (body.places ?? [])
    .filter((p) => p?.name)
    .map((p) => ({
      name: p.name,
      rating: typeof p.rating === "number" ? p.rating : null,
      reviews: typeof p.review_count === "number" ? p.review_count : null,
      category: str(p.category),
      address: str(p.address) ?? str(p.full_address),
      phone: str(p.display_phone) ?? str(p.phone),
      website: str(p.website),
      openNow: typeof p.hours?.is_open_now === "boolean" ? p.hours.is_open_now : null,
      lat: p.coordinates?.latitude ?? p.latitude ?? null,
      lng: p.coordinates?.longitude ?? p.longitude ?? null,
      link: str(p.link),
    }));
  return { engine: "duckduckgo", places };
}

function fileNameFrom(res, fallback) {
  const cd = res.headers.get("content-disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) return decodeURIComponent(star[1]);
  const plain = /filename="?([^";]+)"?/i.exec(cd);
  return plain ? plain[1] : fallback;
}

/**
 * Downloads one item from the gateway to a temp file. Throws TooBigError past maxBytes.
 * Returns { path, name, bytes, cleanup }. Call cleanup() when done, also after an error.
 */
export async function downloadToFile({ link, item, quality, format, maxBytes, fallbackName }) {
  const url = new URL(`${config.apiUrl}/v1/download`);
  url.searchParams.set("url", link);
  url.searchParams.set("item", String(item));
  if (quality) url.searchParams.set("quality", quality);
  if (format) url.searchParams.set("format", format);

  let res;
  try {
    res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok) throw await fail(res);
  return saveResponse(res, maxBytes, fallbackName);
}

/**
 * Downloads a plain file link (a backup source's stream, a picture) to a temp file, like downloadToFile.
 * accept: a pattern the content-type must match (e.g. /^image\//), else it's refused.
 */
export async function downloadUrlToFile({ url, maxBytes, fallbackName, timeoutMs = DOWNLOAD_TIMEOUT_MS, accept = null }) {
  let res;
  try {
    res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw networkError(err);
  }
  if (!res.ok || (accept && !accept.test(res.headers.get("content-type") ?? ""))) {
    await res.body?.cancel();
    throw new ApiError("download_failed", `The file link answered ${res.status} (${res.headers.get("content-type") ?? "no type"})`, res.status);
  }
  return saveResponse(res, maxBytes, fallbackName);
}

async function saveResponse(res, maxBytes, fallbackName) {
  const declared = Number(res.headers.get("content-length"));
  if (declared > maxBytes) {
    await res.body?.cancel();
    throw new TooBigError(declared);
  }

  const dir = await mkdtemp(join(tmpdir(), "tg-bot-"));
  const cleanup = () => rm(dir, { recursive: true, force: true }).catch(() => {});
  const name = fileNameFrom(res, fallbackName).replace(/[\\/:*?"<>|]/g, "_");
  const path = join(dir, name);

  let bytes = 0;
  const counter = new Transform({
    transform(chunk, _enc, done) {
      bytes += chunk.length;
      if (bytes > maxBytes) done(new TooBigError(bytes));
      else done(null, chunk);
    },
  });

  try {
    await pipeline(Readable.fromWeb(res.body), counter, createWriteStream(path));
  } catch (err) {
    await cleanup();
    if (err instanceof TooBigError) throw err;
    throw new ApiError("download_failed", `The download broke off: ${err?.message ?? err}`);
  }
  return { path, name, bytes, cleanup };
}
