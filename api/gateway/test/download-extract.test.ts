/**
 * The per-platform media extractors, against real scraper answers
 * (test/fixtures/<platform>/media*.json, captured with scripts/capture-fixtures.mjs).
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extract } from "../src/downloads/platforms.js";
import type { Resolved } from "../src/downloads/types.js";

const fixture = (platform: string, name: string): any => {
  const path = new URL(`./fixtures/${platform}/${name}.json`, import.meta.url);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).response : undefined;
};
const ALL = { ffmpeg: true, ytdlp: true };
const NONE = { ffmpeg: false, ytdlp: false };

function checkShape(r: Resolved) {
  expect(r.post.id).toBeTruthy();
  for (const it of r.items) {
    expect(it.qualities.length).toBeGreaterThan(0);
    expect(it.qualities.map((q) => q.id)).toContain(it.default_quality);
    expect(new Set(it.qualities.map((q) => q.id)).size).toBe(it.qualities.length); // ids are unique
    for (const q of it.qualities) expect(q.sources.length).toBeGreaterThan(0);
  }
}

describe("TikTok", () => {
  const video = fixture("tiktok", "media");

  it("video: every quality, H.264 by default, the play link first and yt-dlp as fallback", () => {
    const r = extract("tiktok", video, ALL);
    checkShape(r);
    const it = r.items[0]!;
    expect(it.kind).toBe("video");
    expect(it.qualities.map((q) => q.id)).toEqual(["1080p-h265", "720p", "720p-h265", "540p-h265"]);
    expect(it.default_quality).toBe("720p");
    const def = it.qualities.find((q) => q.id === "720p")!;
    expect(def.sources[0]).toMatchObject({ kind: "direct", expect: "video" });
    expect((def.sources[0] as any).url).toContain("www.tiktok.com/aweme/v1/play");
    expect(def.sources[1]).toMatchObject({ kind: "ytdlp", page: video.link, mode: "stdout", args: ["-f", "best[ext=mp4]/best", "-S", "res:720,vcodec:h264"] });
    expect(r.audio?.formats.mp3?.[0]).toMatchObject({ kind: "direct", expect: "audio" });
  });

  it("video without yt-dlp: only the play link", () => {
    const it = extract("tiktok", video, NONE).items[0]!;
    expect(it.qualities.every((q) => q.sources.length === 1)).toBe(true);
  });

  it("photo post: each image, no video", () => {
    const r = extract("tiktok", fixture("tiktok", "media_photo"), ALL);
    checkShape(r);
    expect(r.items.length).toBe(fixture("tiktok", "media_photo").images.length);
    expect(r.items.every((i) => i.kind === "image" && i.default_quality === "original")).toBe(true);
  });
});

describe("YouTube", () => {
  const streams = fixture("youtube", "media");

  it("yt-dlp downloads every quality; 1080p by default, audio as m4a or mp3", () => {
    const r = extract("youtube", streams, ALL);
    checkShape(r);
    const it = r.items[0]!;
    expect(it.qualities.map((q) => q.id)).toEqual(expect.arrayContaining(["1080p", "720p", "360p", "144p"]));
    expect(it.default_quality).toBe("1080p");
    const def = it.qualities.find((q) => q.id === "1080p")!;
    expect(def).toMatchObject({ merged: true, label: "1080p · H.264" });
    expect(def.sources[0]).toMatchObject({ kind: "ytdlp", mode: "file", ext: "mp4", page: streams.video.link });
    expect(def.size_bytes).toBeGreaterThan(0);
    expect(Object.keys(r.audio!.formats)).toEqual(["m4a", "mp3"]);
    expect(r.post).toMatchObject({ id: "kJQP7kiw5Fk", title: expect.stringContaining("Despacito") });
  });

  it("without yt-dlp or ffmpeg: says what's missing", () => {
    expect(() => extract("youtube", streams, NONE)).toThrow(/yt-dlp and ffmpeg/);
    expect(() => extract("youtube", streams, { ffmpeg: true, ytdlp: false })).toThrow(/yt-dlp/);
  });

  it("live streams are refused", () => {
    expect(() => extract("youtube", { ...streams, video: { ...streams.video, is_live: true } }, ALL)).toThrow(/Live/);
  });
});

describe("X", () => {
  it("video: mp4 variants by resolution, the best first", () => {
    const r = extract("twitter", fixture("twitter", "media"), ALL);
    checkShape(r);
    const it = r.items[0]!;
    expect(it.kind).toBe("video");
    expect(it.qualities.map((q) => q.id)).toEqual(["720p", "480p", "320p"]);
    expect((it.qualities[0]!.sources[0] as any).url).toContain("/vid/720x1280/");
  });

  it("images at original size", () => {
    const r = extract("twitter", { tweet: { id: "1", media: [{ type: "photo", image: "https://pbs.twimg.com/media/AbC.jpg", width: 800, height: 600 }] } }, ALL);
    expect((r.items[0]!.qualities[0]!.sources[0] as any).url).toBe("https://pbs.twimg.com/media/AbC?format=jpg&name=orig");
  });
});

describe("Threads", () => {
  it("video post: versions without sizes are ranked by type (101 = high)", () => {
    const raw = fixture("threads", "media");
    const r = extract("threads", raw, ALL);
    checkShape(r);
    const it = r.items[0]!;
    expect(it).toMatchObject({ kind: "video", width: 1080, height: 1920, default_quality: "high" });
    expect(it.qualities.map((q) => q.id)).toEqual(["high", "medium", "low"]);
    expect(it.qualities[0]!.label).toBe("High · 1080×1920");
    expect((it.qualities[0]!.sources[0] as any).url).toBe(raw.items[0].videos.find((v: any) => v.type === 101).link);
  });
});

describe("Instagram", () => {
  // shape from the scraper's media_files() (live answers were rate-limited when captured)
  it("carousel: one item per slide, image or video", () => {
    const r = extract(
      "instagram",
      {
        id: "1",
        code: "AbC",
        link: "https://www.instagram.com/p/AbC/",
        owner: { username: "nasa" },
        images: [],
        videos: [],
        carousel: [
          { id: "a", type: "image", images: [{ link: "https://scontent.cdninstagram.com/small.jpg", width: 320, height: 320 }, { link: "https://scontent.cdninstagram.com/big.jpg", width: 1080, height: 1080 }], videos: [] },
          {
            id: "b",
            type: "video",
            images: [{ link: "https://scontent.cdninstagram.com/thumb.jpg", width: 640, height: 640 }],
            videos: [{ link: "https://scontent.cdninstagram.com/v720.mp4", width: 720, height: 1280 }, { link: "https://scontent.cdninstagram.com/v480.mp4", width: 480, height: 852 }],
            duration_seconds: 12,
          },
        ],
      },
      ALL,
    );
    checkShape(r);
    expect(r.post).toMatchObject({ id: "AbC", author: "nasa" });
    expect(r.items.map((i) => i.kind)).toEqual(["image", "video"]);
    expect((r.items[0]!.qualities[0]!.sources[0] as any).url).toContain("big.jpg");
    expect(r.items[1]!.qualities.map((q) => q.id)).toEqual(["720p", "480p"]);
    expect(r.items[1]!.duration_seconds).toBe(12);
  });
});
