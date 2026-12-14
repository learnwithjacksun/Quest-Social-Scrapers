/**
 * Converters against real scraper answers (test/fixtures, captured with
 * scripts/capture-fixtures.mjs). After updating the scrapers, re-capture and
 * run these: a failure means a scraper changed its output shape.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detect } from "../src/unified/detect.js";
import { NORMALIZERS } from "../src/unified/operations.js";
import type { Comment, Page, PlatformId, Post, Profile } from "../src/unified/types.js";

const fixture = (platform: string, name: string): any => {
  const path = new URL(`./fixtures/${platform}/${name}.json`, import.meta.url);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).response : undefined;
};

const PROFILE_KEYS = ["platform", "id", "username", "name", "bio", "avatar", "banner", "website", "url", "verified", "private", "created_at", "stats"];
const POST_KEYS = ["platform", "id", "url", "type", "is_short_form", "title", "text", "language", "created_at", "created_text", "author", "stats", "thumbnail", "duration_seconds", "media", "hashtags", "mentions", "is_reply"];
const COMMENT_KEYS = ["platform", "id", "post_id", "parent_id", "url", "text", "created_at", "created_text", "author", "stats", "is_pinned"];

function checkProfile(p: Profile, platform: PlatformId) {
  expect(Object.keys(p)).toEqual(PROFILE_KEYS);
  expect(p.platform).toBe(platform);
  expect(p.id).toMatch(/\S/);
  expect(p.username).toMatch(/\S/);
  expect(p.url).toMatch(/^https:\/\//);
  expect(p.stats.followers).toBeGreaterThan(0);
  for (const v of Object.values(p.stats)) expect(v === null || typeof v === "number").toBe(true);
}

function checkPost(p: Post, platform: PlatformId) {
  expect(Object.keys(p)).toEqual(POST_KEYS);
  expect(p.platform).toBe(platform);
  expect(p.id).toMatch(/\S/);
  expect(p.url).toMatch(/^https:\/\//);
  expect(["video", "image", "carousel", "text"]).toContain(p.type);
  expect(p.created_at ?? p.created_text ?? "unknown").toBeTruthy();
  if (p.created_at) expect(Number.isNaN(Date.parse(p.created_at))).toBe(false);
  for (const v of Object.values(p.stats)) expect(v === null || typeof v === "number").toBe(true);
  for (const m of p.media) {
    expect(["image", "video", "gif"]).toContain(m.type);
    expect(Object.keys(m)).toEqual(["type", "url", "thumbnail", "width", "height", "duration_seconds"]);
  }
  expect(Array.isArray(p.hashtags) && p.hashtags.every((h) => typeof h === "string" && !h.startsWith("#"))).toBe(true);
  expect(Array.isArray(p.mentions) && p.mentions.every((m) => typeof m === "string" && !m.startsWith("@"))).toBe(true);
  if (p.author) expect(p.author.id ?? p.author.username).toBeTruthy();
}

function checkComment(c: Comment, platform: PlatformId) {
  expect(Object.keys(c)).toEqual(COMMENT_KEYS);
  expect(c.platform).toBe(platform);
  expect(c.id).toMatch(/\S/);
  expect(typeof c.text === "string" || c.text === null).toBe(true);
  expect(c.author?.username ?? c.author?.id).toBeTruthy();
}

function checkPage<T>(page: Page<T>, platform: PlatformId, check: (x: T, p: PlatformId) => void) {
  expect(page.platform).toBe(platform);
  expect(page.items.length).toBeGreaterThan(0);
  expect(page.count).toBe(page.items.length);
  if (page.has_more) expect(page.next_cursor).toBeTruthy();
  for (const item of page.items) check(item, platform);
}

const PLATFORMS: PlatformId[] = ["tiktok", "youtube", "twitter", "instagram", "threads"];

describe.each(PLATFORMS)("%s converters (real samples)", (platform) => {
  const n = NORMALIZERS[platform];
  const run = (name: string, fn: (raw: any) => void) =>
    (fixture(platform, name) ? it : it.skip)(name, () => fn(fixture(platform, name)));

  run("profile", (raw) => checkProfile(n.profile(raw), platform));
  run("post", (raw) => checkPost(n.post(raw), platform));
  run("user_posts", (raw) => checkPage(n.userPosts(raw), platform, checkPost));
  run("comments", (raw) => checkPage(n.comments(raw), platform, checkComment));
  if (n.search) run("search", (raw) => checkPage(n.search!(raw), platform, checkPost));
});

describe("spot checks", () => {
  it("tiktok: profile and video fields land in the right places", () => {
    const p = NORMALIZERS.tiktok.profile(fixture("tiktok", "profile"));
    expect(p).toMatchObject({ username: "tiktok", name: "TikTok", verified: true });
    expect(p.stats.likes).toBeGreaterThan(p.stats.followers!);

    const raw = fixture("tiktok", "user_posts").videos[0];
    const post = NORMALIZERS.tiktok.post(raw);
    expect(post).toMatchObject({ id: raw.id, text: raw.description, is_short_form: true });
    expect(post.stats.views).toBe(raw.stats.play_count);
    expect(post.author?.username).toBe("tiktok");
    expect(post.hashtags).toEqual(raw.hashtags.map((h: any) => h.name));
  });

  it("tiktok: photo posts become image / carousel media", () => {
    const raw = fixture("tiktok", "user_posts").videos.find((v: any) => v.images.length);
    if (!raw) return;
    const post = NORMALIZERS.tiktok.post(raw);
    expect(post.type).toBe(raw.images.length > 1 ? "carousel" : "image");
    expect(post.media.every((m) => m.type === "image" && m.url)).toBe(true);
  });

  it("youtube: channel stats and video details", () => {
    const p = NORMALIZERS.youtube.profile(fixture("youtube", "profile"));
    expect(p).toMatchObject({ username: "NASA", name: "NASA" });
    expect(p.stats.views).toBeGreaterThan(0);

    const v = NORMALIZERS.youtube.post(fixture("youtube", "post"));
    expect(v).toMatchObject({ id: "kJQP7kiw5Fk", type: "video", is_short_form: false });
    expect(v.stats.likes).toBeGreaterThan(0);
    expect(v.created_at).toMatch(/^\d{4}-/);
    expect(v.author?.username).toBe("LuisFonsiVEVO");
  });

  it("youtube: channel video lists carry the channel as author and relative time", () => {
    const page = NORMALIZERS.youtube.userPosts(fixture("youtube", "user_posts"));
    expect(page.items[0]!.author?.username).toBe("NASA");
    expect(page.items[0]!.created_text).toMatch(/ago/);
  });

  it("twitter: profile and tweet", () => {
    const p = NORMALIZERS.twitter.profile(fixture("twitter", "profile"));
    expect(p).toMatchObject({ username: "NASA", verified: true, private: false });
    const t = NORMALIZERS.twitter.post(fixture("twitter", "post"));
    expect(t).toMatchObject({ id: "1585841080431321088", text: "the bird is freed", type: "text" });
    expect(t.stats.reposts).toBeGreaterThan(0);
  });

  it("instagram: list item is a full post (details use the same parser)", () => {
    const raw = fixture("instagram", "user_posts").posts[0];
    const post = NORMALIZERS.instagram.post(raw);
    expect(post).toMatchObject({ id: raw.id, url: raw.link, author: { username: "nasa" } });
    expect(post.stats.likes).toBe(raw.stats.like_count);
    if (raw.type === "carousel") expect(post.type).toBe("carousel");
  });

  it("instagram: reels are short-form videos with a file link", () => {
    const raw = fixture("instagram", "search").posts.find((p: any) => p.product_type === "reel");
    if (!raw) return;
    const post = NORMALIZERS.instagram.post(raw);
    expect(post).toMatchObject({ type: "video", is_short_form: true });
    expect(post.media[0]?.url).toMatch(/^https:/);
  });

  it("threads: list items are thread roots; replies carry the parent post", () => {
    const page = NORMALIZERS.threads.userPosts(fixture("threads", "user_posts"));
    expect(page.items[0]!.author?.username).toBe("zuck");
    const replies = NORMALIZERS.threads.comments(fixture("threads", "comments"));
    const parent = fixture("threads", "comments").post.id;
    expect(replies.items.every((c) => c.post_id === parent)).toBe(true);
  });
});

describe("youtube handles", () => {
  it("are percent-decoded when YouTube sends them encoded, and left alone otherwise", async () => {
    const { handle } = await import("../src/unified/util.js");
    expect(handle("@GI%D4%BCMAR")).toBe("GIԼMAR");
    expect(handle("@NASA")).toBe("NASA");
    expect(handle("@broken%E0%A4%A")).toBe("broken%E0%A4%A");
    const c = NORMALIZERS.youtube.comments({
      video: { id: "v" },
      comments: [{ id: "1", text: "hi", author: { id: "UC1", handle: "@GI%D4%BCMAR", name: "@GI%D4%BCMAR" } }],
    });
    expect(c.items[0]!.author).toMatchObject({ username: "GIԼMAR", name: "@GIԼMAR" });
  });
});

describe("tags in captions", () => {
  it("finds back-to-back hashtags and mentions, skips urls and entities", async () => {
    const { hashtagsIn, mentionsIn } = await import("../src/unified/util.js");
    expect(hashtagsIn("Mars Planet\n\n#earth#spaceexploration #stars & more")).toEqual(["earth", "spaceexploration", "stars"]);
    expect(hashtagsIn("see https://x.com/page#anchor &#39; #ok")).toEqual(["ok"]);
    expect(hashtagsIn("#café #日本")).toEqual(["café", "日本"]);
    expect(mentionsIn("thanks @nasa and @esa.webb! mail me@x.com")).toEqual(["nasa", "esa.webb"]);
  });
});

describe("link detection", () => {
  const cases: [string, Partial<ReturnType<typeof detect>> | null][] = [
    ["https://www.tiktok.com/@tiktok", { platform: "tiktok", type: "profile", username: "tiktok" }],
    ["https://www.tiktok.com/@tiktok/video/7692114317151423775", { platform: "tiktok", type: "post", id: "7692114317151423775" }],
    ["https://vm.tiktok.com/ZMabc123/", { platform: "tiktok", type: "post", id: null }],
    ["https://www.youtube.com/watch?v=kJQP7kiw5Fk&t=10", { platform: "youtube", type: "post", id: "kJQP7kiw5Fk" }],
    ["https://youtu.be/kJQP7kiw5Fk", { platform: "youtube", type: "post", id: "kJQP7kiw5Fk" }],
    ["https://youtube.com/shorts/abcDEF12345", { platform: "youtube", type: "post", id: "abcDEF12345" }],
    ["https://www.youtube.com/@NASA/videos", { platform: "youtube", type: "profile", username: "NASA" }],
    ["https://www.youtube.com/channel/UCLA_DiR1FfKNvjuUpBHmylQ", { platform: "youtube", type: "profile", id: "UCLA_DiR1FfKNvjuUpBHmylQ" }],
    ["https://x.com/nasa", { platform: "twitter", type: "profile", username: "nasa" }],
    ["https://twitter.com/elonmusk/status/1585841080431321088", { platform: "twitter", type: "post", id: "1585841080431321088", username: "elonmusk" }],
    ["https://x.com/explore", null],
    ["https://www.instagram.com/nasa/", { platform: "instagram", type: "profile", username: "nasa" }],
    ["https://www.instagram.com/p/DgqSvVqn29N/", { platform: "instagram", type: "post", id: "DgqSvVqn29N" }],
    ["https://www.instagram.com/reel/DU5qwppklqM/?igsh=x", { platform: "instagram", type: "post", id: "DU5qwppklqM" }],
    ["https://www.threads.com/@zuck", { platform: "threads", type: "profile", username: "zuck" }],
    ["https://www.threads.net/@zuck/post/Dgps-VkkfXs", { platform: "threads", type: "post", id: "Dgps-VkkfXs", username: "zuck" }],
    ["instagram.com/nasa", { platform: "instagram", type: "profile", username: "nasa" }],
    ["https://example.com/@nasa", null],
    ["not a link", null],
  ];
  it.each(cases)("%s", (url, expected) => {
    const got = detect(url);
    if (expected === null) expect(got).toBeNull();
    else expect(got).toMatchObject(expected);
  });
});
