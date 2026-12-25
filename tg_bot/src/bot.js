import { Bot, InlineKeyboard } from "grammy";
import { AiError, aiState, answerFromWeb, coolingDown, reply as aiReply, rewrite, transcribe, translate, usageToday, vibeCheck } from "./ai.js";
import { ApiError, downloadUrlToFile, findProfiles, getCommentTexts, getMedia, getPost, getProfile, getUserPosts, searchPosts, webSearch } from "./api.js";
import { buildCaption } from "./caption.js";
import { config } from "./config.js";
import { ffmpegState } from "./ffmpeg.js";
import { parseSearchIntent, parseWebIntent, platformFromWord } from "./intent.js";
import { classifyLink, findHandle, findLink } from "./links.js";
import {
  allowAi,
  clearHistory,
  getCaption,
  getHistory,
  getPostEntry,
  getQuery,
  getResults,
  peekPending,
  pushExchange,
  putCaption,
  putPending,
  putPost,
  putQuery,
  putResults,
  takePending,
  tryLock,
  unlock,
} from "./pending.js";
import { ADMIN_HELP, adminCommands, aiErrorLine, escapeHtml, help, LANGS, languageName, say, startAgain, startHello, STYLES, welcome } from "./persona.js";
import { schedulerState } from "./scheduler.js";
import { qualityOrder, sendAudioTrack, sendPost, shortLabel, sizeLabel } from "./send.js";
import { callName, DAILY_KINDS, getUser, touch, updateUser, userCount } from "./store.js";
import { compact, friendlyError, keepTyping, PLATFORM_TROUBLE, replyTo, safeDelete, safeEdit, sendLongText } from "./tg.js";
import { TooLongError, transcriptFor } from "./transcript.js";
import { placesNearMe, registerWeb, runWebSearch } from "./web.js";
import { backupEnabled, backupMedia, hasFfmpeg, youtubeId } from "./youtube.js";

const PLATFORM = { tiktok: "TikTok", youtube: "YouTube", instagram: "Instagram", threads: "Threads", twitter: "X" };
const PLATFORM_ICON = { tiktok: "🎵", youtube: "▶️", instagram: "📸", threads: "🧵", twitter: "𝕏" };
const SEARCHABLE = ["tiktok", "youtube", "instagram", "threads"];

/** "TikTok · @alice · 1 video" */
function describe(media) {
  const items = media.items ?? [];
  const count = (kind, word) => {
    const n = items.filter((it) => it.kind === kind).length;
    return n ? `${n} ${word}${n > 1 ? "s" : ""}` : null;
  };
  const parts = [count("video", "video"), count("image", "photo"), count("audio", "audio track")].filter(Boolean);
  return [PLATFORM[media.platform] ?? media.platform, media.post?.author ? `@${media.post.author}` : null, parts.join(", ")]
    .filter(Boolean)
    .join(" · ");
}

const hasVideo = (media) => (media.items ?? []).some((it) => it.kind === "video");
/** The post has a separate sound track the gateway can send as MP3 (TikTok, YouTube). */
const hasAudioTrack = (media) => Boolean(media.audio) && media.source !== "backup";

function choiceKeyboard(id, media) {
  const kb = new InlineKeyboard().text(hasVideo(media) ? say.justVideo : say.justMedia, `v:${id}`).text(say.withCaption, `c:${id}`);
  if (hasAudioTrack(media)) kb.row().text(say.audioButton, `a:${id}`);
  return kb;
}

const QUALITY_BUTTONS = 8;

/** The one video a quality can be picked for: a post that is a single video with several qualities. */
function pickableVideo(media) {
  const visual = (media.items ?? []).filter((it) => it.kind === "video" || it.kind === "image");
  const item = visual.length === 1 && visual[0].kind === "video" ? visual[0] : null;
  return item && (item.qualities ?? []).length > 1 ? item : null;
}

/** ⚡ Best that fits, then each quality ("1080p · H.265 · 10 MB"), highest first. Over the limit: "· 🔗 link". */
function qualityKeyboard(id, item) {
  const kb = new InlineKeyboard().text(say.bestFitButton, `ql:${id}:b`).row();
  const all = item.qualities ?? [];
  qualityOrder(item)
    .slice(0, QUALITY_BUTTONS)
    .forEach((q) => {
      const tooBig = typeof q.size_bytes === "number" && q.size_bytes > config.maxUploadBytes;
      const label = [shortLabel(q), sizeLabel(q) ?? "? MB"].join(" · ") + (tooBig ? " · 🔗 link" : "");
      kb.text(label, `ql:${id}:${all.indexOf(q)}`).row();
    });
  return kb.text(say.backButton, `qb:${id}`);
}

const logAiProblem = (err) => {
  if (!(err instanceof AiError)) console.error("AI failed:", err);
  else if (["bad_key", "model_not_found", "failed"].includes(err.code)) console.error(`AI ${err.code}: ${err.message}`);
};

// ---- download ---------------------------------------------------------------------------------

/** /v1/media, or for a YouTube link the scraper API can't handle, the RapidAPI backup. */
async function getMediaWithBackup(link) {
  try {
    return await getMedia(link);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code === "unauthorized" || !backupEnabled() || !youtubeId(link)) throw err;
    console.warn(`YouTube lookup failed at the gateway (${err.code}); trying the backup`);
    try {
      return await backupMedia(link);
    } catch (backupErr) {
      console.warn(`YouTube backup failed too (${backupErr.code ?? backupErr.message})`);
      throw err;
    }
  }
}

