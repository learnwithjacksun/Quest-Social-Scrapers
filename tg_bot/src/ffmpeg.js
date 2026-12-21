import { spawn } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { chmod, mkdir, rename, rm } from "node:fs/promises";
import { arch, platform, tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import ffmpegStatic from "ffmpeg-static";

/**
 * Finds an ffmpeg that runs, once: FFMPEG_PATH, the ffmpeg-static package, the system one.
 * If none works (hosts that skip npm install scripts, so ffmpeg-static never downloaded its
 * program), it downloads the same file ffmpeg-static would have, unpacks it with zlib and
 * uses that. The result is cached.
 */

const RELEASE = "b6.1.1"; // ffmpeg-static's release tag (its package.json "binary-release-tag")
const DOWNLOAD_DIR = join(tmpdir(), "jackson-ffmpeg");

export const ffmpegState = { path: null, source: "unchecked" }; // source: env | bundled | system | downloaded | missing

function runs(path) {
  return new Promise((resolve) => {
    if (!path) return resolve(false);
    const p = spawn(path, ["-version"], { stdio: "ignore" });
    const timer = setTimeout(() => {
      p.kill();
      resolve(false);
    }, 15_000);
    p.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    p.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/** Downloads ffmpeg-static's build for this machine into the temp folder (exported for tests). */
export async function downloadFfmpeg() {
  const name = platform() === "win32" ? "ffmpeg.exe" : "ffmpeg";
  const target = join(DOWNLOAD_DIR, name);
  if (await runs(target)) return target; // downloaded before, same machine
  const url = `https://github.com/eugeneware/ffmpeg-static/releases/download/${RELEASE}/ffmpeg-${platform()}-${arch()}.gz`;
  await mkdir(DOWNLOAD_DIR, { recursive: true });
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok || !res.body) throw new Error(`${url} answered ${res.status}`);
  const part = `${target}.part`;
  await pipeline(Readable.fromWeb(res.body), createGunzip(), createWriteStream(part));
  await chmod(part, 0o755);
  await rename(part, target);
  return target;
}

let ready = null;

/** The path of a working ffmpeg, or null. Safe to call often: the work happens once. */
export function ensureFfmpeg() {
  ready ??= (async () => {
    const candidates = [
      ["env", process.env.FFMPEG_PATH?.trim()],
      ["bundled", ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : null],
      ["system", "ffmpeg"],
    ];
    for (const [source, path] of candidates) {
      if (path && (await runs(path))) return found(source, path);
    }
    try {
      const path = await downloadFfmpeg();
      if (await runs(path)) return found("downloaded", path);
    } catch (err) {
      console.warn(`ffmpeg download failed: ${err.message}`);
      await rm(join(DOWNLOAD_DIR, "ffmpeg.part"), { force: true }).catch(() => {});
    }
    console.warn("no ffmpeg: the YouTube backup and transcripts of videos without audio won't work");
    ffmpegState.source = "missing";
    return null;
  })();
  return ready;
}

function found(source, path) {
  ffmpegState.path = path;
  ffmpegState.source = source;
  console.log(`ffmpeg: ${source}${source === "system" ? "" : ` (${path})`}`);
  return path;
}

/** Runs ffmpeg with these arguments. Rejects with the last line of its error output. */
export async function runFfmpeg(args) {
  const bin = await ensureFfmpeg();
  if (!bin) throw new Error("ffmpeg is missing");
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => {
      err = (err + d).slice(-2000);
    });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.trim().split("\n").at(-1)}`))));
  });
}
