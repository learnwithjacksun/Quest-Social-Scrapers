import { createHash } from "node:crypto";
import { config } from "./config.js";
import { chatInstructions, rewriteInstructions, translateInstructions } from "./persona.js";

/**
 * Google Gemini (REST generateContent). Optional: everything here is off without GEMINI_API_KEY.
 *
 * Keeping usage down:
 * - one call per action; menus and buttons cost nothing, search rides on the chat call
 * - thinking is asked to stay low (thinking tokens are billed as output)
 * - rewrites and translations are cached, so the same request is answered for free
 * - a daily cap for the whole bot (AI_DAILY_LIMIT) on top of the per-person limit
 */

const TIMEOUT_MS = 60_000;

export const aiState = {
  enabled: Boolean(config.geminiKey) && config.aiDailyLimit > 0,
  model: config.geminiModel,
  /** Set when the model refuses thinkingConfig, so it isn't sent again. */
  noThinkingConfig: false,
};

export class AiError extends Error {
  /** code: blocked | rate_limited | daily_limit | bad_key | model_not_found | empty | network | failed */
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---- usage ------------------------------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);
const usage = { day: today(), calls: 0, cached: 0, inputTokens: 0, outputTokens: 0 };

function rollDay() {
  const d = today();
  if (usage.day !== d) Object.assign(usage, { day: d, calls: 0, cached: 0, inputTokens: 0, outputTokens: 0 });
}

/** Today's Gemini use (UTC day), for /usage. */
export function usageToday() {
  rollDay();
  return { ...usage, limit: config.aiDailyLimit };
}

// ---- HTTP -------------------------------------------------------------------------------------

async function call(path, init = {}) {
  let res;
  try {
    res = await fetch(`${config.geminiBaseUrl}${path}`, {
      ...init,
      headers: { "x-goog-api-key": config.geminiKey, "content-type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new AiError("network", err?.name === "TimeoutError" ? "Gemini took too long" : `Could not reach Gemini: ${err?.message ?? err}`);
  }
  const body = await res.json().catch(() => null);
  if (res.ok) return body;
  const message = body?.error?.message ?? `Gemini answered ${res.status}`;
  if (res.status === 429) throw new AiError("rate_limited", message);
  if (res.status === 404) throw new AiError("model_not_found", message);
  if (res.status === 403 || /api key/i.test(message)) throw new AiError("bad_key", message);
  throw new AiError("failed", message);
}

/**
 * One generateContent call. turns: [{ role: "user" | "model", text }].
 * Returns { text, functionCall } (functionCall: { name, args } when the model called a tool).
 */
export async function generate({ system, turns, temperature = 0.8, maxOutputTokens = 2048, tools = null }) {
  rollDay();
  if (usage.calls >= config.aiDailyLimit) throw new AiError("daily_limit", `Daily AI limit of ${config.aiDailyLimit} reached`);

  const request = (withThinking) => ({
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(withThinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
    },
    ...(tools ? { tools: [{ functionDeclarations: tools }] } : {}),
  });
  const path = `/models/${encodeURIComponent(aiState.model)}:generateContent`;

  usage.calls += 1;
  let body;
  try {
    body = await call(path, { method: "POST", body: JSON.stringify(request(!aiState.noThinkingConfig)) });
  } catch (err) {
    // older models don't know thinkingLevel: remember, and ask again without it
    if (err.code !== "failed" || !/thinking/i.test(err.message) || aiState.noThinkingConfig) throw err;
    aiState.noThinkingConfig = true;
    console.warn(`${aiState.model} doesn't take thinkingConfig; sending without it from now on.`);
    body = await call(path, { method: "POST", body: JSON.stringify(request(false)) });
  }

  usage.inputTokens += body?.usageMetadata?.promptTokenCount ?? 0;
  usage.outputTokens += (body?.usageMetadata?.candidatesTokenCount ?? 0) + (body?.usageMetadata?.thoughtsTokenCount ?? 0);

  if (body?.promptFeedback?.blockReason) throw new AiError("blocked", body.promptFeedback.blockReason);
  const candidate = body?.candidates?.[0];
  if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(candidate?.finishReason)) {
    throw new AiError("blocked", candidate.finishReason);
  }
  const parts = (candidate?.content?.parts ?? []).filter((p) => !p.thought);
  const functionCall = parts.find((p) => p.functionCall)?.functionCall ?? null;
  const text = parts
    .filter((p) => typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text && !functionCall) throw new AiError("empty", `No text in the answer (${candidate?.finishReason ?? "no candidate"})`);
  return { text, functionCall };
}

/** Telegram gets plain text: drop the Markdown the model sometimes writes anyway. */
export function plain(text) {
  return text
    .replace(/\*\*(.+?)\*\*/gs, "$1")
    .replace(/__(.+?)__/gs, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*-]\s+/gm, "• ")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

// ---- caption tools ----------------------------------------------------------------------------

/** Rewrites and translations, kept 6 hours (at most 1000), so asking twice costs nothing. */
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 1000;
const cache = new Map();

async function cached(key, fresh, make) {
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_TTL_MS) {
    usage.cached += 1;
    return hit.text;
  }
  const text = await make();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { text, at: Date.now() });
  return text;
}