/** Looks a link up and offers the choice: just video, + caption, or audio. */
async function lookup(api, { chatId, userId, link, replyTo: to = null }) {
  if (!tryLock(userId)) {
    await api.sendMessage(chatId, say.busy());
    return;
  }
  let status;
  try {
    status = await api.sendMessage(chatId, say.lookingUp(), replyTo(to));
    const media = await getMediaWithBackup(link);
    if (!(media.items ?? []).length) {
      await safeEdit(api, chatId, status.message_id, say.nothingToDownload());
      return;
    }
    const id = putPending({ chatId, userId, link, media, requestMessageId: to });
    await safeEdit(api, chatId, status.message_id, say.choose(describe(media)), { reply_markup: choiceKeyboard(id, media) });
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("lookup failed:", err);
    const text = `⚠️ ${friendlyError(err)}`;
    if (status) await safeEdit(api, chatId, status.message_id, text);
    else await api.sendMessage(chatId, text).catch(() => {});
  } finally {
    unlock(userId);
  }
}

// ---- buttons under captions and videos --------------------------------------------------------

/** 📝 Transcript (needs Whisper) and 💬 Vibe check (needs any AI), for a stored post. */
function extrasRow(kb, postId, media) {
  if (!postId) return kb;
  if (aiState.whisper && hasVideo(media)) kb.text(say.transcriptButton, `x:${postId}:t`);
  if (aiState.enabled) kb.text(say.vibeButton, `x:${postId}:v`);
  return kb;
}

function extrasKeyboard(postId, media) {
  const kb = extrasRow(new InlineKeyboard(), postId, media);
  return kb.inline_keyboard.flat().length ? kb : null;
}

function captionKeyboard(id) {
  const caption = getCaption(id);
  const kb = new InlineKeyboard().text(say.rewriteButton, `m:${id}:r`).text(say.translateButton, `m:${id}:t`);
  const post = caption?.postId ? getPostEntry(caption.postId) : null;
  if (post && extrasKeyboard(caption.postId, post.media)) extrasRow(kb.row(), caption.postId, post.media);
  return kb;
}

function stylesKeyboard(id) {
  const kb = new InlineKeyboard();
  Object.entries(STYLES).forEach(([key, s], i) => {
    kb.text(s.label, `r:${id}:${key}`);
    if (i % 2 === 1) kb.row();
  });
  return kb.row().text(say.backButton, `m:${id}:b`);
}

/** The person's own Telegram language first, then the usual ones. */
function languageChoices(userLanguage) {
  const own = (userLanguage ?? "").split("-")[0].toLowerCase();
  const list = Object.entries(LANGS);
  if (own && !LANGS[own] && /^[a-z]{2,3}$/.test(own)) list.unshift([own, `⭐ ${languageName(own)}`]);
  else if (own && LANGS[own]) list.sort(([a], [b]) => (a === own ? -1 : b === own ? 1 : 0));
  return list;
}

function languagesKeyboard(id, userLanguage) {
  const kb = new InlineKeyboard();
  languageChoices(userLanguage).forEach(([code, label], i) => {
    kb.text(label, `t:${id}:${code}`);
    if (i % 3 === 2) kb.row();
  });
  return kb.row().text(say.backButton, `m:${id}:b`);
}

/** The name the AI gets for a language code ("fr" -> "French (Français)"). */
const languageForAi = (code) => `${languageName(code, "en")} (${languageName(code)})`;

// ---- results lists (search, a creator's posts) ------------------------------------------------

function resultLine(post, n) {
  const icon = PLATFORM_ICON[post.platform] ?? "•";
  const who = post.author?.username ? ` · @${post.author.username}` : "";
  const views = post.stats?.views ? ` · ${compact.format(post.stats.views)} views` : post.stats?.likes ? ` · ${compact.format(post.stats.likes)} likes` : "";
  const about = (post.title || post.text || "").replace(/\s+/g, " ").trim();
  const snippet = about.length > 90 ? `${about.slice(0, 89)}…` : about;
  return `${n}. ${icon} ${PLATFORM[post.platform] ?? post.platform}${who}${views}${snippet ? `\n    ${snippet}` : ""}`;
}

/** Edits the status message into a numbered list with a ⬇️ button per post. */
async function showResults(api, { chatId, statusId, userId, heading, posts }) {
  const id = putResults({ userId, urls: posts.map((p) => p.url) });
  const kb = new InlineKeyboard();
  posts.forEach((_, i) => {
    kb.text(`⬇️ ${i + 1}`, `d:${id}:${i}`);
    if (i % 4 === 3) kb.row();
  });
  const text = `${heading}\n\n${posts.map((p, i) => resultLine(p, i + 1)).join("\n\n")}`;
  await safeEdit(api, chatId, statusId, text, { reply_markup: kb, link_preview_options: { is_disabled: true } });
}

