import { mkdirSync, readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { config } from "./config.js";

/**
 * The people Jackson talks to, for daily messages and settings: one JSON file,
 * DATA_DIR/users.json. Writes are batched (2 s) and atomic (write, then rename).
 * On a host without a persistent disk it starts empty after a redeploy and refills as people
 * use the bot; mount a volume at DATA_DIR to keep it.
 */

const FILE = join(config.dataDir, "users.json");
const users = new Map();
let dirty = false;
let timer = null;

export const DAILY_KINDS = ["morning", "vibe", "night", "nudge"];

function load() {
  try {
    const data = JSON.parse(readFileSync(FILE, "utf8"));
    for (const u of data.users ?? []) users.set(u.id, u);
  } catch (err) {
    if (err.code !== "ENOENT") console.warn(`Could not read ${FILE} (${err.message}); starting empty.`);
  }
}
load();

function save() {
  dirty = true;
  timer ??= setTimeout(flush, 2000);
}

/** Writes now (also on shutdown). */
export async function flush() {
  clearTimeout(timer);
  timer = null;
  if (!dirty) return;
  dirty = false;
  try {
    mkdirSync(config.dataDir, { recursive: true });
    const tmp = `${FILE}.tmp`;
    await writeFile(tmp, JSON.stringify({ users: [...users.values()] }));
    await rename(tmp, FILE);
  } catch (err) {
    console.warn(`Could not save ${FILE}: ${err.message}`);
  }
}

const fresh = (id) => ({
  id,
  chatId: id,
  firstName: null,
  address: null, // null (use their name) | "king" | "queen" | "boss"
  daily: Object.fromEntries(DAILY_KINDS.map((k) => [k, true])),
  lastSeen: 0,
  lastSent: {}, // kind -> "YYYY-MM-DD" (local day) or a timestamp for nudges
  sentToday: { day: null, count: 0 },
  ignoredNudges: 0,
  blocked: false,
});

/** Someone used the bot (private chat): remember them, and reset their nudge count. */
export function touch(from, chatId) {
  if (!from || from.is_bot) return null;
  const u = users.get(from.id) ?? fresh(from.id);
  u.chatId = chatId ?? u.chatId;
  u.firstName = from.first_name ?? u.firstName;
  u.lastSeen = Date.now();
  u.ignoredNudges = 0;
  u.blocked = false;
  users.set(u.id, u);
  save();
  return u;
}

export const getUser = (id) => users.get(id) ?? null;
export const allUsers = () => [...users.values()];
export const userCount = () => users.size;

/** Changes a user and saves. */
export function updateUser(id, change) {
  const u = users.get(id);
  if (!u) return null;
  change(u);
  save();
  return u;
}

/** What Jackson calls them: their choice (king / queen / boss), else their first name. */
export const callName = (u) => u?.address ?? u?.firstName ?? "boss";
