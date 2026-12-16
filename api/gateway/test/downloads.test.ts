import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import yauzl from "yauzl";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { MemoryCache } from "../src/cache.js";
import { loadConfig } from "../src/config.js";
import { command, run } from "../src/downloads/tools.js";

const tmp = mkdtempSync(join(tmpdir(), "dl-test-"));
/** Download work directories left behind in the temp folder. */
const workDirs = () => readdirSync(tmpdir()).filter((f) => f.startsWith("scraper-dl-")).length;

// ---- fake CDN ---------------------------------------------------------------------------------
const FILE = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
const IMAGE = Buffer.from("fake-jpeg-bytes");
let cdn: Server;
let CDN = "";
const files: Record<string, { body: Buffer; type: string }> = {};

// ---- fake scrapers: answer each media call with links on the fake CDN -----------------------
let scraper: Server;
let SCRAPER = "";
let ytdlpScript = "";

function media(path: string, query: URLSearchParams): unknown {
  if (path === "/posts/media" && query.get("post")?.includes("carousel")) {
    return {
      id: "1",
      code: "CAROUSEL",
      link: "https://www.instagram.com/p/CAROUSEL/",
      owner: { username: "nasa" },
      images: [],
      videos: [],
      carousel: [
        { id: "a", type: "image", images: [{ link: `${CDN}/image.jpg`, width: 1080, height: 1080 }], videos: [] },
        { id: "b", type: "video", images: [{ link: `${CDN}/image.jpg`, width: 640, height: 640 }], videos: [{ link: `${CDN}/video.mp4`, width: 720, height: 1280 }] },
      ],
    };
  }
  if (path === "/posts/media") {
    const post = query.get("post") ?? "";
    const link = post.includes("evil") ? `${CDN}/redirect-evil` : post.includes("big") ? `${CDN}/big` : post.includes("gone") ? `${CDN}/gone` : post.includes("slow") ? `${CDN}/slow` : `${CDN}/video.mp4`;
    return { id: "2", code: "ONE", link: "https://www.instagram.com/p/ONE/", owner: { username: "nasa" }, images: [], videos: [{ link, width: 720, height: 1280 }], carousel: [] };
  }
  if (path === "/videos/media") {
    // TikTok: the play link answers an HTML page (wrong region), so yt-dlp must take over
    return {
      id: "77",
      link: "https://www.tiktok.com/@a/video/77",
      author: { username: "a" },
      video: { width: 720, height: 1280, qualities: [{ quality: "720p", codec: "h264", width: 720, height: 1280, play_links: [`${CDN}/html?www.tiktok.com/aweme/v1/play`], play_link: `${CDN}/html` }] },
      images: [],
      music: { play_link: `${CDN}/sound.mp3` },
    };
  }
  if (path === "/videos/streams") {
    return {
      video: { id: "yt1", title: "Test", link: "https://www.youtube.com/watch?v=yt1", duration_seconds: 1, is_live: false, playability: { status: "OK" } },
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      muxed: [],
      video_only: [
        { codecs: ["vp9"], width: 2560, height: 1440, size_bytes: 9000 },
        { codecs: ["avc1.640028"], width: 1920, height: 1080, size_bytes: 5000 },
        { codecs: ["vp9"], width: 1920, height: 1080, size_bytes: 4000 },
      ],
      audio_only: [{ codecs: ["mp4a.40.2"], bitrate: 128000, size_bytes: 500 }],
    };
  }
  return null;
}

