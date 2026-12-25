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

// ---- the web (DuckDuckGo / Yandex): web pages, images, news, places --------------------------

const ENGINE = "google|the web|web|online|the internet|internet|duckduckgo|duck duck go|ddg|yandex";
const IMAGE_WORDS = "pictures?|pics?|images?|photos?|wallpapers?";
/** Words that make "<thing> in <place>" a places search ("restaurants in Lagos"), not "videos in Spanish". */
const PLACE_WORDS =
  "restaurants?|hotels?|bars?|clubs?|lounges?|cafes?|caf[ée]s?|coffee(?: shops?)?|pharmac(?:y|ies)|chemists?|hospitals?|clinics?|gyms?|banks?|atms?|supermarkets?|malls?|shops?|stores?|markets?|pizza|burgers?|shawarma|suya|food|eateries|eatery|spas?|salons?|barbers?|cinemas?|parks?|petrol stations?|gas stations?|filling stations?|fuel stations?|mechanics?|schools?|churches|mosques?|bakery|bakeries|laundry|laundromats?";
const NEAR_ME = /^(?:me|here|my location|my area|where i am)$/i;

/**
 * Plain requests for the open web, no AI:
 *   "search the web for cheap flights", "google best phones 2026", "look up jollof online",
 *   "pictures of sunsets", "cat wallpapers", "news about Lagos", "Arsenal news",
 *   "pizza near me", "hotels near Lekki", "restaurants in Abuja".
 * Returns { kind: "web" | "images" | "news" | "videos" | "places", query, nearMe? } or null.
 * A social platform named in the text ("cat pics on Instagram") is left to parseSearchIntent.
 */
export function parseWebIntent(raw) {
  const text = clean(String(raw ?? "")).slice(0, 200);
  if (!text || text.startsWith("/")) return null;
  let rest = clean(text.replace(POLITE, ""));
  const social = new RegExp(`\\b(?:on|from|in|via)\\s+(?:${PLATFORM_WORD})\\b`, "i").test(rest) || new RegExp(`^(?:${PLATFORM_WORD})\\b`, "i").test(rest);
  const ok = (q) => q && q.length >= 2 && q.length <= 120 && q.split(" ").length <= 14 && !/^(?:a|an|the|me|some|it|this|that)$/i.test(q);

  // places: "where is the nearest ATM", "where can I find suya near me", "<what> near me",
  // "<what> near <where>", "<place words> in <where>"
  const nearest = rest.match(/^(?:where(?:'s| is| are)\s+)?(?:the\s+)?(?:nearest|closest)\s+(.+?)\??$/i);
  if (nearest && !social) {
    const what = clean(nearest[1].replace(/\s+(?:to me|around here|here)$/i, ""));
    if (what.length >= 2) return { kind: "places", query: what, nearMe: true };
  }
  rest = rest.replace(/^where\s+(?:can|do|could|should)\s+i\s+(?:find|get|buy|eat)\s+/i, "find ").replace(/\?$/, "");
  const near = rest.replace(VERB, "").replace(WEAK_VERB, "").match(/^(?:(?:some|a|an|the|any|good|best|nice|cheap)\s+)*(.+?)\s+(?:nearby|near|around|close to)\b\s*(.*)$/i);
  if (near && !social) {
    const what = clean(near[1]);
    const where = clean(near[2] ?? "");
    // "is pizza near me open?": a question about a place, not a search
    if (QUESTION.test(rest) || /^me\s+\S/i.test(where)) return null;
    if (ok(what) && (!where || NEAR_ME.test(where))) return { kind: "places", query: what, nearMe: true };
    if (ok(what) && where) return { kind: "places", query: `${what} in ${where}` };
  }
  const placesIn = rest.replace(VERB, "").replace(WEAK_VERB, "").match(new RegExp(`^(?:(?:some|good|best|nice|cheap|the)\\s+)*((?:[\\p{L}-]+\\s+){0,2}(?:${PLACE_WORDS}))\\s+in\\s+(.+)$`, "iu"));
  if (placesIn && !social && ok(placesIn[2])) return { kind: "places", query: `${clean(placesIn[1])} in ${clean(placesIn[2])}` };

  // news: "news about X", "latest news on X", "what's the news in X", "X news"
  const news =
    rest.match(/^(?:what(?:'s| is)\s+)?(?:the\s+)?(?:latest\s+|breaking\s+|recent\s+|any\s+)?(?:news|headlines)\s+(?:about|on|from|in|for|of)\s+(.+)$/i) ??
    rest.replace(VERB, "").match(/^(?:the\s+)?(?:latest\s+|recent\s+)?(?:news|headlines)\s+(?:about|on|from|in|for|of)\s+(.+)$/i) ??
    rest.replace(VERB, "").match(/^(?:(?:the\s+)?latest\s+)?(.+?)\s+(?:news|headlines)$/i);
  if (news && !social && ok(clean(news[1])) && clean(news[1]).split(" ").length <= 6) return { kind: "news", query: clean(news[1]) };

  // images: "pictures of X", "show me photos of X", "X wallpapers"
  if (!social) {
    const body = rest.replace(VERB, "").replace(WEAK_VERB, "").replace(/^(?:some|a few|a couple of|the)\s+/i, "");
    const img =
      body.match(new RegExp(`^(?:${IMAGE_WORDS})\\s+(?:of|about|for|with|showing)\\s+(.+)$`, "i")) ??
      body.match(new RegExp(`^(.+?)\\s+(?:${IMAGE_WORDS})$`, "i"));
    const hasAsk = VERB.test(rest) || WEAK_VERB.test(rest) || new RegExp(`^(?:${IMAGE_WORDS})\\b`, "i").test(rest) || /wallpapers?$/i.test(rest);
    if (img && hasAsk && ok(clean(img[1])) && !QUESTION.test(text)) return { kind: "images", query: clean(img[1]).replace(/^(?:some|a|an|the)\s+/i, "") };
  }

  // web: "search the web for X", "google X", "look up X online", "X on google"
  const lead = rest.match(new RegExp(`^(?:search|look\\s*up|lookup|check|find)\\s+(?:on\\s+)?(?:${ENGINE})\\s+(?:for\\s+)?(.+)$`, "i")) ?? rest.match(/^(?:google|duckduckgo|ddg|yandex)\s+(.+)$/i);
  const tail = rest.match(new RegExp(`^(?:search(?: for)?|look\\s*up|lookup|find|check)\\s+(.+?)\\s+(?:on|in|via)?\\s*(?:${ENGINE})$`, "i"));
  const bare = rest.match(/^(.+?)\s+(?:on|via)\s+(?:google|duckduckgo|yandex|the web|the internet)$/i);
  const web = lead ?? tail ?? bare;
  if (web && ok(clean(web[1]))) {
    const query = clean(web[1]);
    const vids = query.match(/^(?:videos?|clips?)\s+(?:of|about|on|for)\s+(.+)$/i);
    if (vids) return { kind: "videos", query: clean(vids[1]) };
    const pics = query.match(new RegExp(`^(?:${IMAGE_WORDS})\\s+(?:of|about|for)\\s+(.+)$`, "i"));
    if (pics) return { kind: "images", query: clean(pics[1]) };
    const headlines = query.match(/^(?:news|headlines)\s+(?:about|on|for|of)\s+(.+)$/i);
    if (headlines) return { kind: "news", query: clean(headlines[1]) };
    return { kind: "web", query };
  }
  return null;
}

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