const hash = (s) => createHash("sha256").update(s).digest("base64url").slice(0, 22);

async function captionTask(system, caption, temperature) {
  const { text } = await generate({
    system,
    turns: [{ role: "user", text: `<caption>\n${caption}\n</caption>` }],
    temperature,
    maxOutputTokens: 4096,
  });
  return plain(text.replace(/^<caption>\s*|\s*<\/caption>$/g, ""));
}

/** style: a key of STYLES. fresh: skip the cache (🔁 Another take). */
export function rewrite(caption, style, { fresh = false } = {}) {
  return cached(`r:${style}:${hash(caption)}`, fresh, () => captionTask(rewriteInstructions(style), caption, 1));
}

/** languageLabel: "French", "Español", ... */
export function translate(caption, languageCode, languageLabel) {
  return cached(`t:${languageCode}:${hash(caption)}`, false, () => captionTask(translateInstructions(languageLabel), caption, 0.3));
}

// ---- chat -------------------------------------------------------------------------------------

export const SEARCH_PLATFORMS = ["tiktok", "youtube", "instagram", "threads", "all"];

const SEARCH_TOOL = {
  name: "search_posts",
  description: "Find social media posts or videos about a topic, so the person can pick some to download.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "What to search for, in a few keywords" },
      platform: { type: "string", enum: SEARCH_PLATFORMS, description: "Where to search. all = every platform" },
    },
    required: ["query", "platform"],
  },
};

/**
 * Jackson's answer to the conversation so far (history ends with the user's message).
 * Returns { text } or, when the person asked to find posts, { search: { query, platform } }.
 */
export async function reply(history, firstName) {
  const { text, functionCall } = await generate({
    system: chatInstructions(firstName),
    turns: history,
    temperature: 0.9,
    maxOutputTokens: 1024,
    tools: [SEARCH_TOOL],
  });
  if (functionCall?.name === "search_posts") {
    const query = String(functionCall.args?.query ?? "").trim();
    const platform = SEARCH_PLATFORMS.includes(functionCall.args?.platform) ? functionCall.args.platform : "all";
    if (query) return { search: { query, platform } };
  }
  if (!text) throw new AiError("empty", "Only a function call without usable arguments");
  return { text: plain(text) };
}

// ---- startup ----------------------------------------------------------------------------------

/**
 * Checks the key and the model once at start. A wrong key or an unknown model turns AI off
 * (with a clear log line) instead of failing on every message. A network problem leaves it on.
 */
export async function verifyAi() {
  if (!aiState.enabled) return;
  try {
    await call(`/models/${encodeURIComponent(aiState.model)}`);
  } catch (err) {
    if (err.code === "model_not_found") {
      console.error(`Gemini has no model "${aiState.model}". Set GEMINI_MODEL in .env to one listed at https://ai.google.dev/gemini-api/docs/models. AI is off.`);
      aiState.enabled = false;
    } else if (err.code === "bad_key") {
      console.error(`Gemini refused the key (${err.message}). Check GEMINI_API_KEY. AI is off.`);
      aiState.enabled = false;
    } else {
      console.warn(`Could not check the Gemini model (${err.message}). AI stays on.`);
    }
  }
}
