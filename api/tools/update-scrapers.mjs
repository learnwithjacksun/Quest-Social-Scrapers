// Updates the vendored scrapers (api/scrapers/*) from their upstream repositories.
//
//   node tools/update-scrapers.mjs --check       which ones have something new (no changes)
//   node tools/update-scrapers.mjs               update all that changed
//   node tools/update-scrapers.mjs youtube       update one
//
// Each scraper's files are replaced with upstream's latest (nothing here is edited by hand),
// and scrapers/VERSIONS.json records the commit it came from. Afterwards: run
// `npm run manifest` in gateway/, capture fresh samples, and `npm test`.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.env.SCRAPERS_DIR ? resolve(process.env.SCRAPERS_DIR) : join(root, "scrapers");
const versionsFile = join(dir, "VERSIONS.json");
const UPSTREAM = (name) => `https://github.com/omkarcloud/${name}-scraper.git`;

const args = process.argv.slice(2);
const checkOnly = args.includes("--check");
const names = args.filter((a) => !a.startsWith("--"));
const all = ["tiktok", "youtube", "twitter", "instagram", "threads", "yandex", "duckduckgo"];
for (const n of names) if (!all.includes(n)) fail(`Unknown scraper "${n}". Choose from: ${all.join(", ")}`);
const todo = names.length ? names : all;

const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
function fail(message) {
  console.error(message);
  process.exit(1);
}

const versions = existsSync(versionsFile) ? JSON.parse(readFileSync(versionsFile, "utf8")) : {};
let changed = 0;

for (const name of todo) {
  const current = versions[name]?.commit ?? null;
  let latest;
  try {
    latest = git("ls-remote", UPSTREAM(name), "HEAD").split(/\s+/)[0];
  } catch (e) {
    fail(`${name}: couldn't reach ${UPSTREAM(name)}\n${e.stderr ?? e.message}`);
  }
  const short = (c) => (c ? c.slice(0, 7) : "none");
  if (latest === current) {
    console.log(`${name.padEnd(10)} up to date (${short(current)})`);
    continue;
  }
  if (checkOnly) {
    console.log(`${name.padEnd(10)} update available: ${short(current)} -> ${short(latest)}`);
    changed++;
    continue;
  }

  const tmp = mkdtempSync(join(tmpdir(), `scraper-${name}-`));
  try {
    git("clone", "--quiet", "--depth", "1", UPSTREAM(name), tmp);
    const sha = git("-C", tmp, "rev-parse", "HEAD");
    const date = git("-C", tmp, "log", "-1", "--format=%cs");
    rmSync(join(tmp, ".git"), { recursive: true, force: true });
    const target = join(dir, name);
    mkdirSync(target, { recursive: true });
    // replace, don't merge: files upstream deleted must go too (keep __pycache__ out of the way)
    for (const entry of readdirSync(target)) rmSync(join(target, entry), { recursive: true, force: true });
    cpSync(tmp, target, { recursive: true });
    versions[name] = { commit: sha, date, source: UPSTREAM(name).replace(/\.git$/, "") };
    console.log(`${name.padEnd(10)} updated ${short(current)} -> ${short(sha)} (${date})`);
    changed++;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (!checkOnly && changed) writeFileSync(versionsFile, JSON.stringify(versions, null, 2) + "\n");
if (checkOnly) console.log(changed ? `\n${changed} with updates. Run without --check to update.` : "\nAll up to date.");
else if (changed) {
  console.log(`\n${changed} updated. Next, from gateway/:`);
  console.log("  npm run manifest                   # regenerate routes and docs from the scrapers");
  console.log("  npm run dev:all                    # in another terminal, then:");
  console.log("  node scripts/capture-fixtures.mjs  # fresh real samples");
  console.log("  npm test                           # a failing converter test = a scraper changed its output");
}
