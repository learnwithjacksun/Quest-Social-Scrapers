import { createHash } from "node:crypto";
import { GrammyError, InlineKeyboard } from "grammy";
import { dailyLines } from "./ai.js";
import { config } from "./config.js";
import { FALLBACK, vibeOfTheDay } from "./daily-content.js";
import { allUsers, callName, updateUser } from "./store.js";

/**
 * Jackson's own messages: 🌅 morning, 💡 vibe of the day, 🌙 night, and 👀 nudges for people
 * who haven't opened the bot in a while. A tick every 5 minutes, in BOT_TIMEZONE.
 *
 * Each person gets a fixed minute inside each window (from a hash of their id), so messages
 * are spread out instead of all at 07:00. Limits: each kind at most once a day, 3 messages a
 * day in total, nudges only after 18 h of silence, at most one a day, and none after 2 ignored
 * in a row. Every message has a 🔕 button; /me has the rest. People who blocked the bot are
 * left alone.
 */

const TICK_MS = 5 * 60 * 1000;
const DAY_CAP = 3;
const NUDGE_AFTER_MS = 18 * 60 * 60 * 1000;
const NUDGE_EVERY_MS = 24 * 60 * 60 * 1000;
const NUDGE_MAX_IGNORED = 2;

/** Local-time windows, in minutes after midnight: [start, end). */
export const WINDOWS = {
  morning: [7 * 60, 9 * 60],
  vibe: [12 * 60, 17 * 60],
  night: [21 * 60 + 30, 23 * 60],
  nudge: [10 * 60, 21 * 60],
};

export const schedulerState = { lastTick: 0, sentToday: 0, day: null };

const hashNum = (s) => createHash("sha256").update(String(s)).digest().readUInt32BE(0);

/** { day: "2026-12-21", minute: 0..1439, dayIndex } in BOT_TIMEZONE. */
export function localTime(now = Date.now(), timeZone = config.timezone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  return { day, minute: Number(parts.hour) * 60 + Number(parts.minute), dayIndex: Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) };
}

/** The minute this person gets this kind of message (inside the window, fixed per person). */
export function slotFor(userId, kind) {
  const [start, end] = WINDOWS[kind];
  return start + (hashNum(`${userId}:${kind}`) % (end - start));
}

/** Puts their name in, and makes sure the line starts with a capital ("{name}, …" → "King, …"). */
const fill = (line, u) => {
  const s = line.replace(/\{name\}/g, callName(u));
  return s[0].toUpperCase() + s.slice(1);
};
const muteKeyboard = (kind, label) => new InlineKeyboard().text(`🔕 No more ${label}`, `mute:${kind}`);
const LABEL = { morning: "mornings", vibe: "daily vibes", night: "good nights", nudge: "nudges" };

/** What to send this person, for this kind. */
async function messageFor(kind, u, t) {
  if (kind === "vibe") return vibeOfTheDay(t.dayIndex, hashNum(u.id) % 7).text;
  const lines = (await dailyLines(kind)) ?? FALLBACK[kind];
  const line = fill(lines[hashNum(`${u.id}:${t.day}:${kind}`) % lines.length], u);
  return kind === "morning" ? `🌅 ${line}` : kind === "night" ? `🌙 ${line}` : line;
}

/** Which kind is due for this person right now, or null. */
export function dueKind(u, t, now = Date.now()) {
  if (u.blocked || !u.lastSeen) return null;
  if (u.sentToday?.day === t.day && u.sentToday.count >= DAY_CAP) return null;
  for (const kind of ["morning", "vibe", "night"]) {
    const [, end] = WINDOWS[kind];
    if (!u.daily?.[kind] || u.lastSent?.[kind] === t.day) continue;
    if (t.minute >= slotFor(u.id, kind) && t.minute < end) return kind;
  }
  const [, end] = WINDOWS.nudge;
  if (
    u.daily?.nudge &&
    now - u.lastSeen > NUDGE_AFTER_MS &&
    now - (u.lastSent?.nudge ?? 0) > NUDGE_EVERY_MS &&
    (u.ignoredNudges ?? 0) < NUDGE_MAX_IGNORED &&
    t.minute >= slotFor(u.id, "nudge") &&
    t.minute < end
  ) {
    return "nudge";
  }
  return null;
}

let running = false;

/** One pass: sends what's due. Exported for tests (now = fake clock). */
export async function tick(api, now = Date.now()) {
  if (running) return 0;
  running = true;
  let sent = 0;
  try {
    const t = localTime(now);
    if (schedulerState.day !== t.day) Object.assign(schedulerState, { day: t.day, sentToday: 0 });
    schedulerState.lastTick = now;
    for (const u of allUsers()) {
      const kind = dueKind(u, t, now);
      if (!kind) continue;
      const text = await messageFor(kind, u, t);
      try {
        await api.sendMessage(u.chatId, text, { reply_markup: muteKeyboard(kind, LABEL[kind]), link_preview_options: { is_disabled: true } });
      } catch (err) {
        if (err instanceof GrammyError && err.error_code === 403) {
          updateUser(u.id, (x) => {
            x.blocked = true; // blocked the bot, or deleted their account
          });
          continue;
        }
        if (err instanceof GrammyError && err.error_code === 429) {
          await new Promise((r) => setTimeout(r, (err.parameters?.retry_after ?? 5) * 1000));
        }
        console.warn(`daily ${kind} to ${u.id} failed: ${err.message}`);
        continue;
      }
      updateUser(u.id, (x) => {
        x.lastSent = { ...x.lastSent, [kind]: kind === "nudge" ? now : t.day };
        x.sentToday = x.sentToday?.day === t.day ? { day: t.day, count: x.sentToday.count + 1 } : { day: t.day, count: 1 };
        if (kind === "nudge") x.ignoredNudges = (x.ignoredNudges ?? 0) + 1;
      });
      sent += 1;
      schedulerState.sentToday += 1;
      await new Promise((r) => setTimeout(r, 50)); // ≤ 20 messages a second
    }
  } finally {
    running = false;
  }
  return sent;
}

/** Starts the ticks (unless DAILY_MESSAGES=off). Returns a stop function. */
export function startScheduler(api) {
  if (!config.dailyMessages) {
    console.log("daily messages: off");
    return () => {};
  }
  console.log(`daily messages: on (${config.timezone})`);
  const run = () => tick(api).catch((err) => console.error("daily messages tick failed:", err));
  const first = setTimeout(run, 30_000);
  const timer = setInterval(run, TICK_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
