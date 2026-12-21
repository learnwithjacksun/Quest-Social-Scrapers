import { randomBytes } from "node:crypto";

/**
 * Posts waiting for the user's choice, kept in memory. Telegram's callback_data holds 64 bytes,
 * so the buttons carry a short id and the media manifest stays here.
 */

const TTL_MS = 15 * 60 * 1000; // a little under the gateway's 30-minute signed links

const store = new Map();

export function putPending(entry) {
  sweep();
  const id = randomBytes(6).toString("base64url");
  store.set(id, { ...entry, createdAt: Date.now() });
  return id;
}

/** Removes and returns the entry, or null when it is unknown or too old. */
export function takePending(id) {
  const entry = store.get(id);
  store.delete(id);
  if (!entry || Date.now() - entry.createdAt > TTL_MS) return null;
  return entry;
}

export function peekPending(id) {
  const entry = store.get(id);
  if (!entry || Date.now() - entry.createdAt > TTL_MS) return null;
  return entry;
}

function sweep() {
  const now = Date.now();
  for (const [id, entry] of store) {
    if (now - entry.createdAt > TTL_MS) store.delete(id);
  }
}

/** One job at a time per user. */
const busy = new Set();

export function tryLock(userId) {
  if (busy.has(userId)) return false;
  busy.add(userId);
  return true;
}

export function unlock(userId) {
  busy.delete(userId);
}

// ---- AI ---------------------------------------------------------------------------------------

/** Captions that carry a ✨ Paraphrase button. Kept for 6 hours, at most 2000. */
const CAPTION_TTL_MS = 6 * 60 * 60 * 1000;
const CAPTION_MAX = 2000;
const captions = new Map();

export function putCaption(entry) {
  const now = Date.now();
  for (const [id, c] of captions) {
    if (now - c.createdAt > CAPTION_TTL_MS || captions.size >= CAPTION_MAX) captions.delete(id);
    else break; // Map keeps insertion order: the rest are newer
  }
  const id = randomBytes(6).toString("base64url");
  captions.set(id, { ...entry, createdAt: now });
  return id;
}

export function getCaption(id) {
  const c = captions.get(id);
  if (!c || Date.now() - c.createdAt > CAPTION_TTL_MS) return null;
  return c;
}

/** Each person's recent chat with Jackson. Forgotten after 24 idle hours (and on restart); the last 20 turns are kept. */
const HISTORY_IDLE_MS = 24 * 60 * 60 * 1000;
const HISTORY_TURNS = 20; // every turn is re-sent with each message: longer memory, a few more tokens
const histories = new Map();

export function getHistory(userId) {
  const h = histories.get(userId);
  if (!h || Date.now() - h.updatedAt > HISTORY_IDLE_MS) return [];
  return h.turns;
}

/** Adds the user's message and Jackson's answer together, so the history always alternates. */
export function pushExchange(userId, userText, modelText) {
  const turns = [...getHistory(userId), { role: "user", text: userText }, { role: "model", text: modelText }];
  histories.set(userId, { turns: turns.slice(-HISTORY_TURNS), updatedAt: Date.now() });
}

export function clearHistory(userId) {
  histories.delete(userId);
}

/** AI calls per person: at most 20 in any 10 minutes, to protect the AI quota. */
const AI_WINDOW_MS = 10 * 60 * 1000;
const AI_MAX = 20;
const aiUse = new Map();

export function allowAi(userId) {
  const now = Date.now();
  const recent = (aiUse.get(userId) ?? []).filter((t) => now - t < AI_WINDOW_MS);
  if (recent.length >= AI_MAX) {
    aiUse.set(userId, recent);
    return false;
  }
  recent.push(now);
  aiUse.set(userId, recent);
  return true;
}

/** Search results waiting for a ⬇️ tap. Kept 30 minutes. */
const RESULTS_TTL_MS = 30 * 60 * 1000;
const results = new Map();

export function putResults(entry) {
  const now = Date.now();
  for (const [id, r] of results) if (now - r.createdAt > RESULTS_TTL_MS) results.delete(id);
  const id = randomBytes(6).toString("base64url");
  results.set(id, { ...entry, createdAt: now });
  return id;
}

export function getResults(id) {
  const r = results.get(id);
  if (!r || Date.now() - r.createdAt > RESULTS_TTL_MS) return null;
  return r;
}

/** Text a 🔎 Search button stands for (offered when the AI couldn't answer). Kept 30 minutes. */
const queries = new Map();

export function putQuery(entry) {
  const now = Date.now();
  for (const [id, q] of queries) if (now - q.createdAt > RESULTS_TTL_MS) queries.delete(id);
  const id = randomBytes(6).toString("base64url");
  queries.set(id, { ...entry, createdAt: now });
  return id;
}

export function getQuery(id) {
  const q = queries.get(id);
  if (!q || Date.now() - q.createdAt > RESULTS_TTL_MS) return null;
  return q;
}

/** Downloaded posts that carry 📝 Transcript / 💬 Vibe check buttons. Kept 6 hours. */
const POST_TTL_MS = 6 * 60 * 60 * 1000;
const posts = new Map();

export function putPost(entry) {
  const now = Date.now();
  for (const [id, p] of posts) {
    if (now - p.createdAt > POST_TTL_MS || posts.size >= 2000) posts.delete(id);
    else break;
  }
  const id = randomBytes(6).toString("base64url");
  posts.set(id, { ...entry, createdAt: now });
  return id;
}

export function getPostEntry(id) {
  const p = posts.get(id);
  if (!p || Date.now() - p.createdAt > POST_TTL_MS) return null;
  return p;
}
