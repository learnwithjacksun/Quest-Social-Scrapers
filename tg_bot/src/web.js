import { InlineKeyboard, InputFile } from "grammy";
import { ApiError, downloadUrlToFile, imageSearch, newsSearch, placesSearch, videoSearch, webSearch } from "./api.js";
import { classifyLink, isSupported } from "./links.js";
import { getQuery, putQuery, putResults } from "./pending.js";
import { escapeHtml, say } from "./persona.js";
import { compact, friendlyError, keepTyping, safeDelete, safeEdit } from "./tg.js";

/**
 * The open web through the gateway's search engines (DuckDuckGo first, Yandex as backup):
 * web pages, pictures, news, videos and places. No AI needed. Results come a few at a time;
 * ➡️ More shows the rest of the page, then asks the engine for the next one.
 */

export const KINDS = ["web", "images", "news", "videos", "places"];
const PER_MESSAGE = { web: 10, images: 10, news: 8, videos: 8, places: 8 };
const ICON = { web: "🌐", images: "🖼", news: "📰", videos: "🎬", places: "📍" };
const IMAGE_MAX_BYTES = 10 * 1024 * 1024; // Telegram's photo limit
const IMAGE_TIMEOUT_MS = 12_000;

const cut = (s, n) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const a = (href, text) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
const host = (link) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};
/** A result the bot can download itself (a TikTok, YouTube… post), so it gets a ⬇️ button. */
const downloadable = (link) => isSupported(link) && classifyLink(link)?.type !== "profile";

/** One engine call for a page of results: { engine, items, hasNext, answer? }. */
async function fetchPage(kind, query, page, point) {
  if (kind === "web") {
    const r = await webSearch(query, page);
    return { engine: r.engine, items: r.results, hasNext: r.hasNext, answer: page === 1 ? r.answer : null };
  }
  if (kind === "images") {
    const r = await imageSearch(query, page);
    return { engine: r.engine, items: r.images, hasNext: r.hasNext };
  }
  if (kind === "news") {
    const r = await newsSearch(query, page);
    return { engine: r.engine, items: r.articles, hasNext: r.hasNext };
  }
  if (kind === "videos") {
    const r = await videoSearch(query, page);
    return { engine: r.engine, items: r.videos, hasNext: r.hasNext };
  }
  const r = await placesSearch({ query, latitude: point?.lat ?? null, longitude: point?.lng ?? null });
  return { engine: r.engine, items: r.places, hasNext: false };
}

// ---- formatting (HTML) ------------------------------------------------------------------------

function webLine(r, n) {
  const about = [r.domain ?? host(r.link), r.description ? cut(r.description, 140) : null].filter(Boolean).join(" · ");
  return `${n}. ${a(r.link, cut(r.title, 90))}${about ? `\n${escapeHtml(about)}` : ""}`;
}

function newsLine(r, n) {
  const meta = [r.source, r.ago].filter(Boolean).join(" · ");
  return `${n}. ${a(r.link, cut(r.title, 110))}${meta ? `\n<i>${escapeHtml(meta)}</i>` : ""}${r.excerpt ? `\n${escapeHtml(cut(r.excerpt, 140))}` : ""}`;
}

function videoLine(r, n) {
  const meta = [r.by, r.duration, r.views ? `${compact.format(r.views)} views` : null].filter(Boolean).join(" · ");
  return `${n}. ${a(r.link, cut(r.title, 90))}${meta ? `\n${escapeHtml(meta)}` : ""}`;
}

export function mapLink(p) {
  if (p.lat != null && p.lng != null) return `https://maps.google.com/?q=${p.lat},${p.lng}`;
  return `https://maps.google.com/?q=${encodeURIComponent([p.name, p.address].filter(Boolean).join(", "))}`;
}

