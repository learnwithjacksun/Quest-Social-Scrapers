import { GrammyError } from "grammy";
import { ApiError } from "./api.js";
import { splitText } from "./caption.js";
import { errorLine } from "./persona.js";

/** Small Telegram helpers shared by bot.js and web.js. */

export function friendlyError(err) {
  if (err instanceof ApiError) return errorLine(err.code, err.message);
  return errorLine();
}

export async function safeEdit(api, chatId, messageId, text, extra = {}) {
  try {
    await api.editMessageText(chatId, messageId, text, extra);
  } catch (err) {
    if (!(err instanceof GrammyError && /not modified/i.test(err.description))) console.warn("edit failed:", err.message);
  }
}

export async function safeDelete(api, chatId, messageId) {
  try {
    await api.deleteMessage(chatId, messageId);
  } catch {
    // already gone, or too old to delete
  }
}

/** Shows "sending a video…" in the chat header while working. */
export function keepTyping(api, chatId, action) {
  const tick = () => api.sendChatAction(chatId, action).catch(() => {});
  tick();
  const timer = setInterval(tick, 4000);
  return () => clearInterval(timer);
}

export const replyTo = (id) => (id ? { reply_parameters: { message_id: id, allow_sending_without_reply: true } } : {});

/** Sends text split at 4096 characters, each part replying to the one before. Returns the first and last message. */
export async function sendLongText(api, chatId, text, { replyTo: to = null, lastKeyboard = null, parseMode = null } = {}) {
  const parts = splitText(text);
  let first = null;
  let last = null;
  for (const [i, part] of parts.entries()) {
    last = await api.sendMessage(chatId, part, {
      link_preview_options: { is_disabled: true },
      ...(parseMode ? { parse_mode: parseMode } : {}),
      ...replyTo(to),
      ...(lastKeyboard && i === parts.length - 1 ? { reply_markup: lastKeyboard } : {}),
    });
    first ??= last;
    to = last.message_id;
  }
  return { first, last };
}

/** Errors that mean "this service can't answer right now", so another one is tried. */
export const PLATFORM_TROUBLE = new Set(["platform_blocked", "platform_down", "upstream_error", "upstream_timeout", "scraper_unavailable", "rate_limited"]);

export const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