/** Runs a search. If one platform's search is down, says so and searches the rest. */
async function runSearch(api, { chatId, userId, query, platform }) {
  if (platform === "x" || platform === "twitter") {
    await api.sendMessage(chatId, say.searchX());
    return;
  }
  const label = platform === "all" ? null : (PLATFORM[platform] ?? platform);
  const status = await api.sendMessage(chatId, say.searching(query, label));
  const stopTyping = keepTyping(api, chatId, "typing");
  try {
    let posts;
    let heading = say.results(query);
    try {
      posts = await searchPosts(platform, query);
    } catch (err) {
      if (platform === "all" || !(err instanceof ApiError) || !PLATFORM_TROUBLE.has(err.code)) throw err;
      console.warn(`${platform} search failed (${err.code}); searching the other platforms`);
      posts = await searchPosts(SEARCHABLE.filter((p) => p !== platform).join(","), query);
      heading = `${say.searchFellBack(label)}\n${heading}`;
    }
    if (!posts.length) {
      await safeEdit(api, chatId, status.message_id, say.noResults(query));
      return;
    }
    if (posts.viaHashtag) heading = `${say.viaHashtag(posts.viaHashtag)}\n${heading}`;
    await showResults(api, { chatId, statusId: status.message_id, userId, heading, posts });
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("search failed:", err);
    await safeEdit(api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
  } finally {
    stopTyping();
  }
}

// ---- creators ---------------------------------------------------------------------------------

/** The creator card: avatar with name, handle, numbers, bio, and 📼 Latest posts. HTML. */
function profileCard(p) {
  const s = p.stats ?? {};
  const n = (v, word) => (typeof v === "number" ? `${compact.format(v)} ${word}` : null);
  const line1 = [n(s.followers, "followers"), n(s.following, "following")].filter(Boolean).join(" · ");
  const line2 = [n(s.likes, "likes"), n(s.posts, "posts"), n(s.views, "views")].filter(Boolean).join(" · ");
  const bio = (p.bio ?? "").trim();
  return [
    `<b>${escapeHtml(p.name || p.username || "?")}</b>${p.verified ? " ✔️" : ""}${p.private ? " 🔒" : ""}`,
    `${p.username ? `@${escapeHtml(p.username)} · ` : ""}${PLATFORM[p.platform] ?? p.platform}`,
    line1 ? `👥 ${line1}` : null,
    line2 ? `❤️ ${line2}` : null,
    bio ? `\n${escapeHtml(bio.length > 300 ? `${bio.slice(0, 299)}…` : bio)}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function sendProfileCard(api, { chatId, userId, profile, target }) {
  const id = putQuery({ userId, target, who: profile.username ? `@${profile.username}` : profile.name ?? "them" });
  const kb = new InlineKeyboard().text(say.latestButton, `lp:${id}`);
  if (profile.url) kb.url("Open ↗", profile.url);
  const caption = profileCard(profile);
  if (profile.avatar) {
    try {
      return await api.sendPhoto(chatId, profile.avatar, { caption, parse_mode: "HTML", reply_markup: kb });
    } catch {
      // the platform's avatar link didn't load for Telegram: text card instead
    }
  }
  return api.sendMessage(chatId, caption, { parse_mode: "HTML", reply_markup: kb, link_preview_options: { is_disabled: true } });
}

/** A profile link: the card. */
async function showProfile(api, { chatId, userId, link }) {
  const status = await api.sendMessage(chatId, say.profileLookup());
  try {
    const profile = await getProfile(link);
    await sendProfileCard(api, { chatId, userId, profile, target: { url: link } });
    await safeDelete(api, chatId, status.message_id);
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("profile failed:", err);
    await safeEdit(api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
  }
}

/** "@handle": looks on every platform; one hit shows the card, several ask which. */
async function findCreator(api, { chatId, userId, handle }) {
  const status = await api.sendMessage(chatId, say.profileLookup());
  const stopTyping = keepTyping(api, chatId, "typing");
  try {
    const found = (await findProfiles(handle)).filter((r) => r.ok && r.data);
    if (!found.length) {
      await safeEdit(api, chatId, status.message_id, say.profileNotFound(`@${handle}`));
      return;
    }
    if (found.length === 1) {
      const profile = found[0].data;
      await sendProfileCard(api, { chatId, userId, profile, target: { platform: profile.platform, user: handle } });
      await safeDelete(api, chatId, status.message_id);
      return;
    }
    const id = putQuery({ userId, handle, profiles: Object.fromEntries(found.map((r) => [r.data.platform, r.data])) });
    const kb = new InlineKeyboard();
    found.forEach((r, i) => {
      const p = r.data;
      const followers = typeof p.stats?.followers === "number" ? ` ${compact.format(p.stats.followers)}` : "";
      kb.text(`${PLATFORM_ICON[p.platform] ?? ""} ${PLATFORM[p.platform] ?? p.platform}${followers}`, `pf:${id}:${p.platform}`);
      if (i % 2 === 1) kb.row();
    });
    await safeEdit(api, chatId, status.message_id, say.pickPlatform(`@${handle}`), { reply_markup: kb });
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("creator lookup failed:", err);
    await safeEdit(api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
  } finally {
    stopTyping();
  }
}

// ---- chat -------------------------------------------------------------------------------------

/** Jackson's answer to a message that isn't a link or a plain search (private chats only). */
async function chat(api, { chatId, from, text }) {
  const userId = from.id;
  if (!text || text.startsWith("/")) return api.sendMessage(chatId, say.noLink());
  if (!tryLock(`ai:${userId}`)) return api.sendMessage(chatId, say.aiThinking());
  const stopTyping = keepTyping(api, chatId, "typing");
  try {
    if (!allowAi(userId)) return await api.sendMessage(chatId, aiErrorLine("too_many"));
    const answer = await aiReply([...getHistory(userId), { role: "user", text }], from.first_name, getUser(userId)?.address ?? null);
    if (answer.search) {
      const { query, platform } = answer.search;
      pushExchange(userId, text, `(searched ${platform} for "${query}" and showed the results)`);
      stopTyping();
      await runSearch(api, { chatId, userId, query, platform });
      return;
    }
    if (answer.web) {
      stopTyping();
      await answerWithWeb(api, { chatId, from, text, query: answer.web.query });
      return;
    }
    pushExchange(userId, text, answer.text);
    await sendLongText(api, chatId, answer.text);
  } catch (err) {
    logAiProblem(err);
    // the AI is down, not refusing: offer to search for what they wrote instead
    const offer = !["blocked", "too_many"].includes(err?.code) && text.length <= 60;
    const kb = offer ? new InlineKeyboard().text(say.searchInstead(text), `q:${putQuery({ userId, text })}`) : undefined;
    await api.sendMessage(chatId, aiErrorLine(err?.code), kb ? { reply_markup: kb } : {}).catch(() => {});
  } finally {
    stopTyping();
    unlock(`ai:${userId}`);
  }
}

/**
 * The AI asked for the web: search it, then let the AI answer from the results, with the
 * sources below. When there are no results or the AI can't write the answer, the list is shown.
 */
async function answerWithWeb(api, { chatId, from, text, query }) {
  const userId = from.id;
  const stopTyping = keepTyping(api, chatId, "typing");
  try {
    const found = await webSearch(query).catch(() => null);
    if (!found?.results.length || !allowAi(userId)) {
      pushExchange(userId, text, `(looked up "${query}" on the web and showed the results)`);
      stopTyping();
      return await runWebSearch(api, { chatId, userId, kind: "web", query });
    }
    const history = [...getHistory(userId), { role: "user", text }];
    let answerText;
    try {
      answerText = await answerFromWeb(history, from.first_name, getUser(userId)?.address ?? null, query, found.results);
    } catch (err) {
      logAiProblem(err);
      stopTyping();
      return await runWebSearch(api, { chatId, userId, kind: "web", query });
    }
    pushExchange(userId, text, answerText);
    const sources = found.results.slice(0, 3).map((r) => `• ${r.link}`).join("\n");
    await sendLongText(api, chatId, `${answerText}\n\n${say.webSources()}\n${sources}`);
  } finally {
    stopTyping();
  }
}

/**
 * Whatever someone typed (or said in a voice note): a post link downloads, a profile link or
 * @handle shows the creator, a plain search searches (no AI), anything else is chat.
 */
async function handleText(api, { chatId, chatType, from, text, message = null, replyToId = null }) {
  const link = message ? findLink(message) : findLink({ text });
  if (link) {
    if (classifyLink(link)?.type === "profile") return showProfile(api, { chatId, userId: from.id, link });
    return lookup(api, { chatId, userId: from.id, link, replyTo: replyToId });
  }
  if (chatType !== "private") return;
  const handle = findHandle(text);
  if (handle) return findCreator(api, { chatId, userId: from.id, handle });
  const web = parseWebIntent(text);
  if (web?.nearMe) return placesNearMe(api, { chatId, chatType, userId: from.id, query: web.query });
  if (web) return runWebSearch(api, { chatId, userId: from.id, kind: web.kind, query: web.query });
  const intent = parseSearchIntent(text);
  if (intent) return runSearch(api, { chatId, userId: from.id, ...intent });
  if (aiState.enabled) return chat(api, { chatId, from, text: text.trim().slice(0, 2000) });
  return api.sendMessage(chatId, say.noLink());
}

// ---- voice notes ------------------------------------------------------------------------------

const VOICE_MAX_SECONDS = 5 * 60;
const TELEGRAM_DOWNLOAD_MAX = 20 * 1024 * 1024; // the Bot API's getFile limit

async function handleVoice(ctx) {
  const m = ctx.message;
  const file = m.voice ?? m.audio ?? m.video_note;
  const chatId = ctx.chat.id;
  if (!aiState.whisper) return ctx.reply(say.noAi());
  if ((file.duration ?? 0) > VOICE_MAX_SECONDS || (file.file_size ?? 0) > TELEGRAM_DOWNLOAD_MAX) return ctx.reply(say.voiceTooLong());
  if (!tryLock(`ai:${ctx.from.id}`)) return ctx.reply(say.aiThinking());
  let text = "";
  const stopTyping = keepTyping(ctx.api, chatId, "typing");
  try {
    if (!allowAi(ctx.from.id)) return await ctx.reply(aiErrorLine("too_many"));
    const info = await ctx.api.getFile(file.file_id);
    const ext = (info.file_path?.split(".").pop() || "ogg").toLowerCase();
    // the link carries the bot token: never log it
    const audio = await downloadUrlToFile({
      url: `${config.telegramFileBase}/bot${config.token}/${info.file_path}`,
      maxBytes: TELEGRAM_DOWNLOAD_MAX,
      fallbackName: `voice.${ext === "oga" ? "ogg" : ext}`,
    });
    try {
      text = await transcribe(audio.path);
    } finally {
      await audio.cleanup();
    }
  } catch (err) {
    logAiProblem(err);
    return ctx.reply(err instanceof AiError ? aiErrorLine(err.code) : say.didntCatch()).catch(() => {});
  } finally {
    stopTyping();
    unlock(`ai:${ctx.from.id}`);
  }
  if (!text) return ctx.reply(say.didntCatch());
  await ctx.reply(say.heard(text), replyTo(m.message_id));
  await handleText(ctx.api, { chatId, chatType: ctx.chat.type, from: ctx.from, text, replyToId: m.message_id });
}

// ---- /me settings -----------------------------------------------------------------------------

const DAILY_LABEL = { morning: "🌅 Morning", vibe: "💡 Daily vibe", night: "🌙 Night", nudge: "👀 Nudges" };
const ADDRESSES = [
  ["king", "👑 King"],
  ["queen", "👸 Queen"],
  ["boss", "😎 Boss"],
  ["", "🙂 My name"],
];

/** The "what do I call you?" buttons. "My name" shows their actual first name. */
function addressRow(kb, u, marked) {
  for (const [value, label] of ADDRESSES) {
    const text = value === "" && u.firstName ? `🙂 ${u.firstName}` : label;
    kb.text(`${marked && (u.address ?? "") === value ? "• " : ""}${text}`, `me:a:${value || "name"}`);
  }
  return kb;
}

function settingsKeyboard(u) {
  const kb = addressRow(new InlineKeyboard(), u, u.addressChosen);
  kb.row();
  DAILY_KINDS.forEach((k, i) => {
    kb.text(`${u.daily?.[k] ? "✅" : "⬜️"} ${DAILY_LABEL[k]}`, `me:t:${k}`);
    if (i % 2 === 1) kb.row();
  });
  return kb;
}

/**
 * bot.start() handles updates one after another, so a long download would hold up everyone.
 * Long work runs detached: the handler returns at once and the job reports its own errors.
 */
const background = (fn) => (ctx) => {
  fn(ctx).catch((err) => console.error(`update ${ctx.update.update_id} failed:`, err));
};

export function createBot() {
  const bot = new Bot(config.token);

  if (config.allowedUserIds.size) {
    bot.use(async (ctx, next) => {
      if (ctx.from && (config.allowedUserIds.has(ctx.from.id) || config.adminUserIds.has(ctx.from.id))) return next();
      if (ctx.callbackQuery) return ctx.answerCallbackQuery({ text: say.private() });
      if (ctx.chat?.type === "private") return ctx.reply(say.private());
    });
  }

  // remember who uses the bot (for /me and the daily messages)
  bot.use(async (ctx, next) => {
    if (ctx.from && ctx.chat?.type === "private") touch(ctx.from, ctx.chat.id);
    return next();
  });

  const isAdmin = (ctx) => Boolean(ctx.from && config.adminUserIds.has(ctx.from.id));

  bot.command("start", async (ctx) => {
    const u = ctx.chat?.type === "private" ? getUser(ctx.from.id) : null;
    // first: "what do I call you?" (unless they already picked), then the rundown
    if (u && !u.addressChosen) {
      await ctx.reply(startHello(ctx.from.first_name), { parse_mode: "HTML", reply_markup: addressRow(new InlineKeyboard(), u, false) });
    } else {
      await ctx.reply(u ? startAgain(callName(u)) : startHello(ctx.from?.first_name).split("\n")[0], { parse_mode: "HTML" });
    }
    await ctx.reply(welcome({ ai: aiState.enabled }), { parse_mode: "HTML" });
    // an admin pressing Start for the first time gets their admin menu right away
    if (isAdmin(ctx) && ctx.chat?.type === "private") {
      await ctx.api.setMyCommands(adminCommands({ ai: aiState.enabled }), { scope: { type: "chat", chat_id: ctx.chat.id } }).catch(() => {});
    }
  });
  bot.command("help", (ctx) => ctx.reply(help({ ai: aiState.enabled }) + (isAdmin(ctx) ? ADMIN_HELP : ""), { parse_mode: "HTML" }));
  bot.command("new", (ctx) => {
    if (!aiState.enabled) return ctx.reply(say.noAi());
    if (ctx.from) clearHistory(ctx.from.id);
    return ctx.reply(say.freshChat());
  });

  bot.command("me", (ctx) => {
    if (ctx.chat?.type !== "private") return;
    const u = getUser(ctx.from.id);
    if (!u) return;
    return ctx.reply(say.settings(u), { parse_mode: "HTML", reply_markup: settingsKeyboard(u) });
  });

  bot.command("search", background(async (ctx) => {
    const text = (ctx.match ?? "").trim();
    if (!text) return void (await ctx.reply(say.searchUsage()));
    const words = text.split(/\s+/);
    const first = words[0].toLowerCase() === "all" ? "all" : platformFromWord(words[0]);
    const query = (first ? words.slice(1) : words).join(" ");
    if (!query) return void (await ctx.reply(say.searchUsage()));
    await runSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, query, platform: first ?? "all" });
  }));

  // /web /img /news /video /places, ➡️ More, shared locations (before the text handler below)
  registerWeb(bot, { background });

  // admin: is everything working?
  bot.command("status", async (ctx) => {
    if (!isAdmin(ctx)) return;
    const cooling = Object.entries(coolingDown()).map(([n, s]) => `${n} (${s}s)`);
    const up = Math.round(process.uptime());
    const uptime = up >= 3600 ? `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m` : `${Math.floor(up / 60)}m ${up % 60}s`;
    const tick = schedulerState.lastTick ? new Date(schedulerState.lastTick).toISOString().slice(11, 16) + " UTC" : "not yet";
    return ctx.reply(
      "🛠 Status\n" +
        `AI: ${aiState.enabled ? aiState.chain.join(" → ") : "off"}\n` +
        (cooling.length ? `Skipped for now: ${cooling.join(", ")}\n` : "") +
        `Voice/transcripts: ${aiState.whisper ?? "off (needs GROQ_API_KEY)"}\n` +
        `YouTube backup: ${backupEnabled() ? "on" : "off (no RAPIDAPI_KEY)"}\n` +
        `FFmpeg: ${(await hasFfmpeg()) ? ffmpegState.source : "missing"}\n` +
        `Users: ${userCount()}\n` +
        `Daily messages: ${config.dailyMessages ? `on, ${config.timezone}, last tick ${tick}, sent today ${schedulerState.sentToday}` : "off"}\n` +
        `Max upload: ${Math.round(config.maxUploadBytes / 1024 / 1024)} MB\n` +
        `Access: ${config.allowedUserIds.size ? `${config.allowedUserIds.size} allowed users` : "everyone"}\n` +
        `Uptime: ${uptime}`,
    );
  });

  // admin: today's AI use
  bot.command("usage", (ctx) => {
    if (!isAdmin(ctx)) return;
    const u = usageToday();
    const per = Object.entries(u.byProvider).map(([name, n]) => `  ${name}: ${n}`).join("\n");
    return ctx.reply(
      `AI today (${u.day}, UTC)\n` +
        `AI calls: ${u.calls} of ${u.limit}\n` +
        (per ? `${per}\n` : "") +
        `Transcriptions: ${u.transcriptions} (${Math.round(u.audioSeconds / 60)} min of audio)\n` +
        `Answered by a fallback: ${u.fallbacks}\n` +
        `Answered from cache (free): ${u.cached}\n` +
        `Tokens in: ${u.inputTokens.toLocaleString("en")}\n` +
        `Tokens out: ${u.outputTokens.toLocaleString("en")}\n` +
        `Chain: ${u.chain.join(" → ") || "none (AI off)"}`,
    );
  });

  bot.on(["message:text", "message:caption"], background(async (ctx) => {
    await handleText(ctx.api, {
      chatId: ctx.chat.id,
      chatType: ctx.chat.type,
      from: ctx.from,
      text: (ctx.message.text ?? ctx.message.caption ?? "").trim(),
      message: ctx.message,
      replyToId: ctx.message.message_id,
    });
  }));

  bot.on(["message:voice", "message:audio", "message:video_note"], background(async (ctx) => {
    if (ctx.chat.type !== "private") return;
    await handleVoice(ctx);
  }));

  /** The checks every download button makes. Returns the pending entry, or null (after answering). */
  async function pendingFor(ctx, id) {
    const entry = peekPending(id);
    if (!entry) {
      await ctx.answerCallbackQuery({ text: say.expired() });
      await ctx.editMessageReplyMarkup().catch(() => {});
      return null;
    }
    if (entry.userId !== ctx.from.id) {
      await ctx.answerCallbackQuery({ text: say.notYours() });
      return null;
    }
    return entry;
  }

  // just video / + caption / audio. A single video with several qualities asks which one first.
  bot.callbackQuery(/^([vca]):([\w-]+)$/, background(async (ctx) => {
    const [, mode, id] = ctx.match;
    const entry = await pendingFor(ctx, id);
    if (!entry) return;
    const item = mode === "a" ? null : pickableVideo(entry.media);
    if (item) {
      entry.mode = mode;
      await ctx.answerCallbackQuery();
      await ctx.editMessageText(say.pickQuality(config.maxUploadBytes), { reply_markup: qualityKeyboard(id, item) }).catch(() => {});
      return;
    }
    await deliver(ctx, id, entry, mode, null);
  }));

  // a quality from the picker: ql:<id>:<index> or ql:<id>:b (best that fits)
  bot.callbackQuery(/^ql:([\w-]+):(\d+|b)$/, background(async (ctx) => {
    const [, id, pick] = ctx.match;
    const entry = await pendingFor(ctx, id);
    if (!entry) return;
    const quality = pick === "b" ? null : (pickableVideo(entry.media)?.qualities?.[Number(pick)] ?? null);
    if (pick !== "b" && !quality) return void (await ctx.answerCallbackQuery({ text: say.expired() }));
    await deliver(ctx, id, entry, entry.mode ?? "v", quality);
  }));

  // ‹ Back from the picker to video / caption / audio
  bot.callbackQuery(/^qb:([\w-]+)$/, async (ctx) => {
    const id = ctx.match[1];
    const entry = await pendingFor(ctx, id);
    if (!entry) return;
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(say.choose(describe(entry.media)), { reply_markup: choiceKeyboard(id, entry.media) }).catch(() => {});
  });

  /** Downloads and sends the post: audio only (mode a), media (v), or media + caption (c). */
  async function deliver(ctx, id, entry, mode, quality) {
    if (!tryLock(entry.userId)) {
      await ctx.answerCallbackQuery({ text: say.busy() });
      return;
    }
    takePending(id);
    await ctx.answerCallbackQuery();

    const { chatId, link, media, requestMessageId } = entry;
    const statusId = ctx.callbackQuery.message?.message_id;
    const setStatus = (text) => (statusId ? safeEdit(ctx.api, chatId, statusId, text) : Promise.resolve());
    const stopTyping = keepTyping(ctx.api, chatId, mode === "a" ? "upload_voice" : hasVideo(media) ? "upload_video" : "upload_photo");

    try {
      if (mode === "a") {
        await setStatus(say.downloading(0, 1));
        await sendAudioTrack({ api: ctx.api, chatId, link, media, maxBytes: config.maxUploadBytes, replyTo: requestMessageId });
        if (statusId) await safeDelete(ctx.api, chatId, statusId);
        return;
      }

      const withCaption = mode === "c";
      // the caption is fetched while the media downloads
      const captionJob = withCaption ? getPost(link).catch(() => null) : null;
      // 📝 / 💬 buttons need the post later
      const postId = aiState.enabled || aiState.whisper ? putPost({ userId: entry.userId, chatId, link, media }) : null;

      await setStatus(say.downloading(0, 1));
      const result = await sendPost({
        api: ctx.api,
        chatId,
        link,
        media,
        quality,
        maxBytes: config.maxUploadBytes,
        replyTo: requestMessageId,
        keyboard: withCaption ? null : extrasKeyboard(postId, media),
        onProgress: (done, total, phase) => {
          if (phase === "uploading") return setStatus(say.uploading());
          return total > 1 ? setStatus(say.downloading(done, total)) : undefined;
        },
      });
      if (postId) getPostEntry(postId).messageId = result.firstMessageId;

      if (withCaption) {
        // the gateway's post, else what the media lookup knew (the backup carries the description)
        const caption = buildCaption((await captionJob) ?? (media.source === "backup" ? media.post : null), media);
        if (!caption) {
          await sendLongText(ctx.api, chatId, say.noCaption(), {
            replyTo: result.firstMessageId,
            lastKeyboard: postId ? extrasKeyboard(postId, media) : null,
          });
        } else {
          // with AI on, the caption carries ✍️ Rewrite and 🌐 Translate, and 📝 / 💬 (on its last part)
          const captionId = aiState.enabled ? putCaption({ userId: entry.userId, chatId, text: caption, postId }) : null;
          const sent = await sendLongText(ctx.api, chatId, caption, {
            replyTo: result.firstMessageId,
            lastKeyboard: captionId ? captionKeyboard(captionId) : postId ? extrasKeyboard(postId, media) : null,
          });
          if (captionId) getCaption(captionId).messageId = sent.first.message_id;
        }
      }
      if (statusId) await safeDelete(ctx.api, chatId, statusId);
    } catch (err) {
      if (!(err instanceof ApiError)) console.error("download failed:", err);
      await setStatus(`⚠️ ${friendlyError(err)}`);
    } finally {
      stopTyping();
      unlock(entry.userId);
    }
  }

  // caption menus: m:<id>:r (styles), m:<id>:t (languages), m:<id>:b (back). No AI, no cost.
  bot.callbackQuery(/^m:([\w-]+):([rtb])$/, async (ctx) => {
    const [, id, menu] = ctx.match;
    const caption = getCaption(id);
    if (!caption) {
      await ctx.answerCallbackQuery({ text: say.captionExpired() });
      return ctx.editMessageReplyMarkup().catch(() => {});
    }
    if (caption.userId !== ctx.from.id) return ctx.answerCallbackQuery({ text: say.notYours() });
    await ctx.answerCallbackQuery();
    const kb = menu === "r" ? stylesKeyboard(id) : menu === "t" ? languagesKeyboard(id, ctx.from.language_code) : captionKeyboard(id);
    await ctx.editMessageReplyMarkup({ reply_markup: kb }).catch(() => {});
  });

  // r:<id>:<style> rewrite, R:<id>:<style> another take (skips the cache), t:<id>:<lang> translate
  bot.callbackQuery(/^([rRt]):([\w-]+):([a-z]{1,6})$/, background(async (ctx) => {
    const [, kind, id, arg] = ctx.match;
    const caption = getCaption(id);
    if (!caption) {
      await ctx.answerCallbackQuery({ text: say.captionExpired() });
      await ctx.editMessageReplyMarkup().catch(() => {});
      return;
    }
    if (caption.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    if (!aiState.enabled) return void (await ctx.answerCallbackQuery({ text: say.noAi() }));
    if (kind !== "t" && !STYLES[arg]) return void (await ctx.answerCallbackQuery());
    const lock = `ai:${caption.userId}`;
    if (!tryLock(lock)) return void (await ctx.answerCallbackQuery({ text: say.aiThinking() }));
    let stopTyping = () => {};
    try {
      if (!allowAi(caption.userId)) return void (await ctx.answerCallbackQuery({ text: aiErrorLine("too_many"), show_alert: true }));
      await ctx.answerCallbackQuery({ text: kind === "t" ? say.translating() : say.rewriting() });
      stopTyping = keepTyping(ctx.api, caption.chatId, "typing");

      const text =
        kind === "t"
          ? await translate(caption.text, arg, languageForAi(arg))
          : await rewrite(caption.text, arg, { fresh: kind === "R" });

      await sendLongText(ctx.api, caption.chatId, text, {
        replyTo: caption.messageId ?? ctx.callbackQuery.message?.message_id,
        lastKeyboard: kind === "t" ? null : new InlineKeyboard().text(say.anotherButton, `R:${id}:${arg}`),
      });
      // tapped in a caption menu: back to the caption's buttons. Tapped 🔁: only the newest take keeps one.
      await ctx.editMessageReplyMarkup(kind === "R" ? undefined : { reply_markup: captionKeyboard(id) }).catch(() => {});
    } catch (err) {
      logAiProblem(err);
      await ctx.api.sendMessage(caption.chatId, aiErrorLine(err?.code)).catch(() => {});
    } finally {
      stopTyping();
      unlock(lock);
    }
  }));

  // 📝 transcript (x:<post>:t) and 💬 vibe check (x:<post>:v)
  bot.callbackQuery(/^x:([\w-]+):([tv])$/, background(async (ctx) => {
    const [, id, kind] = ctx.match;
    const post = getPostEntry(id);
    if (!post) return void (await ctx.answerCallbackQuery({ text: say.expired() }));
    if (post.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    if (kind === "t" ? !aiState.whisper : !aiState.enabled) return void (await ctx.answerCallbackQuery({ text: say.noAi() }));
    const lock = `ai:${post.userId}`;
    if (!tryLock(lock)) return void (await ctx.answerCallbackQuery({ text: say.aiThinking() }));
    const at = ctx.callbackQuery.message?.message_id ?? post.messageId;
    let stopTyping = () => {};
    try {
      if (!allowAi(post.userId)) return void (await ctx.answerCallbackQuery({ text: aiErrorLine("too_many"), show_alert: true }));
      await ctx.answerCallbackQuery({ text: kind === "t" ? say.transcribing() : say.vibing() });
      stopTyping = keepTyping(ctx.api, post.chatId, "typing");
      if (kind === "t") {
        const text = await transcriptFor(post.link, post.media);
        await sendLongText(ctx.api, post.chatId, text ? `📝 ${text}` : say.noSpeech(), { replyTo: post.messageId ?? at });
      } else {
        const comments = await getCommentTexts(post.link);
        if (!comments.length) return void (await ctx.api.sendMessage(post.chatId, say.noComments(), replyTo(at)));
        const vibe = await vibeCheck(post.link, comments);
        await ctx.api.sendMessage(post.chatId, `💬 ${vibe}`, replyTo(at));
      }
    } catch (err) {
      if (err instanceof TooLongError) await ctx.api.sendMessage(post.chatId, say.tooLongToTranscribe(), replyTo(at)).catch(() => {});
      else if (err instanceof ApiError) await ctx.api.sendMessage(post.chatId, `⚠️ ${friendlyError(err)}`, replyTo(at)).catch(() => {});
      else {
        logAiProblem(err);
        await ctx.api.sendMessage(post.chatId, aiErrorLine(err?.code), replyTo(at)).catch(() => {});
      }
    } finally {
      stopTyping();
      unlock(lock);
    }
  }));

  // ⬇️ n under search results or a creator's posts
  bot.callbackQuery(/^d:([\w-]+):(\d+)$/, background(async (ctx) => {
    const results = getResults(ctx.match[1]);
    const url = results?.urls[Number(ctx.match[2])];
    if (!url) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (results.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    await lookup(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, link: url });
  }));

  // 🔎 search "…" (offered when the AI couldn't answer)
  bot.callbackQuery(/^q:([\w-]+)$/, background(async (ctx) => {
    const q = getQuery(ctx.match[1]);
    if (!q?.text) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (q.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => {});
    const web = parseWebIntent(q.text);
    if (web?.nearMe) return void (await placesNearMe(ctx.api, { chatId: ctx.chat.id, chatType: ctx.chat.type, userId: ctx.from.id, query: web.query }));
    if (web) return void (await runWebSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, kind: web.kind, query: web.query }));
    const intent = parseSearchIntent(q.text) ?? { query: q.text, platform: "all" };
    await runSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, ...intent });
  }));

  // @handle on several platforms: pf:<id>:<platform>
  bot.callbackQuery(/^pf:([\w-]+):(\w+)$/, background(async (ctx) => {
    const q = getQuery(ctx.match[1]);
    const profile = q?.profiles?.[ctx.match[2]];
    if (!profile) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (q.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    await sendProfileCard(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, profile, target: { platform: profile.platform, user: q.handle } });
  }));

  // 📼 latest posts under a creator card
  bot.callbackQuery(/^lp:([\w-]+)$/, background(async (ctx) => {
    const q = getQuery(ctx.match[1]);
    if (!q?.target) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (q.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    const chatId = ctx.chat.id;
    const status = await ctx.api.sendMessage(chatId, say.lookingUp());
    try {
      const posts = await getUserPosts(q.target);
      if (!posts.length) return void (await safeEdit(ctx.api, chatId, status.message_id, say.noPosts()));
      await showResults(ctx.api, { chatId, statusId: status.message_id, userId: ctx.from.id, heading: say.latest(q.who), posts });
    } catch (err) {
      if (!(err instanceof ApiError)) console.error("latest posts failed:", err);
      await safeEdit(ctx.api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
    }
  }));

  // /me: me:a:<king|queen|boss|name> sets how Jackson addresses you, me:t:<kind> flips a daily message
  bot.callbackQuery(/^me:([at]):(\w+)$/, async (ctx) => {
    const [, what, value] = ctx.match;
    const u = updateUser(ctx.from.id, (x) => {
      if (what === "a") {
        x.address = value === "name" ? null : value;
        x.addressChosen = true;
      }
      else if (DAILY_KINDS.includes(value)) x.daily[value] = !x.daily[value];
    });
    if (!u) return ctx.answerCallbackQuery();
    await ctx.answerCallbackQuery({ text: what === "a" ? say.addressSet(u.address) : `${DAILY_LABEL[value]}: ${u.daily[value] ? "on" : "off"}` });
    // answered from /start's question: confirm, and show the rest of the settings right there
    const fromStart = what === "a" && !/settings/i.test(ctx.callbackQuery.message?.text ?? "");
    const text = fromStart ? say.addressQuestionDone(u.address) : say.settings(u);
    await ctx.editMessageText(text, { parse_mode: "HTML", reply_markup: settingsKeyboard(u) }).catch(() => {});
  });

  // 🔕 under a daily message: mute:<kind>
  bot.callbackQuery(/^mute:(\w+)$/, async (ctx) => {
    const kind = ctx.match[1];
    if (!DAILY_KINDS.includes(kind)) return ctx.answerCallbackQuery();
    updateUser(ctx.from.id, (x) => {
      x.daily[kind] = false;
    });
    await ctx.answerCallbackQuery({ text: say.muted(DAILY_LABEL[kind]) });
    await ctx.editMessageReplyMarkup().catch(() => {});
  });

  bot.on("callback_query:data", (ctx) => ctx.answerCallbackQuery());

  bot.catch(({ error, ctx }) => {
    console.error(`update ${ctx.update.update_id} failed:`, error);
  });

  return bot;
}
