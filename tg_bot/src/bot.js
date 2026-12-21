import { Bot, GrammyError, InlineKeyboard } from "grammy";
import { AiError, aiState, coolingDown, reply as aiReply, rewrite, translate, usageToday } from "./ai.js";
import { ApiError, getMedia, getPost, searchPosts } from "./api.js";
import { buildCaption, splitText } from "./caption.js";
import { config } from "./config.js";
import { parseSearchIntent } from "./intent.js";
import { findLink } from "./links.js";
import {
  allowAi,
  clearHistory,
  getQuery,
  getCaption,
  getHistory,
  getResults,
  peekPending,
  pushExchange,
  putCaption,
  putPending,
  putQuery,
  putResults,
  takePending,
  tryLock,
  unlock,
} from "./pending.js";
import { ADMIN_HELP, adminCommands, aiErrorLine, errorLine, help, LANGS, languageName, say, STYLES, welcome } from "./persona.js";
import { sendPost } from "./send.js";
import { backupEnabled, backupMedia, hasFfmpeg, youtubeId } from "./youtube.js";

const PLATFORM = { tiktok: "TikTok", youtube: "YouTube", instagram: "Instagram", threads: "Threads", twitter: "X" };
const PLATFORM_ICON = { tiktok: "🎵", youtube: "▶️", instagram: "📸", threads: "🧵", twitter: "𝕏" };

export function friendlyError(err) {
  if (err instanceof ApiError) return errorLine(err.code, err.message);
  return errorLine();
}

function describe(media) {
  const items = media.items ?? [];
  const count = (kind, word) => {
    const n = items.filter((it) => it.kind === kind).length;
    return n ? `${n} ${word}${n > 1 ? "s" : ""}` : null;
  };
  const parts = [count("video", "video"), count("image", "photo"), count("audio", "audio track")].filter(Boolean);
  const platform = PLATFORM[media.platform] ?? media.platform;
  const author = media.post?.author ? ` by @${media.post.author}` : "";
  return `${platform}${author} · ${parts.join(", ")}`;
}

const hasVideo = (media) => (media.items ?? []).some((it) => it.kind === "video");

function choiceKeyboard(id, media) {
  const word = hasVideo(media) ? "Video" : "Media";
  return new InlineKeyboard().text(`🎬 ${word} only`, `v:${id}`).text(`📝 ${word} + caption`, `c:${id}`);
}

async function safeEdit(api, chatId, messageId, text, extra = {}) {
  try {
    await api.editMessageText(chatId, messageId, text, extra);
  } catch (err) {
    if (!(err instanceof GrammyError && /not modified/i.test(err.description))) console.warn("edit failed:", err.message);
  }
}

async function safeDelete(api, chatId, messageId) {
  try {
    await api.deleteMessage(chatId, messageId);
  } catch {
    // already gone, or too old to delete
  }
}

/** Shows "sending a video…" in the chat header while working. */
function keepTyping(api, chatId, action) {
  const tick = () => api.sendChatAction(chatId, action).catch(() => {});
  tick();
  const timer = setInterval(tick, 4000);
  return () => clearInterval(timer);
}