beforeAll(async () => {
  files["/video.mp4"] = { body: FILE, type: "video/mp4" };
  files["/image.jpg"] = { body: IMAGE, type: "image/jpeg" };
  files["/sound.mp3"] = { body: Buffer.from("ID3-fake-mp3"), type: "audio/mpeg" };
  cdn = createServer((req, res) => {
    const path = req.url!.split("?")[0]!;
    if (path === "/html") return res.writeHead(200, { "content-type": "text/html" }).end("<html>wrong region</html>");
    if (path === "/redirect-evil") return res.writeHead(302, { location: "http://evil.example.com/steal" }).end();
    if (path === "/big") return res.writeHead(200, { "content-type": "video/mp4", "content-length": "999999" }).end(Buffer.alloc(10));
    if (path === "/gone") return res.writeHead(403).end();
    if (path === "/slow") {
      res.writeHead(200, { "content-type": "video/mp4" });
      res.write(Buffer.alloc(100));
      return setTimeout(() => res.end(Buffer.alloc(100)), 1500);
    }
    const f = files[path];
    if (!f) return res.writeHead(404).end();
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    if (range) {
      const start = Number(range[1]);
      const end = Math.min(range[2] ? Number(range[2]) : f.body.length - 1, f.body.length - 1); // clamped, as real servers do
      return res
        .writeHead(206, { "content-type": f.type, "content-length": String(end - start + 1), "content-range": `bytes ${start}-${end}/${f.body.length}`, "accept-ranges": "bytes" })
        .end(f.body.subarray(start, end + 1));
    }
    res.writeHead(200, { "content-type": f.type, "content-length": String(f.body.length), "accept-ranges": "bytes" }).end(f.body);
  });
  await new Promise<void>((r) => cdn.listen(0, "127.0.0.1", r));
  CDN = `http://127.0.0.1:${(cdn.address() as AddressInfo).port}`;

  scraper = createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    const body = media(url.pathname, url.searchParams);
    if (!body) return res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not found"}');
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  await new Promise<void>((r) => scraper.listen(0, "127.0.0.1", r));
  SCRAPER = `http://127.0.0.1:${(scraper.address() as AddressInfo).port}`;

  // stands in for yt-dlp: "-o -" writes to stdout, "-o <dir>/out.%(ext)s" writes the file
  ytdlpScript = join(tmp, "fake-ytdlp.mjs");
  writeFileSync(
    ytdlpScript,
    `import { writeFileSync } from "node:fs";
const a = process.argv.slice(2);
const text = "FAKE-MP4 " + a.join(" ");
const out = a[a.indexOf("-o") + 1];
const page = a[a.length - 1];
if (page.includes("broken") && a.includes("--proxy")) { console.error("ERROR: Unable to connect to proxy " + a[a.indexOf("--proxy") + 1]); process.exit(1); }
if (page.includes("broken")) { console.error("ERROR: Video unavailable"); process.exit(1); }
if (out === "-") process.stdout.write(text);
else {
  const ext = a.includes("--audio-format") ? a[a.indexOf("--audio-format") + 1] : "mp4";
  if (Number(a[a.indexOf("--max-filesize") + 1]) >= text.length) writeFileSync(out.replace("%(ext)s", ext), text);
}`,
  );
}, 60_000);

afterAll(async () => {
  await new Promise<void>((r) => cdn.close(() => r()));
  await new Promise<void>((r) => scraper.close(() => r()));
});

const KEY = { "x-api-key": "sk_dl" };

async function makeApp(env: Record<string, string> = {}) {
  const config = loadConfig({
    API_KEYS: "dl:sk_dl,other:sk_other",
    RATE_LIMIT_MAX: "1000",
    NODE_ENV: "test",
    TIKTOK_URL: SCRAPER,
    YOUTUBE_URL: SCRAPER,
    INSTAGRAM_URL: SCRAPER,
    DOWNLOAD_ALLOWED_HOSTS_EXTRA: "127.0.0.1",
    DOWNLOAD_TOKEN_SECRET: "test-download-secret",
    ...env,
  });
  return buildApp(config, {
    cache: new MemoryCache(100),
    logger: false,
    downloadTools: {
      ffmpeg: command("ffmpeg"), // only passed to yt-dlp, which is faked here
      ytdlp: command(process.execPath, [ytdlpScript]),
    },
  });
}

const mediaOf = async (app: FastifyInstance, url: string) =>
  (await app.inject({ url: `/v1/media?url=${encodeURIComponent(url)}`, headers: KEY })).json();

function unzip(buf: Buffer): Promise<Record<string, Buffer>> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err);
      const out: Record<string, Buffer> = {};
      zip.readEntry();
      zip.on("entry", (entry) => {
        zip.openReadStream(entry, (e, s) => {
          if (e || !s) return reject(e);
          const chunks: Buffer[] = [];
          s.on("data", (c: Buffer) => chunks.push(c));
          s.on("end", () => {
            out[entry.fileName] = Buffer.concat(chunks);
            zip.readEntry();
          });
        });
      });
      zip.on("end", () => resolve(out));
    });
  });
}

