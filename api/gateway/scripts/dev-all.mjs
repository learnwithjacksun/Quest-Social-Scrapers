// Local development without Docker: starts the seven Python scrapers on ports
// 8001-8007 (using ../.venv) and the gateway in watch mode, with prefixed logs.
//
//   npm run dev:all
//
// One-time setup (from the api/ folder):
//   python -m venv .venv
//   .venv/Scripts/python -m pip install -r requirements-dev.txt   (Windows)
//   .venv/bin/python -m pip install -r requirements-dev.txt       (macOS / Linux)
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const gatewayDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(gatewayDir, "..");
const python = [join(root, ".venv", "Scripts", "python.exe"), join(root, ".venv", "bin", "python")].find(existsSync);
if (!python) {
  console.error("No Python venv at api/.venv. See the setup steps at the top of scripts/dev-all.mjs.");
  process.exit(1);
}

const SCRAPERS = { tiktok: 8001, youtube: 8002, twitter: 8003, instagram: 8004, threads: 8005, yandex: 8006, duckduckgo: 8007 };
const COLORS = [36, 31, 34, 35, 33, 96, 93, 32];
const children = [];

function run(name, cmd, args, opts, color) {
  const child = spawn(cmd, args, { ...opts, env: { ...process.env, ...opts.env }, shell: false });
  const tag = `\x1b[${color}m${name.padEnd(9)}\x1b[0m|`;
  const pipe = (stream) => {
    let buf = "";
    stream.on("data", (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) console.log(tag, line);
    });
  };
  pipe(child.stdout);
  pipe(child.stderr);
  child.on("exit", (code) => console.log(tag, `exited (${code})`));
  children.push(child);
}

Object.entries(SCRAPERS).forEach(([name, port], i) => {
  run(name, python, ["-u", "run.py"], {
    cwd: join(root, "scrapers", name),
    env: { PORT: String(port), PYTHONUTF8: "1" },
  }, COLORS[i]);
});

run("gateway", process.execPath, [join(gatewayDir, "node_modules", "tsx", "dist", "cli.mjs"), "watch", "src/index.ts"], {
  cwd: gatewayDir,
  env: Object.fromEntries(Object.entries(SCRAPERS).map(([n, p]) => [`${n.toUpperCase()}_URL`, `http://localhost:${p}`])),
}, COLORS[COLORS.length - 1]);

const stop = () => {
  for (const c of children) c.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