function placeLine(p, n) {
  const stars = p.rating != null ? `★ ${p.rating}${p.reviews ? ` (${compact.format(p.reviews)})` : ""}` : null;
  const open = p.openNow === true ? "open now" : p.openNow === false ? "closed now" : null;
  const top = [stars, p.category, open].filter(Boolean).join(" · ");
  const lines = [
    `${n}. <b>${escapeHtml(cut(p.name, 70))}</b>${top ? ` · ${escapeHtml(top)}` : ""}`,
    p.address ? escapeHtml(cut(p.address, 120)) : null,
    [p.phone ? `📞 ${escapeHtml(p.phone)}` : null, a(mapLink(p), "🗺 Map"), p.website ? a(p.website, "🔗 Site") : null].filter(Boolean).join("  "),
  ];
  return lines.filter(Boolean).join("\n");
}

const LINE = { web: webLine, news: newsLine, videos: videoLine, places: placeLine };

/** The answer DuckDuckGo shows above the results, when there is one. */
function quickAnswer(answer) {
  if (!answer?.text) return null;
  const source = answer.source ? ` (${answer.link ? a(answer.link, answer.source) : escapeHtml(answer.source)})` : "";
  return `💡 ${escapeHtml(cut(answer.text, 450))}${source}`;
}

// ---- running a search -------------------------------------------------------------------------

/**
 * Runs a search (or shows the next slice of one): edits the status message into the list, or
 * for pictures sends an album and a list of sources. state: { kind, query, page, offset, items,
 * hasNext, engine, point? } from an earlier run, for ➡️ More.
 */