describe("downloads", () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await makeApp();
  });
  afterAll(() => app.close());

  it("lists a post's media with signed links", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/carousel1/");
    expect(m).toMatchObject({ platform: "instagram", post: { id: "CAROUSEL", author: "nasa" } });
    expect(m.items.map((i: any) => i.kind)).toEqual(["image", "video"]);
    expect(m.items[0].download_url).toMatch(/^\/v1\/download\/[\w-]+\.[\w-]+$/);
    expect(m.items[1].qualities[0]).toMatchObject({ id: "720p", download_url: expect.stringMatching(/^\/v1\/download\//) });
    expect(m.zip_url).toMatch(/^\/v1\/download\//);
    expect(Date.parse(m.links_expire_at)).toBeGreaterThan(Date.now() + 29 * 60_000);
  });

  it("a signed link downloads with no API key, with a clean filename", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/carousel1/");
    const res = await app.inject({ url: m.items[1].download_url });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("video/mp4");
    expect(res.headers["content-disposition"]).toContain('filename="instagram-CAROUSEL-2-720p.mp4"');
    expect(res.rawPayload.equals(FILE)).toBe(true);
  });

  it("passes Range through for resumable downloads", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/one/");
    const res = await app.inject({ url: m.items[0].download_url, headers: { range: "bytes=100-199" } });
    expect(res.statusCode).toBe(206);
    expect(res.headers["content-range"]).toBe("bytes 100-199/5000");
    expect(res.rawPayload.equals(FILE.subarray(100, 200))).toBe(true);
  });

  it("ZIPs every item of a post", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/carousel1/");
    const res = await app.inject({ url: m.zip_url });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/zip");
    const entries = await unzip(res.rawPayload);
    expect(Object.keys(entries).sort()).toEqual(["instagram-CAROUSEL-01.jpg", "instagram-CAROUSEL-02.mp4"]);
    expect(entries["instagram-CAROUSEL-02.mp4"]!.equals(FILE)).toBe(true);
  });

  it("refuses links that are tampered with or expired", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/one/");
    const tampered = m.items[0].download_url.replace(/.$/, (c: string) => (c === "A" ? "B" : "A"));
    expect((await app.inject({ url: tampered })).statusCode).toBe(401);
    const old = app.downloads.tokens.sign(
      { owner: "dl", platform: "instagram", ref: "x", item: 0, quality: null, format: null },
      Date.now() - 2 * 3600_000,
    );
    const expired = await app.inject({ url: `/v1/download/${old.token}` });
    expect(expired.statusCode).toBe(401);
    expect(expired.json().error.message).toMatch(/expired/);
  });

  it("downloads with the API key too (server-to-server)", async () => {
    const url = `/v1/download?url=${encodeURIComponent("https://www.instagram.com/p/carousel1/")}&item=0`;
    expect((await app.inject({ url })).statusCode).toBe(401);
    const res = await app.inject({ url, headers: KEY });
    expect(res.rawPayload.equals(IMAGE)).toBe(true);
    expect(res.headers["content-disposition"]).toContain("instagram-CAROUSEL-1.jpg");
  });

  it("explains bad picks", async () => {
    const base = `/v1/download?url=${encodeURIComponent("https://www.instagram.com/p/carousel1/")}`;
    expect((await app.inject({ url: `${base}&item=9`, headers: KEY })).json().error.message).toMatch(/No item 9/);
    expect((await app.inject({ url: `${base}&item=1&quality=8k`, headers: KEY })).json().error.message).toMatch(/quality must be one of: 720p/);
    expect((await app.inject({ url: `/v1/media?url=${encodeURIComponent("https://www.instagram.com/nasa/")}`, headers: KEY })).json().error.message).toMatch(/profile link/);
  });

  it("only fetches from the platform's media hosts, even after a redirect", async () => {
    const m = await mediaOf(app, "https://www.instagram.com/p/evil/");
    const res = await app.inject({ url: m.items[0].download_url });
    expect(res.statusCode).toBe(502);
    expect(res.json().error.message).toMatch(/Refused to download from evil\.example\.com/);
  });

  it("refuses files over the size limit", async () => {
    const small = await makeApp({ DOWNLOAD_MAX_BYTES: "1000" });
    const m = (await small.inject({ url: `/v1/media?url=${encodeURIComponent("https://www.instagram.com/p/big/")}`, headers: KEY })).json();
    const res = await small.inject({ url: m.items[0].download_url });
    expect(res.statusCode).toBe(413);
    expect(res.json().error.code).toBe("too_large");
    await small.close();
  });

  it("TikTok: a play link that answers a web page falls back to yt-dlp", async () => {
    const m = await mediaOf(app, "https://www.tiktok.com/@a/video/77");
    expect(m.items[0]).toMatchObject({ kind: "video", default_quality: "720p" });
    const res = await app.inject({ url: m.items[0].download_url });
    expect(res.statusCode).toBe(200);
    const body = res.rawPayload.toString();
    expect(body).toMatch(/^FAKE-MP4 /);
    expect(body).toContain("https://www.tiktok.com/@a/video/77");
    expect(body).toContain("res:720,vcodec:h264");
    // the sound is a plain file
    const sound = await app.inject({ url: m.audio.formats[0].download_url });
    expect(sound.headers["content-type"]).toBe("audio/mpeg");
    expect(sound.headers["content-disposition"]).toContain("tiktok-77-audio.mp3");
  });

  it("limits downloads at once per caller", async () => {
    const tight = await makeApp({ DOWNLOAD_MAX_CONCURRENT: "1" });
    await tight.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(tight.server.address() as AddressInfo).port}`;
    const m = (await tight.inject({ url: `/v1/media?url=${encodeURIComponent("https://www.instagram.com/p/slow/")}`, headers: KEY })).json();
    const first = await fetch(base + m.items[0].download_url); // headers arrive, body still coming
    expect(first.status).toBe(200);
    const second = await fetch(base + m.items[0].download_url);
    expect(second.status).toBe(429);
    await first.arrayBuffer();
    const third = await fetch(base + m.items[0].download_url);
    expect(third.status).toBe(200);
    await third.arrayBuffer();
    await tight.close();
  });

  it("YouTube: yt-dlp downloads and merges into a file, which is sent and then removed", async () => {
    const before = workDirs();
    const m = await mediaOf(app, "https://www.youtube.com/watch?v=yt1");
    expect(m.items[0].qualities.map((q: any) => q.id)).toEqual(["1440p", "1080p"]);
    expect(m.items[0].default_quality).toBe("1080p");
    const res = await app.inject({ url: m.items[0].download_url });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("video/mp4");
    expect(res.headers["content-disposition"]).toContain("youtube-yt1-1080p.mp4");
    expect(Number(res.headers["content-length"])).toBe(res.rawPayload.length);
    const sent = res.rawPayload.toString();
    expect(sent).toContain("res:1080,vcodec:h264,acodec:aac");
    expect(sent).toContain("--js-runtimes node:");
    expect(sent).toContain("-- https://www.youtube.com/watch?v=yt1");
    await expect.poll(workDirs).toBeLessThanOrEqual(before);
  });

  it("YouTube: audio as m4a or mp3", async () => {
    const m = await mediaOf(app, "https://www.youtube.com/watch?v=yt1");
    expect(m.audio.formats.map((f: any) => f.format)).toEqual(["m4a", "mp3"]);
    const mp3 = await app.inject({ url: m.audio.formats[1].download_url });
    expect(mp3.headers["content-type"]).toBe("audio/mpeg");
    expect(mp3.headers["content-disposition"]).toContain("youtube-yt1-audio.mp3");
    expect(mp3.rawPayload.toString()).toContain("--audio-format mp3");
  });

  it("YouTube: a result over the size limit is refused and cleaned up", async () => {
    const small = await makeApp({ DOWNLOAD_MAX_BYTES: "10" });
    const before = workDirs();
    const res = await small.inject({
      url: `/v1/download?url=${encodeURIComponent("https://www.youtube.com/watch?v=yt1")}&item=audio`,
      headers: KEY,
    });
    expect(res.statusCode).toBe(413);
    await expect.poll(workDirs).toBeLessThanOrEqual(before);
    await small.close();
  });

  it("YouTube: YOUTUBE_PROXY is passed to yt-dlp, and only for YouTube", async () => {
    const proxied = await makeApp({ YOUTUBE_PROXY: "http://user:hunter2@proxy.example:8080" });
    const get = (url: string) => proxied.inject({ url: `/v1/download?url=${encodeURIComponent(url)}`, headers: KEY });
    const yt = await get("https://www.youtube.com/watch?v=yt1");
    expect(yt.statusCode).toBe(200);
    expect(yt.rawPayload.toString()).toContain("--proxy http://user:hunter2@proxy.example:8080");

    const plain = await app.inject({ url: `/v1/download?url=${encodeURIComponent("https://www.youtube.com/watch?v=yt1")}`, headers: KEY });
    expect(plain.rawPayload.toString()).not.toContain("--proxy");
    await proxied.close();
  });

  it("a proxy password in yt-dlp's error message is masked", async () => {
    const proxy = "http://user:hunter2@proxy.example:8080";
    const err: Error = await run(command(process.execPath, [ytdlpScript]), ["--proxy", proxy, "-o", "x", "broken"], "yt-dlp", 30_000).then(
      () => new Error("did not fail"),
      (e) => e,
    );
    expect(err.message).toBe("yt-dlp failed: ERROR: Unable to connect to proxy http://***@proxy.example:8080");
  });

  it("reports the helper programs in /health", async () => {
    expect((await app.inject("/health")).json().downloads).toEqual({ ffmpeg: true, ytdlp: true });
  });
});
