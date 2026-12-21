/**
 * Recognises plain search requests without any AI, so search works even when the AI is down:
 *   "find funny cat videos on tiktok", "show me cooking videos", "search lofi on youtube",
 *   "tiktok videos of dancing dogs", "cats on tiktok", "#fyp"
 * Returns { query, platform } (platform: tiktok | youtube | instagram | threads | x | all) or null.
 */

const PLATFORMS = [
  [/^(?:tik ?tok|tt)$/i, "tiktok"],
  [/^(?:you ?tube|yt)$/i, "youtube"],
  [/^(?:instagram|insta|ig)$/i, "instagram"],
  [/^threads$/i, "threads"],
  [/^(?:twitter|x)$/i, "x"],
];
const PLATFORM_WORD = "tik ?tok|tt|you ?tube|yt|instagram|insta|ig|threads|twitter|x";

export function platformFromWord(word) {
  for (const [re, id] of PLATFORMS) if (re.test(word.trim())) return id;
  return null;
}

const POLITE = /^(?:(?:hey|hi|yo|hello|jackson|please|pls|plz|kindly|abeg|bro|guy|can you|could you|would you|will you|help me|u)[\s,!.]+)*/i;
/** Clearly a search on their own. */
const VERB = /^(?:find(?: me)?|search(?: for)?|look(?:ing)? (?:for|up)|show(?: me)?|fetch(?: me)?|pull up|i(?:'d| would)? (?:like|love) to see|i (?:want|need) to see|i wanna see|let me see)\b[\s,:]*/i;
/** A search only when the message also names content (videos, reels…) or a platform: "I want to sleep" isn't one. */
const WEAK_VERB = /^(?:get(?: me)?|bring(?: me)?|send(?: me)?|give me|i(?:'m| am)? (?:want|need|looking for)|any)\b[\s,:]*/i;
const CONTENT = "videos?|vids?|posts?|reels?|shorts?|clips?|tiktoks?|content|pics?|photos?|pictures?|images?|memes?";
const QUESTION = /^(?:is|are|do|does|did|can|could|what|what's|whats|why|how|who|when|where|will|should|which)\b/i;

const clean = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/^[\s,:-]+|[\s,.!?:-]+$/g, "")
    .replace(/\s+(?:please|pls|plz|for me|abeg)$/i, "")
    .trim();

export function parseSearchIntent(raw) {
  const text = clean(String(raw ?? "")).slice(0, 200);
  if (!text || text.startsWith("/")) return null;

  // only hashtags: "#fyp #cats"
  if (/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(text)) return { query: text, platform: "all" };

  let rest = text.replace(POLITE, "");
  const strong = VERB.test(rest);
  const weak = !strong && WEAK_VERB.test(rest);
  rest = rest.replace(strong ? VERB : WEAK_VERB, "");
  const namesContent = new RegExp(`\\b(?:${CONTENT})\\b`, "i").test(rest) || new RegExp(`\\b(?:${PLATFORM_WORD})\\b`, "i").test(rest);
  const hasVerb = strong || (weak && namesContent);

  // "... on tiktok", "... from youtube", "... in instagram"
  let platform = null;
  const where = new RegExp(`\\s*\\b(?:on|from|in|via)\\s+(${PLATFORM_WORD})\\b`, "i");
  const m = rest.match(where);
  if (m) {
    platform = platformFromWord(m[1]);
    rest = rest.replace(where, " ");
  }
  // "tiktok videos of ..." (platform first)
  const lead = rest.match(new RegExp(`^(${PLATFORM_WORD})\\s+(?=${CONTENT}|\\S)`, "i"));
  if (!platform && lead && (hasVerb || new RegExp(`^(${PLATFORM_WORD})\\s+(?:${CONTENT})\\b`, "i").test(rest))) {
    platform = platformFromWord(lead[1]);
    rest = rest.slice(lead[0].length);
  }

  // "some funny videos of cats" -> "funny cats"; "videos about cooking" -> "cooking"
  rest = rest
    .replace(/^(?:some|a few|a couple of|a|an|the|me)\s+/i, "")
    .replace(new RegExp(`\\b(?:${CONTENT})\\b\\s*(?:of|about|on|for|with|showing|where)?\\s*`, "gi"), " ");
  const query = clean(rest);

  if (!query || query.length > 80 || query.split(" ").length > 10) return null;
  if (hasVerb) return { query, platform: platform ?? "all" };
  // no verb: only a short "<topic> on <platform>" that isn't a question
  if (platform && !QUESTION.test(text) && !text.includes("?") && query.split(" ").length <= 6) return { query, platform };
  return null;
}
