// Saves real scraper responses to test/fixtures/<platform>/<name>.json, so the
// normalizer tests run against what the scrapers actually return.
//
//   npm run dev:all              (in another terminal: scrapers on :8001-8005)
//   node scripts/capture-fixtures.mjs [platform ...]
//
// Re-run after `node tools/update-scrapers.mjs`, then `npm test`: a failing
// normalizer test means a scraper changed its output shape.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures");
const PORTS = { tiktok: 8001, youtube: 8002, twitter: 8003, instagram: 8004, threads: 8005 };

// name -> [path, params]. Steps may read ids out of earlier captures.
const PLAN = {
  tiktok: [
    ["profile", "/users/profile", { user: "tiktok" }],
    ["user_posts", "/users/videos", { user: "tiktok" }],
    ["post", "/videos/details", (c) => ({ video: c.user_posts?.videos?.[0]?.id ?? "7692114317151423775" })],
    ["comments", "/videos/comments", (c) => ({ video: c.user_posts?.videos?.[0]?.id ?? "7692114317151423775" })],
    ["search", "/search/videos", { query: "nasa" }],
    ["media", "/videos/media", { video: "7692114317151423775" }],
    ["media_photo", "/videos/media", (c) => ({ video: c.user_posts?.videos?.find((v) => v.images?.length)?.id ?? "7692114317151423775" })],
  ],
  youtube: [
    ["profile", "/channels/details", { channel: "@NASA" }],
    ["user_posts", "/channels/videos", { channel: "@NASA" }],
    ["post", "/videos/details", { video: "kJQP7kiw5Fk" }],
    ["comments", "/videos/comments", { video: "kJQP7kiw5Fk" }],
    ["search", "/search", { query: "lofi", type: "video" }],
    ["resolve", "/resolve", { link: "https://www.youtube.com/@NASA" }],
    ["media", "/videos/streams", { video: "kJQP7kiw5Fk" }],
  ],
  twitter: [
    ["profile", "/users/profile", { user: "nasa" }],
    ["user_posts", "/users/tweets", { user: "nasa" }],
    ["post", "/tweets/details", (c) => ({ tweet: firstTweetId(c.user_posts) ?? "1585841080431321088" })],
    ["comments", "/tweets/replies", (c) => ({ tweet: firstTweetId(c.user_posts) ?? "1585841080431321088" })],
    ["media", "/tweets/details", { tweet: "1671370010743263233" }], // a tweet with a video
  ],
  instagram: [
    ["profile", "/users/profile", { user: "nasa" }],
    ["user_posts", "/users/posts", { user: "nasa" }],
    ["post", "/posts/details", (c) => ({ post: c.user_posts?.posts?.[0]?.code ?? "DgqSvVqn29N" })],
    ["comments", "/posts/comments", (c) => ({ post: c.user_posts?.posts?.[0]?.code ?? "DgqSvVqn29N" })],
    ["search", "/search/keywords", { query: "space" }],
    ["media", "/posts/media", (c) => ({ post: c.user_posts?.posts?.find((p) => p.type === "carousel")?.code ?? "DgqSvVqn29N" })],
    ["media_reel", "/posts/media", (c) => ({ post: c.search?.posts?.find((p) => p.product_type === "reel")?.code ?? "DU5qwppklqM" })],
  ],
  threads: [
    ["profile", "/users/profile", { user: "zuck" }],
    ["user_posts", "/users/threads", { user: "zuck" }],
    ["post", "/posts/details", (c) => ({ post: c.user_posts?.threads?.[0]?.posts?.[0]?.code ?? "Dgps-VkkfXs" })],
    ["comments", "/posts/replies", (c) => ({ post: c.user_posts?.threads?.[0]?.posts?.[0]?.code ?? "Dgps-VkkfXs" })],
    ["search", "/search/posts", { query: "ai" }],
    ["media", "/posts/media", (c) => ({ post: c.user_posts?.threads?.[0]?.posts?.[0]?.code ?? "Dgps-VkkfXs" })],
  ],
};

function firstOf(obj, keys) {
  for (const k of keys) if (Array.isArray(obj?.[k]) && obj[k].length) return obj[k][0];
  return undefined;
}
function firstTweetId(page) {
  const t = firstOf(page, ["tweets", "items"]);
  return t?.id;
}

const only = process.argv.slice(2);
for (const [platform, steps] of Object.entries(PLAN)) {
  if (only.length && !only.includes(platform)) continue;
  mkdirSync(join(out, platform), { recursive: true });
  const captured = {};
  for (const [name, path, params] of steps) {
    const query = new URLSearchParams(typeof params === "function" ? params(captured) : params);
    const url = `http://localhost:${PORTS[platform]}${path}?${query}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      const body = await res.json();
      if (!res.ok) {
        console.log(`${platform}/${name}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 160)}`);
        continue;
      }
      captured[name] = body;
      writeFileSync(join(out, platform, `${name}.json`), JSON.stringify({ request: `${path}?${query}`, response: body }, null, 2) + "\n");
      console.log(`${platform}/${name}: ok`);
    } catch (err) {
      console.log(`${platform}/${name}: ${err.message}`);
    }
  }
}
