// Runs the whole backend in one container (for hosts that bill per service, like Render):
// the seven Python scrapers on 127.0.0.1 and the gateway on $PORT.
// A crashed scraper is restarted; if the gateway exits, the container exits.
import { spawn } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const python = process.env.PYTHON || "python";
const base = Number(process.env.SCRAPER_BASE_PORT || 8001);
const names = ["tiktok", "youtube", "twitter", "instagram", "threads", "yandex", "duckduckgo"];
const children = new Set();
let stopping = false;

function launch(cmd, args, options) {
  const child = spawn(cmd, args, { stdio: "inherit", ...options });
  children.add(child);
  child.on("exit", () => children.delete(child));
  return child;
}

function scraper(name, port, delay = 1000) {
  const started = Date.now();
  const child = launch(python, ["-u", "run.py"], {
    cwd: join(root, "scrapers", name),
    env: { ...process.env, PORT: String(port) },
  });
  child.on("exit", (code) => {
    if (stopping) return;
    // back off if it keeps dying right away
    const next = Date.now() - started > 60_000 ? 1000 : Math.min(delay * 2, 30_000);
    console.error(`${name} scraper exited (${code}); restarting in ${next / 1000}s`);
    setTimeout(() => scraper(name, port, next), next);
  });
}

const urls = {};
names.forEach((name, i) => {
  scraper(name, base + i);
  urls[`${name.toUpperCase()}_URL`] = `http://127.0.0.1:${base + i}`;
});

const gateway = launch(process.execPath, ["dist/index.js"], {
  cwd: join(root, "gateway"),
  env: { ...process.env, ...urls },
});

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) c.kill("SIGTERM");
  setTimeout(() => process.exit(code), 10_000).unref(); // if something won't stop
  Promise.all([...children].map((c) => new Promise((r) => c.once("exit", r)))).then(() => process.exit(code));
}
gateway.on("exit", (code) => stop(code ?? 1));
process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));