export async function runWebSearch(api, { chatId, userId, kind, query, point = null, state = null }) {
  const status = await api.sendMessage(chatId, say.webSearching(kind, query));
  const stopTyping = keepTyping(api, chatId, kind === "images" ? "upload_photo" : "typing");
  try {
    let s = state;
    let answer = null;
    const per = PER_MESSAGE[kind];
    if (!s || s.offset >= s.items.length) {
      const page = s ? s.page + 1 : 1;
      if (s && !s.hasNext) return void (await safeEdit(api, chatId, status.message_id, say.noMore()));
      const got = await fetchPage(kind, query, page, point ?? s?.point);
      // a later page can bring the same links again: keep only new ones
      const seen = new Set(s?.seen ?? []);
      const items = got.items.filter((it) => {
        const key = it.link ?? it.image ?? it.name;
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      s = { kind, query, page, offset: 0, shown: s?.shown ?? 0, items, hasNext: got.hasNext, engine: got.engine, point: point ?? s?.point ?? null, seen: [...seen].slice(-500) };
      answer = got.answer ?? null;
      if (!items.length) {
        return void (await safeEdit(api, chatId, status.message_id, state ? say.noMore() : say.webNothing(kind, query)));
      }
    }
    const slice = s.items.slice(s.offset, s.offset + per);
    // numbers keep counting across ➡️ More
    const start = (s.shown ?? 0) + 1;
    s = { ...s, offset: s.offset + slice.length, shown: (s.shown ?? 0) + slice.length };
    const more = s.offset < s.items.length || s.hasNext;
    const moreId = more ? putQuery({ userId, web: s }) : null;

    if (kind === "images") {
      await sendImages(api, { chatId, statusId: status.message_id, query, slice, start, engine: s.engine, moreId });
      return;
    }

    const kb = new InlineKeyboard();
    // ⬇️ n for results the bot can download (YouTube, TikTok… links)
    const grab = slice.map((r, i) => ({ r, n: start + i })).filter(({ r }) => kind !== "places" && downloadable(r.link));
    if (grab.length) {
      const resultsId = putResults({ userId, urls: grab.map(({ r }) => r.link) });
      grab.forEach(({ n }, i) => {
        kb.text(`⬇️ ${n}`, `d:${resultsId}:${i}`);
        if (i % 4 === 3) kb.row();
      });
      kb.row();
    }
    if (moreId) kb.text(say.moreButton, `wm:${moreId}`);

    const heading = [
      s.engine === "yandex" ? say.viaYandex() : null,
      say.webResults(kind, query, Boolean(grab.length)),
      quickAnswer(answer),
    ]
      .filter(Boolean)
      .join("\n\n");
    const text = `${heading}\n\n${slice.map((r, i) => LINE[kind](r, start + i)).join("\n\n")}`;
    await safeEdit(api, chatId, status.message_id, text.slice(0, 4096), {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(kb.inline_keyboard.flat().length ? { reply_markup: kb } : {}),
    });
  } catch (err) {
    if (!(err instanceof ApiError)) console.error(`${kind} search failed:`, err);
    await safeEdit(api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
  } finally {
    stopTyping();
  }
}

/** Downloads one picture: the full image, else its thumbnail. Returns the file or null. */
async function fetchImage(img, i) {
  for (const url of [img.image, img.thumbnail].filter(Boolean)) {
    try {
      const file = await downloadUrlToFile({ url, maxBytes: IMAGE_MAX_BYTES, fallbackName: `image-${i}.jpg`, timeoutMs: IMAGE_TIMEOUT_MS, accept: /^image\//i });
      if (file.bytes > 0) return { ...file, img };
      await file.cleanup();
    } catch {
      // that link didn't load: try the thumbnail
    }
  }
  return null;
}

async function sendImages(api, { chatId, statusId, query, slice, start, engine, moreId }) {
  const files = (await Promise.all(slice.map((img, i) => fetchImage(img, start + i)))).filter(Boolean);
  try {
    const caption = `${engine === "yandex" ? `${say.viaYandex()}\n` : ""}🖼 "${query}"`;
    if (files.length) {
      const group = files.map((f, i) => ({ type: "photo", media: new InputFile(f.path, f.name), ...(i === 0 ? { caption } : {}) }));
      try {
        await api.sendMediaGroup(chatId, group);
      } catch (err) {
        if (err?.error_code !== 400 && err?.error_code !== 413) throw err;
        // one picture spoiled the album: send the good ones one by one
        for (const f of files) await api.sendPhoto(chatId, new InputFile(f.path, f.name)).catch(() => {});
      }
    }
    const sources = slice
      .map((img, i) => (img.link ? `${start + i}. ${a(img.link, cut(img.title || host(img.link) || img.link, 60))}` : null))
      .filter(Boolean);
    const text = files.length ? say.imageSources(sources.join("\n")) : say.imagesFailed(sources.join("\n"));
    const kb = moreId ? new InlineKeyboard().text(say.moreButton, `wm:${moreId}`) : undefined;
    await api.sendMessage(chatId, text.slice(0, 4096), { parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(kb ? { reply_markup: kb } : {}) });
    await safeDelete(api, chatId, statusId);
  } finally {
    await Promise.all(files.map((f) => f.cleanup()));
  }
}

// ---- places near the person -------------------------------------------------------------------

/** Where each person last shared their location, and what they were looking for. Kept 15 minutes. */
const NEAR_TTL_MS = 15 * 60 * 1000;
const points = new Map(); // userId -> { lat, lng, at }
const waiting = new Map(); // userId -> { query, at }

const fresh = (x) => x && Date.now() - x.at < NEAR_TTL_MS;

/** Quick picks after someone shares a location without saying what they want. */
export const NEARBY = [
  ["food", "🍽 Food", "restaurants"],
  ["coffee", "☕ Coffee", "cafes"],
  ["pharmacy", "💊 Pharmacy", "pharmacy"],
  ["atm", "🏧 ATM", "atm"],
  ["fuel", "⛽ Fuel", "petrol station"],
  ["hotel", "🏨 Hotels", "hotels"],
];

/** "pizza near me": with a recent location, search at once; else ask for it (button). */
export async function placesNearMe(api, { chatId, chatType, userId, query }) {
  const point = points.get(userId);
  if (fresh(point)) return runWebSearch(api, { chatId, userId, kind: "places", query, point });
  if (chatType !== "private") return api.sendMessage(chatId, say.locationPrivate());
  waiting.set(userId, { query, at: Date.now() });
  return api.sendMessage(chatId, say.needLocation(query), {
    reply_markup: { keyboard: [[{ text: say.locationButton, request_location: true }]], resize_keyboard: true, one_time_keyboard: true },
  });
}

/** A shared location: runs the waiting "near me" search, or asks what they're after. */
export async function handleLocation(api, { chatId, userId, latitude, longitude }) {
  const point = { lat: latitude, lng: longitude, at: Date.now() };
  points.set(userId, point);
  const wanted = waiting.get(userId);
  waiting.delete(userId);
  const ack = await api.sendMessage(chatId, say.gotLocation(), { reply_markup: { remove_keyboard: true } });
  await safeDelete(api, chatId, ack.message_id);
  if (fresh(wanted)) return runWebSearch(api, { chatId, userId, kind: "places", query: wanted.query, point });
  const kb = new InlineKeyboard();
  NEARBY.forEach(([key, label], i) => {
    kb.text(label, `np:${key}`);
    if (i % 3 === 2) kb.row();
  });
  return api.sendMessage(chatId, say.locationWhat(), { reply_markup: kb });
}

/** Registers the commands and buttons. */
export function registerWeb(bot, { background }) {
  const command = (names, kind) =>
    bot.command(names, background(async (ctx) => {
      const query = (ctx.match ?? "").trim().slice(0, 200);
      if (!query) return void (await ctx.reply(say.webUsage(kind)));
      if (kind === "places" && /^(?:near me|nearby|around me|around here|here)$/i.test(query)) {
        return void (await handleLocationAsk(ctx));
      }
      const nearMe = kind === "places" && /\s+(?:near me|nearby|around me|around here)$/i.test(query);
      const q = query.replace(/\s+(?:near me|nearby|around me|around here)$/i, "");
      if (nearMe) return void (await placesNearMe(ctx.api, { chatId: ctx.chat.id, chatType: ctx.chat.type, userId: ctx.from.id, query: q }));
      await runWebSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, kind, query: q });
    }));

  // "/places near me" with nothing else: just ask for the location
  async function handleLocationAsk(ctx) {
    const point = points.get(ctx.from.id);
    if (fresh(point)) return handleLocation(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, latitude: point.lat, longitude: point.lng });
    if (ctx.chat.type !== "private") return ctx.reply(say.locationPrivate());
    return ctx.reply(say.needLocation(null), {
      reply_markup: { keyboard: [[{ text: say.locationButton, request_location: true }]], resize_keyboard: true, one_time_keyboard: true },
    });
  }

  command("web", "web");
  command(["img", "images", "pics"], "images");
  command("news", "news");
  command(["video", "videos"], "videos");
  command(["places", "near"], "places");

  // ➡️ More
  bot.callbackQuery(/^wm:([\w-]+)$/, background(async (ctx) => {
    const q = getQuery(ctx.match[1]);
    if (!q?.web) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (q.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    // the button goes: it was used (the new message carries the next one)
    await ctx.editMessageReplyMarkup(withoutMore(ctx.callbackQuery.message?.reply_markup)).catch(() => {});
    await runWebSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, kind: q.web.kind, query: q.web.query, state: q.web });
  }));

  // quick picks after a shared location: np:<kind>
  bot.callbackQuery(/^np:(\w+)$/, background(async (ctx) => {
    const pick = NEARBY.find(([key]) => key === ctx.match[1]);
    const point = points.get(ctx.from.id);
    if (!pick || !fresh(point)) return void (await ctx.answerCallbackQuery({ text: say.locationOld() }));
    await ctx.answerCallbackQuery();
    await runWebSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, kind: "places", query: pick[2], point });
  }));

  bot.on("message:location", background(async (ctx) => {
    if (ctx.chat.type !== "private") return;
    const { latitude, longitude } = ctx.message.location;
    await handleLocation(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, latitude, longitude });
  }));
}

/** The message's keyboard without its ➡️ More button (or none when nothing else is left). */
function withoutMore(markup) {
  const rows = (markup?.inline_keyboard ?? []).map((row) => row.filter((b) => !String(b.callback_data ?? "").startsWith("wm:"))).filter((row) => row.length);
  return rows.length ? { reply_markup: { inline_keyboard: rows } } : undefined;
}
