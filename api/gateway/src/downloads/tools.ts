import { type ChildProcess, spawn } from "node:child_process";
import { PassThrough, type Readable } from "node:stream";
import { ApiError } from "../errors.js";

/** An external program: the command, plus fixed leading arguments (tests run a script through node). */
export interface Command {
  cmd: string;
  prefix: string[];
}

export const command = (cmd: string, prefix: string[] = []): Command => ({ cmd, prefix });

const detected = new Map<string, Promise<boolean>>();

/** True when the program runs (`--version` / `-version` exits 0). Checked once per process; a busy machine can be slow to launch it. */
export function available(c: Command, versionArg: string): Promise<boolean> {
  const key = [c.cmd, ...c.prefix, versionArg].join("\0");
  let p = detected.get(key);
  if (!p) {
    p = check(c, versionArg);
    detected.set(key, p);
  }
  return p;
}

function check(c: Command, versionArg: string): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (!done) {
        done = true;
        resolve(ok);
      }
    };
    try {
      const p = spawn(c.cmd, [...c.prefix, versionArg], { stdio: "ignore", windowsHide: true });
      p.on("error", () => finish(false));
      p.on("close", (code) => finish(code === 0));
      setTimeout(() => {
        p.kill();
        finish(false);
      }, 60_000).unref();
    } catch {
      finish(false);
    }
  });
}

/** The last line a program wrote to stderr. It is logged and shown to callers, so credentials in URLs (a proxy's) are masked. */
function lastLine(stderr: string): string {
  return (stderr.trim().split("\n").pop() ?? "").replace(/:\/\/[^\s/]*@/g, "://***@");
}

/**
 * Runs a program whose stdout is the file. Resolves once the first bytes
 * arrive (so a program that fails at once can still fall back to another
 * source), rejects if it exits first. The returned stream ends with the
 * program; destroying it (client gone) kills the program.
 */
export function runToStream(c: Command, args: string[], name: string, timeoutMs: number): Promise<Readable> {
  return new Promise((resolve, reject) => {
    const proc = spawn(c.cmd, [...c.prefix, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stderr = "";
    let started = false;
    const out = new PassThrough();
    const killTimer = setTimeout(() => {
      killTree(proc);
      out.destroy(new ApiError("upstream_timeout", `${name} took too long`));
    }, timeoutMs);
    killTimer.unref();

    proc.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    proc.on("error", (err) => {
      clearTimeout(killTimer);
      if (!started) reject(new ApiError("upstream_error", `${name} couldn't start: ${err.message}`));
    });
    proc.stdout.once("data", (first: Buffer) => {
      started = true;
      out.write(first);
      proc.stdout.pipe(out);
      resolve(out);
    });
    proc.on("close", (code) => {
      clearTimeout(killTimer);
      const reason = lastLine(stderr);
      if (!started) {
        reject(new ApiError("upstream_error", `${name} failed${reason ? `: ${reason.slice(0, 300)}` : ` (exit ${code})`}`));
      } else if (code !== 0) {
        out.destroy(new ApiError("upstream_error", `${name} stopped mid-file${reason ? `: ${reason.slice(0, 200)}` : ""}`));
      }
    });
    out.on("close", () => {
      if (proc.exitCode === null) killTree(proc);
    });
  });
}

/** Runs a program to the end (for downloads into a file). Aborting `signal` kills it. */
export async function run(c: Command, args: string[], name: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  await exec(c, args, name, timeoutMs, signal);
}

/** Runs a program to the end and returns what it printed (for yt-dlp's `-J`). Printing more than `maxBytes` stops it. */
export function runCapture(c: Command, args: string[], name: string, timeoutMs: number, maxBytes = 16 * 1024 ** 2): Promise<string> {
  return exec(c, args, name, timeoutMs, undefined, maxBytes);
}

function exec(c: Command, args: string[], name: string, timeoutMs: number, signal?: AbortSignal, captureMax?: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError("upstream_error", "The download was cancelled"));
    const proc = spawn(c.cmd, [...c.prefix, ...args], { stdio: ["ignore", captureMax ? "pipe" : "ignore", "pipe"], windowsHide: true });
    let stderr = "";
    const printed: Buffer[] = [];
    let printedBytes = 0;
    let failure: ApiError | undefined;
    const stop = (err: ApiError) => {
      failure = err;
      killTree(proc);
    };
    const timer = setTimeout(() => stop(new ApiError("upstream_timeout", `${name} took too long`)), timeoutMs);
    timer.unref();
    const onAbort = () => stop(new ApiError("upstream_error", "The download was cancelled"));
    signal?.addEventListener("abort", onAbort, { once: true });
    proc.stdout?.on("data", (d: Buffer) => {
      printedBytes += d.length;
      if (printedBytes > captureMax!) return stop(new ApiError("upstream_error", `${name} printed more than ${Math.round(captureMax! / 1024 ** 2)} MB`));
      printed.push(d);
    });
    proc.stderr?.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(new ApiError("upstream_error", `${name} couldn't start: ${err.message}`));
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (failure) return reject(failure);
      if (code === 0) return resolve(Buffer.concat(printed).toString("utf8"));
      const reason = lastLine(stderr);
      reject(new ApiError("upstream_error", `${name} failed${reason ? `: ${reason.slice(0, 300)}` : ` (exit ${code})`}`));
    });
  });
}

/** Kills a program and the ones it started (yt-dlp runs ffmpeg and node). */
function killTree(proc: ChildProcess) {
  if (process.platform === "win32" && proc.pid) {
    spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => proc.kill("SIGKILL"));
  } else {
    proc.kill("SIGKILL");
  }
}