/** Sends text split at 4096 characters, each part replying to the one before. Returns the first and last message. */
async function sendLongText(api, chatId, text, { replyTo = null, lastKeyboard = null } = {}) {
  const parts = splitText(text);
  let first = null;
  let last = null;
  for (const [i, part] of parts.entries()) {
    last = await api.sendMessage(chatId, part, {
      link_preview_options: { is_disabled: true },
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      ...(lastKeyboard && i === parts.length - 1 ? { reply_markup: lastKeyboard } : {}),
    });
    first ??= last;
    replyTo = last.message_id;
  }
  return { first, last };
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

/** Looks a link up and offers the Video only / Video + caption choice. */
async function lookup(api, { chatId, userId, link, replyTo = null }) {
  if (!tryLock(userId)) {
    await api.sendMessage(chatId, say.busy());
    return;
  }
  let status;
  try {
    status = await api.sendMessage(chatId, say.lookingUp(), {
      ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
    });
    const media = await getMediaWithBackup(link);
    if (!(media.items ?? []).length) {
      await safeEdit(api, chatId, status.message_id, say.nothingToDownload());
      return;
    }
    const id = putPending({ chatId, userId, link, media, requestMessageId: replyTo });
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

// ---- caption tools ----------------------------------------------------------------------------

const captionKeyboard = (id) => new InlineKeyboard().text(say.rewriteButton, `m:${id}:r`).text(say.translateButton, `m:${id}:t`);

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

// ---- search -----------------------------------------------------------------------------------

const SEARCH_ALIASES = {
  tiktok: "tiktok", tt: "tiktok",
  youtube: "youtube", yt: "youtube",
  instagram: "instagram", insta: "instagram", ig: "instagram",
  threads: "threads",
  x: "x", twitter: "x",
  all: "all",
};

/** "/search tiktok funny cats" -> { platform: "tiktok", query: "funny cats" }. No platform = all. */
export function parseSearch(text) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const platform = SEARCH_ALIASES[words[0]?.toLowerCase()];
  const query = (platform ? words.slice(1) : words).join(" ").trim();
  return { platform: platform ?? "all", query };
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

function resultLine(post, n) {
  const icon = PLATFORM_ICON[post.platform] ?? "•";
  const who = post.author?.username ? ` · @${post.author.username}` : "";
  const views = post.stats?.views ? ` · ${compact.format(post.stats.views)} views` : post.stats?.likes ? ` · ${compact.format(post.stats.likes)} likes` : "";
  const about = (post.title || post.text || "").replace(/\s+/g, " ").trim();
  const snippet = about.length > 90 ? `${about.slice(0, 89)}…` : about;
  return `${n}. ${icon} ${PLATFORM[post.platform] ?? post.platform}${who}${views}${snippet ? `\n    ${snippet}` : ""}`;
}

/** Runs a search and sends the results with a ⬇️ button per post. */
async function runSearch(api, { chatId, userId, query, platform }) {
  if (platform === "x" || platform === "twitter") {
    await api.sendMessage(chatId, say.searchX());
    return;
  }
  const label = platform === "all" ? null : PLATFORM[platform];
  const status = await api.sendMessage(chatId, say.searching(query, label));
  const stopTyping = keepTyping(api, chatId, "typing");
  try {
    const posts = await searchPosts(platform, query);
    if (!posts.length) {
      await safeEdit(api, chatId, status.message_id, say.noResults(query));
      return;
    }
    const id = putResults({ userId, query, urls: posts.map((p) => p.url) });
    const kb = new InlineKeyboard();
    posts.forEach((_, i) => {
      kb.text(`⬇️ ${i + 1}`, `d:${id}:${i}`);
      if (i % 4 === 3) kb.row();
    });
    const text = `${say.results(query)}\n\n${posts.map((p, i) => resultLine(p, i + 1)).join("\n\n")}`;
    await safeEdit(api, chatId, status.message_id, text, { reply_markup: kb, link_preview_options: { is_disabled: true } });
  } catch (err) {
    if (!(err instanceof ApiError)) console.error("search failed:", err);
    await safeEdit(api, chatId, status.message_id, `⚠️ ${friendlyError(err)}`);
  } finally {
    stopTyping();
  }
}

// ---- chat -------------------------------------------------------------------------------------

/** Jackson's answer to a message that isn't a link (private chats only). Asking for posts starts a search. */
async function chat(ctx) {
  const userId = ctx.from.id;
  const text = (ctx.message.text ?? ctx.message.caption ?? "").trim().slice(0, 2000);
  if (!text || text.startsWith("/")) return ctx.reply(say.noLink());
  if (!tryLock(`ai:${userId}`)) return ctx.reply(say.aiThinking());
  const stopTyping = keepTyping(ctx.api, ctx.chat.id, "typing");
  try {
    if (!allowAi(userId)) return await ctx.reply(aiErrorLine("too_many"));
    const answer = await aiReply([...getHistory(userId), { role: "user", text }], ctx.from.first_name);
    if (answer.search) {
      const { query, platform } = answer.search;
      pushExchange(userId, text, `(I searched ${platform} for "${query}" and showed the results.)`);
      stopTyping();
      await runSearch(ctx.api, { chatId: ctx.chat.id, userId, query, platform });
      return;
    }
    pushExchange(userId, text, answer.text);
    await sendLongText(ctx.api, ctx.chat.id, answer.text);
  } catch (err) {
    logAiProblem(err);
    // the AI is down, not refusing: offer to search for what they wrote instead
    const offer = !["blocked", "too_many"].includes(err?.code) && text.length <= 60;
    const kb = offer ? new InlineKeyboard().text(say.searchInstead(text), `q:${putQuery({ userId, text })}`) : undefined;
    await ctx.reply(aiErrorLine(err?.code), kb ? { reply_markup: kb } : {}).catch(() => {});
  } finally {
    stopTyping();
    unlock(`ai:${userId}`);
  }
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

  bot.command("start", async (ctx) => {
    await ctx.reply(welcome(ctx.from?.first_name, { ai: aiState.enabled }), { parse_mode: "HTML" });
    // an admin pressing Start for the first time gets their admin menu right away
    if (ctx.from && config.adminUserIds.has(ctx.from.id) && ctx.chat?.type === "private") {
      await ctx.api.setMyCommands(adminCommands({ ai: aiState.enabled }), { scope: { type: "chat", chat_id: ctx.chat.id } }).catch(() => {});
    }
  });
  const isAdmin = (ctx) => Boolean(ctx.from && config.adminUserIds.has(ctx.from.id));

  bot.command("help", (ctx) => ctx.reply(help({ ai: aiState.enabled }) + (isAdmin(ctx) ? ADMIN_HELP : ""), { parse_mode: "HTML" }));
  bot.command("new", (ctx) => {
    if (!aiState.enabled) return ctx.reply(say.noAi());
    if (ctx.from) clearHistory(ctx.from.id);
    return ctx.reply(say.freshChat());
  });

  bot.command("search", background(async (ctx) => {
    const { platform, query } = parseSearch(ctx.match ?? "");
    if (!query) return void (await ctx.reply(say.searchUsage()));
    await runSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, query, platform });
  }));

  // admin: is everything working?
  bot.command("status", async (ctx) => {
    if (!isAdmin(ctx)) return;
    const cooling = Object.entries(coolingDown()).map(([n, s]) => `${n} (${s}s)`);
    const up = Math.round(process.uptime());
    const uptime = up >= 3600 ? `${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m` : `${Math.floor(up / 60)}m ${up % 60}s`;
    return ctx.reply(
      "🛠 Status\n" +
        `AI: ${aiState.enabled ? aiState.chain.join(" → ") : "off"}\n` +
        (cooling.length ? `Skipped for now (just failed): ${cooling.join(", ")}\n` : "") +
        `YouTube backup: ${backupEnabled() ? "on" : "off (no RAPIDAPI_KEY)"}\n` +
        `ffmpeg: ${(await hasFfmpeg()) ? "ok" : "missing (YouTube backup can't join video + audio)"}\n` +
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
        `Answered by a fallback: ${u.fallbacks}\n` +
        `Answered from cache (free): ${u.cached}\n` +
        `Tokens in: ${u.inputTokens.toLocaleString("en")}\n` +
        `Tokens out: ${u.outputTokens.toLocaleString("en")}\n` +
        `Chain: ${u.chain.join(" → ") || "none (AI off)"}`,
    );
  });

  bot.on(["message:text", "message:caption"], background(async (ctx) => {
    const link = findLink(ctx.message);
    if (link) {
      await lookup(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, link, replyTo: ctx.message.message_id });
      return;
    }
    if (ctx.chat.type !== "private") return;
    // plain search requests ("find funny cats on tiktok") go straight to the scraper: no AI needed
    const intent = parseSearchIntent(ctx.message.text ?? ctx.message.caption ?? "");
    if (intent) {
      await runSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, ...intent });
      return;
    }
    if (aiState.enabled) await chat(ctx);
    else await ctx.reply(say.noLink());
  }));

  // Video only / Video + caption
  bot.callbackQuery(/^([vc]):([\w-]+)$/, background(async (ctx) => {
    const [, mode, id] = ctx.match;
    const entry = peekPending(id);
    if (!entry) {
      await ctx.answerCallbackQuery({ text: say.expired() });
      await ctx.editMessageReplyMarkup().catch(() => {});
      return;
    }
    if (entry.userId !== ctx.from.id) {
      await ctx.answerCallbackQuery({ text: say.notYours() });
      return;
    }
    if (!tryLock(entry.userId)) {
      await ctx.answerCallbackQuery({ text: say.busy() });
      return;
    }
    takePending(id);
    await ctx.answerCallbackQuery();

    const withCaption = mode === "c";
    const { chatId, link, media, requestMessageId } = entry;
    const statusId = ctx.callbackQuery.message?.message_id;
    const setStatus = (text) => (statusId ? safeEdit(ctx.api, chatId, statusId, text) : Promise.resolve());
    const stopTyping = keepTyping(ctx.api, chatId, hasVideo(media) ? "upload_video" : "upload_photo");

    // the caption is fetched while the media downloads
    const captionJob = withCaption ? getPost(link).catch(() => null) : null;

    try {
      await setStatus(say.downloading(0, 1));
      const result = await sendPost({
        api: ctx.api,
        chatId,
        link,
        media,
        maxBytes: config.maxUploadBytes,
        replyTo: requestMessageId,
        onProgress: (done, total, phase) => {
          if (phase === "uploading") return setStatus(say.uploading());
          // a single file keeps the first line instead of a new random one
          return total > 1 ? setStatus(say.downloading(done, total)) : undefined;
        },
      });

      if (withCaption) {
        // the gateway's post, else what the media lookup knew (the backup carries the description)
        const caption = buildCaption((await captionJob) ?? (media.source === "backup" ? media.post : null), media);
        if (!caption) {
          await sendLongText(ctx.api, chatId, say.noCaption(), { replyTo: result.firstMessageId });
        } else {
          // with AI on, the caption carries ✍️ Rewrite and 🌐 Translate (on its last part)
          const captionId = aiState.enabled ? putCaption({ userId: entry.userId, chatId, text: caption }) : null;
          const sent = await sendLongText(ctx.api, chatId, caption, {
            replyTo: result.firstMessageId,
            lastKeyboard: captionId ? captionKeyboard(captionId) : null,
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
  }));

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
      // tapped in a caption menu: back to the caption's two buttons. Tapped 🔁: only the newest take keeps one.
      await ctx.editMessageReplyMarkup(kind === "R" ? undefined : { reply_markup: captionKeyboard(id) }).catch(() => {});
    } catch (err) {
      logAiProblem(err);
      await ctx.api.sendMessage(caption.chatId, aiErrorLine(err?.code)).catch(() => {});
    } finally {
      stopTyping();
      unlock(lock);
    }
  }));

  // ⬇️ n under search results
  bot.callbackQuery(/^d:([\w-]+):(\d+)$/, background(async (ctx) => {
    const results = getResults(ctx.match[1]);
    const url = results?.urls[Number(ctx.match[2])];
    if (!url) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (results.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    await lookup(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, link: url });
  }));

  // 🔎 Search for "…" (offered when the AI couldn't answer)
  bot.callbackQuery(/^q:([\w-]+)$/, background(async (ctx) => {
    const q = getQuery(ctx.match[1]);
    if (!q) return void (await ctx.answerCallbackQuery({ text: say.resultsExpired() }));
    if (q.userId !== ctx.from.id) return void (await ctx.answerCallbackQuery({ text: say.notYours() }));
    await ctx.answerCallbackQuery();
    await ctx.editMessageReplyMarkup().catch(() => {});
    const intent = parseSearchIntent(q.text) ?? { query: q.text, platform: "all" };
    await runSearch(ctx.api, { chatId: ctx.chat.id, userId: ctx.from.id, ...intent });
  }));

  bot.on("callback_query:data", (ctx) => ctx.answerCallbackQuery());

  bot.catch(({ error, ctx }) => {
    console.error(`update ${ctx.update.update_id} failed:`, error);
  });

  return bot;
}
