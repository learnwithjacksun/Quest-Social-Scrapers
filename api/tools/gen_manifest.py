"""Regenerate gateway/src/manifest.json from the vendored scrapers (scrapers/*).

    python tools/gen_manifest.py          (or: npm run manifest, from gateway/)

Run it after `node tools/update-scrapers.mjs` so the gateway's routes and
OpenAPI docs match the scrapers' current endpoints.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLATFORMS = ["tiktok", "youtube", "twitter", "instagram", "threads", "yandex", "duckduckgo"]
OUT = os.path.join(ROOT, "gateway", "src", "manifest.json")


ROW = re.compile(r"^\|\s*([^|]+?)\s*\|\s*([^|]*`/[^|]*)\|\s*([^|]+?)\s*\|\s*$")


def humanize(path):
    """/ads/top/details -> "Ads Top Details"."""
    return " ".join(w.capitalize() for w in re.split(r"[/_-]+", path) if w)


def readme_titles(readme):
    """path -> (title, returns) from the README's `| Endpoint | Path | Returns |` table.
    A row may list several paths ("User Followers / Following" -> two paths)."""
    out = {}
    if not os.path.exists(readme):
        return out
    with open(readme, encoding="utf-8") as f:
        for line in f:
            m = ROW.match(line.strip())
            if not m:
                continue
            title, paths_cell, returns = m.groups()
            paths = re.findall(r"`(/[^`]+)`", paths_cell)
            names = [t.strip() for t in title.split("/")]
            for i, path in enumerate(paths):
                if len(paths) == 1:
                    t = title
                elif len(names) == len(paths) and len(names[0].split()) == 1 and len(names[-1].split()) > 1:
                    # "Video / Post Comments" -> "Video Comments", "Post Comments"
                    tail = names[-1].split(" ", 1)[1]
                    t = names[i] if i == len(names) - 1 else f"{names[i]} {tail}"
                elif len(names) == len(paths):
                    # "User Followers / Following" -> "User Followers", "User Following"
                    head = names[0].rsplit(" ", 1)[0] if " " in names[0] else ""
                    t = names[0] if i == 0 else (f"{head} {names[i]}" if head else names[i])
                else:
                    t = humanize(path)
                out[path] = (t, returns)
    return out


def main():
    manifest = {}
    for name in PLATFORMS:
        scraper = os.path.join(ROOT, "scrapers", name)
        proc = subprocess.run(
            [sys.executable, os.path.join(ROOT, "tools", "dump_endpoints.py"), scraper],
            capture_output=True, text=True, encoding="utf-8",
            env={**os.environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"},
        )
        if proc.returncode != 0:
            sys.exit(f"{name}: {proc.stderr.strip()}")
        endpoints = json.loads(proc.stdout)
        titles = readme_titles(os.path.join(scraper, "README.md"))
        for ep in endpoints:
            title, returns = titles.get(ep["path"], ("", ""))
            ep["title"] = title or humanize(ep["path"])
            ep["description"] = returns or ep.get("summary", "")
            ep.pop("summary", None)
        manifest[name] = endpoints
        print(f"{name:10} {len(manifest[name]):3} endpoints")

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"total      {sum(len(v) for v in manifest.values()):3} endpoints -> {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
