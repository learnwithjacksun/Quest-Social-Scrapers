// Regenerates src/manifest.json from the scraper submodules (wraps tools/gen_manifest.py).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const python =
  [join(root, ".venv", "Scripts", "python.exe"), join(root, ".venv", "bin", "python")].find(existsSync) ?? "python";
const r = spawnSync(python, [join(root, "tools", "gen_manifest.py")], { stdio: "inherit" });
process.exit(r.status ?? 1);
