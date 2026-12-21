# Social Scraper API

One open API for public **TikTok, YouTube, X (Twitter), Instagram and Threads** data,
plus **Yandex and DuckDuckGo** search:

- **Catalog + run**: pick a platform, list what it can do (search, channel details,
  trends, …) with each action's params, run one. Everything is discoverable.
- **Unified routes**: profiles, posts, comments and search in one shape on every
  platform, from a username or any pasted link, one platform or all at once.
- **Platform routes**: all 135 endpoints of the seven scrapers, passed through as-is.
- **Background jobs**: thousands of comments or hundreds of profiles, with webhooks.
- **Downloads**: the videos, images and audio of any post link, in the quality you pick,
  one file or a ZIP of all.

API keys, rate limits, caching, one error format and interactive docs come with all of
them. The web app (sign-in, keys, playground, downloads, guides) is in [../client](../client).

```
                 clients
                    │  X-API-Key
          ┌─────────▼─────────┐
          │  gateway (Node)   │  auth · rate limits · cache · errors · /docs
          └─────────┬─────────┘
       ┌──────┬─────┼──────┬──────────┬────────┬───────────┐   Redis (cache + rate limits)
    tiktok youtube twitter instagram threads  yandex  duckduckgo   ← Python scrapers, unmodified
```

No accounts or cookies are used anywhere: every scraper reads public data only.

## Quick start

### With Docker (deploy)

```bash
git clone <this repo> && cd api
cp .env.example .env
# put a key in API_KEYS:  cd gateway && npm run keygen -- me
docker compose up -d --build
```

The API is at `http://localhost:3000`, and the docs at `http://localhost:3000/docs`.

### Without Docker (local development)

Needs Node 22+ and Python 3.10+.

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # Windows
# .venv/bin/python -m pip install -r requirements-dev.txt     # macOS / Linux

cd gateway
npm install
cp ../.env.example .env        # then set API_KEYS (npm run keygen -- me)
npm run dev:all                # 7 scrapers on :8001-8007 + gateway on :3000
```

## Using it

### Catalog + run: pick a platform, pick an action

```bash
curl -H "X-API-Key: $KEY" http://localhost:3000/v1/catalog                  # 1. the platforms
curl -H "X-API-Key: $KEY" http://localhost:3000/v1/catalog/youtube          # 2. YouTube's actions, by category
curl -H "X-API-Key: $KEY" http://localhost:3000/v1/catalog/youtube/search   #    one action and its params

# 3. run it: params in the query string...
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/run?platform=youtube&action=search&query=lofi"
# ...or in a JSON body
curl -X POST -H "X-API-Key: $KEY" -H "Content-Type: application/json" http://localhost:3000/v1/run \
  -d '{"platform": "youtube", "action": "search", "params": {"query": "lofi"}}'
```

Each action has an `id` (its path with dots: `/videos/details` → `videos.details`), a
`category`, its `params` (type, required, allowed values, and an `example` on required
ones), `paginated`, its platform-route `endpoint`, and `unified` when the same data is
also available in the shared shape. `/v1/run` answers
`{ platform, action, endpoint, params, next_cursor?, data }`; send `next_cursor` back as
`cursor` for the next page. Unknown params, missing required ones and values outside a
fixed list are refused with a 400 that says what's allowed, before anything is scraped.

### Unified routes: same shape on every platform

```bash
# a profile, from one platform, several, or all five
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/profiles?platform=tiktok&user=nasa"
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/profiles?platform=all&user=nasa"

# anything from a pasted link: the platform comes from the URL
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/posts?url=https://youtu.be/kJQP7kiw5Fk"
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/posts/comments?url=https://x.com/elonmusk/status/1585841080431321088"

# pages, with a cursor for the next one
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/users/posts?platform=instagram&user=nasa"
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/search?platform=youtube,threads&q=mars"
```

| Route | Input | Returns | Platforms |
|---|---|---|---|
| `GET /v1/profiles` | `user` or `url` | `Profile` | all 5 |
| `GET /v1/posts` | `id` or `url` | `Post` | all 5 |
| `GET /v1/users/posts` | `user` or `url`, `cursor` | page of `Post` | all 5 (X: latest posts only, no cursor) |
| `GET /v1/posts/comments` | `id` or `url`, `cursor` | page of `Comment` | all 5 (X, Threads: first page only) |
| `GET /v1/search` | `q`, `cursor` | page of `Post` | all but X (X requires a login to search) |
| `GET /v1/resolve` | `url` | platform, type, id, username | instant, no scraping |

- **`platform`** is `tiktok`, `youtube`, `x` (or `twitter`), `instagram` or `threads`.
  Profiles, user posts and search also take a comma list or `all`; the answer is then
  `{ "results": [{ "platform", "ok", "data" | "error" }] }`, and one platform failing
  doesn't fail the others.
- **`url`** can replace `platform` + `user`/`id`: profile links, post links, short and
  share links (`youtu.be`, `vm.tiktok.com`) all work. A post link given to
  `/v1/profiles` fetches its author.
- **`include_raw=true`** adds the scraper's original answer as `raw`, for fields the
  shared shape doesn't carry.
- Every key is always present; what a platform doesn't expose is `null`.

A `Post` looks like this on every platform:

```json
{
  "platform": "threads", "id": "4046963537985271276", "url": "https://www.threads.com/@zuck/post/Dgps-VkkfXs",
  "type": "video", "is_short_form": false, "title": null, "text": "Shipped 🚀", "language": "en",
  "created_at": "2026-12-07T15:04:30Z", "created_text": null,
  "author": { "id": "63055343223", "username": "zuck", "name": "Mark Zuckerberg", "avatar": "https://…", "verified": true, "url": "https://www.threads.com/@zuck" },
  "stats": { "views": null, "likes": 7163, "comments": 717, "shares": 152, "reposts": 273, "quotes": 57, "saves": null },
  "thumbnail": "https://…", "duration_seconds": null,
  "media": [{ "type": "video", "url": "https://…mp4", "thumbnail": "https://…", "width": 1080, "height": 1920, "duration_seconds": null }],
  "hashtags": ["muse"], "mentions": [], "is_reply": false
}
```

Pages are `{ platform, items, count, total, next_cursor, has_more }`. The full schemas
(`Profile`, `Post`, `Comment`, `Media`, `Author`) are in `/docs`.

Platform quirks the shape can't hide: YouTube lists give relative time (`created_text:
"3 days ago"`, `created_at: null`) and no direct video file (`media[].url` is null: use
`/v1/youtube/videos/streams`); Instagram list items of carousels carry only the first
slide (`/v1/posts` has them all).

### Platform routes: everything each scraper can do

```bash
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/tiktok/ads/top?country=US"
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/youtube/videos/transcript?video=kJQP7kiw5Fk"
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/x/trends?location=US"
```

Every endpoint is `GET /v1/{platform}{path}`, with the same paths and params as the
scraper's own README, and the scraper's JSON returned unchanged. `/v1/x/...` and
`/v1/twitter/...` are the same, as are `/v1/ddg/...` and `/v1/duckduckgo/...`.

| Platform  | Base             | Endpoints | Scraper |
|-----------|------------------|-----------|---------|
| TikTok    | `/v1/tiktok`     | 41 | [omkarcloud/tiktok-scraper](https://github.com/omkarcloud/tiktok-scraper) |
| YouTube   | `/v1/youtube`    | 28 | [omkarcloud/youtube-scraper](https://github.com/omkarcloud/youtube-scraper) |
| X         | `/v1/x`          | 20 | [omkarcloud/twitter-scraper](https://github.com/omkarcloud/twitter-scraper) |
| Instagram | `/v1/instagram`  | 19 | [omkarcloud/instagram-scraper](https://github.com/omkarcloud/instagram-scraper) |
| Threads   | `/v1/threads`    | 16 | [omkarcloud/threads-scraper](https://github.com/omkarcloud/threads-scraper) |
| Yandex    | `/v1/yandex`     | 5  | [omkarcloud/yandex-scraper](https://github.com/omkarcloud/yandex-scraper) |
| DuckDuckGo | `/v1/duckduckgo` | 6 | [omkarcloud/duckduckgo-scraper](https://github.com/omkarcloud/duckduckgo-scraper) |

Yandex and DuckDuckGo (web, images, videos, news, places, suggestions, reverse image search)
are search engines, so they only have platform routes, not the unified routes, jobs or downloads.
DuckDuckGo web search from page 2 on runs the site's JavaScript challenge with Node.js, so `node`
must be on the scraper's PATH (it is in both Docker setups).

Browse and try everything at **`/docs`** (OpenAPI JSON at `/docs/json`), or list the
platform routes with `GET /v1/platforms`.

### Authentication

API calls send a key: `X-API-Key: <key>`, `Authorization: Bearer <key>`, or (least safe,
it ends up in logs) `?api_key=<key>`.

**Accounts** (MongoDB + Brevo): people sign in with a 6-digit email code, no password. A
new account gets a first key; up to 5 named keys can be created, regenerated or revoked on
the web app's *API & Developers* page. A full key is shown once; only its hash is stored.
Usage, rate limits and jobs belong to the email.

| Route | Who | Does |
|---|---|---|
| `POST /v1/auth/request-code` `{email}` | anyone | emails a code (10 min, 5 tries; 1 a minute, 5 an hour) |
| `POST /v1/auth/verify` `{email, code}` | anyone | `{ token, api_key? }`: a 30-day session token |
| `GET /v1/auth/session`, `POST /v1/auth/logout` | session | who is signed in / sign out |
| `GET`, `POST /v1/account/keys` | session | list / create `{name}` |
| `POST /v1/account/keys/:id/regenerate`, `DELETE /v1/account/keys/:id` | session | replace / revoke |
| `GET /v1/me` | key or session | email, plan, 30 days of usage |

The web app sends the session token as `Authorization: Bearer ss_...` (no cookies, so it
works when the app and API are on different domains, including Safari on iOS). The token
is accepted only in that header, never in a URL. Managing keys needs a session: a leaked
key can't create more keys. Without `BREVO_API_KEY` in development, codes are written to
the gateway log.

**Static keys** in `API_KEYS` (`alice:sk_live_...`) keep working for admins and development.

### Responses

Success: a unified shape (unified routes) or the scraper's JSON unchanged (platform
routes). Headers:

| Header | Meaning |
|---|---|
| `X-Cache` | `HIT`, `MISS`, or `BYPASS` |
| `X-Platform` | which scraper answered |
| `X-Request-Id` | quote it when reporting a problem (you can also send your own) |
| `X-RateLimit-Limit` / `-Remaining` / `-Reset` | your key's budget |

Errors always have this shape:

```json
{ "error": { "code": "not_found", "message": "user not found", "platform": "tiktok", "request_id": "…" } }
```

| `code` | HTTP | Meaning |
|---|---|---|
| `bad_request` | 400 | missing or invalid param (`details` lists them per field) |
| `not_supported` | 400 | the platform can't do this (e.g. search on X) or the link isn't a supported platform |
| `unauthorized` | 401 | missing or wrong API key |
| `not_found` / `route_not_found` | 404 | no such user/post, or no such endpoint |
| `rate_limited` | 429 | over your key's limit; see `Retry-After` |
| `platform_blocked` | 502 | the platform refused the scraper; retry later or set a proxy |
| `upstream_error` | 502 | the scrape failed (network, parse) |
| `scraper_unavailable` | 503 | that scraper is down |
| `upstream_timeout` | 504 | the scraper took longer than `UPSTREAM_TIMEOUT_MS` |

### Caching

Successful answers are cached in Redis, or in memory without Redis. TTLs: 2 min for
feeds, trends and live; 5 min for search, comments and timelines; 10 min for
profiles and details; 24 h for ID lookups. Param order doesn't matter, identical
requests that arrive together share one scrape, and `Cache-Control: no-cache`
forces a fresh one. Errors are never cached. Unified and platform routes share the
cache: `/v1/profiles?platform=tiktok&user=x` and `/v1/tiktok/users/profile?user=x`
are one scrape.

## Downloads

Give any post link; get its media. The gateway downloads the files and streams them to
you, because many platform links only work from the server that found them (YouTube),
from the video's region, or with the scraper's session (TikTok).

```bash
# 1. what's in the post: items, qualities, and a signed download link for each
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/media?url=https://youtu.be/kJQP7kiw5Fk"

# 2. download: the signed links need no key (valid 30 min), so they work in a browser
curl -OJ "http://localhost:3000/v1/download/<token>"

# or with the key, server to server
curl -OJ -H "X-API-Key: $KEY" "http://localhost:3000/v1/download?url=https://youtu.be/kJQP7kiw5Fk&quality=720p"
curl -OJ -H "X-API-Key: $KEY" "http://localhost:3000/v1/download?url=https://youtu.be/kJQP7kiw5Fk&item=audio&format=mp3"
```

| | Video | Images / audio |
|---|---|---|
| TikTok | every quality (H.264 by default; H.265 is smaller). The play link first, **yt-dlp** if it isn't served to this server's region | photo posts' images; the sound as mp3 |
| YouTube | 144p up to 4K: video and audio joined by **ffmpeg** without re-encoding (1080p H.264 by default) | audio as m4a, or mp3 (ffmpeg) |
| Instagram | each reel / carousel video, largest first | each carousel image, original size |
| Threads | each video (high / medium / low) | each image, largest |
| X | each video or GIF, by resolution | images at original size |

- `/v1/media` answers `items[]` (kind, size, duration, `qualities[]` with ids like `720p`,
  each with its own `download_url`), `audio` (formats), and `zip_url` when a post has
  several items. `/v1/download` takes `item` (0, 1, …, `all` for the ZIP, or `audio`),
  `quality` (an id, `best` or `smallest`) and `format` (`m4a` / `mp3` for audio).
- Plain files support `Range`, so downloads can resume. Files are named
  `platform-postid[-n][-quality].ext`.
- Limits: 2 GB per file (`DOWNLOAD_MAX_BYTES`), 3 downloads at once per caller
  (`DOWNLOAD_MAX_CONCURRENT`). Downloads and their bytes count in each email's usage
  (`/v1/me`); the free plan has no cap.
- Only files from each platform's own media hosts are fetched, also after redirects.
- Live streams can't be downloaded. Without ffmpeg, YouTube offers only its muxed formats
  (often none) and no mp3; without yt-dlp, TikTok videos work only when the play link does.
- **Responsible use:** download public content you have the right to use. Platforms'
  terms often forbid downloading (YouTube's do), and the content belongs to its creators.

## Background jobs

For pulls too big for one request. `POST /v1/jobs` answers `202` at once; the job then
pages through the platform in the background (pausing `JOB_PAGE_DELAY_MS` between
pages), retries failed pages, and stores results you can read while it runs.

```bash
# 5,000 comments of a video, with a webhook when done
curl -X POST http://localhost:3000/v1/jobs -H "X-API-Key: $KEY" -H "Content-Type: application/json" -d '{
  "type": "comments", "url": "https://www.youtube.com/watch?v=kJQP7kiw5Fk", "limit": 5000,
  "webhook": "https://your-app.example.com/hooks/scraper"
}'
# bulk lookups: links from any platform (or usernames / ids with "platform")
curl -X POST http://localhost:3000/v1/jobs -H "X-API-Key: $KEY" -H "Content-Type: application/json" -d '{
  "type": "profiles", "inputs": ["https://www.youtube.com/@NASA", "https://x.com/nasa", "https://www.instagram.com/nasa/"]
}'

curl -H "X-API-Key: $KEY" http://localhost:3000/v1/jobs/$JOB                               # status + progress
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/jobs/$JOB/results?offset=0&limit=1000"  # JSON pages
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/jobs/$JOB/results?format=csv" -o out.csv
curl -H "X-API-Key: $KEY" "http://localhost:3000/v1/jobs/$JOB/results?format=ndjson" -o out.ndjson
curl -X DELETE -H "X-API-Key: $KEY" http://localhost:3000/v1/jobs/$JOB                     # cancel / delete
```

| `type` | Input | Results |
|---|---|---|
| `comments` | `platform` + `id`, or `url` of a post; `limit` | Comments |
| `user_posts` | `platform` + `user`, or `url` of a profile; `limit` | Posts |
| `search` | `platform` + `q`; `limit` (not on X) | Posts |
| `profiles`, `posts` | `inputs`: usernames / ids (with `platform`) or links, up to 1000 | `{input, platform, ok, data \| error}` |

- **Status**: `queued` → `running` → `completed` (`stop_reason`: `limit_reached`,
  `no_more_pages`, `no_new_items`, `all_inputs_done`), `failed` (a page kept failing after
  retries; `error` says why) or `cancelled`. Failed and cancelled jobs keep what they collected.
- **DELETE** stops a queued or running job after its current page; on a finished job it
  deletes the job and its results.
- **Limits**: jobs are private to the key that made them; 5 queued or running per key;
  finished jobs are kept 72 hours (`JOB_MAX_ACTIVE_PER_KEY`, `JOB_RETENTION_HOURS`).
- **CSV** flattens nested fields into columns (`author.username`, `stats.likes`). Values
  starting with `= + - @` get a leading `'` so spreadsheets don't run them as formulas;
  JSON and NDJSON keep exact values.
- **Storage**: with Redis (Docker), jobs survive restarts and continue from their saved
  cursor; a graceful shutdown pauses running jobs and requeues them. Without Redis they
  live in memory and are lost on restart.

### Webhooks

When a job with a `webhook` completes or fails, the gateway POSTs
`{ "event": "job.completed" | "job.failed", "job": { ... } }` with headers `X-Event`,
`X-Job-Id`, `X-Timestamp` and, when `WEBHOOK_SECRET` is set, `X-Signature: sha256=<hex>`:
the HMAC-SHA256 of `"<X-Timestamp>.<raw body>"`. Any 2xx counts as delivered; other
answers are retried 3 times with growing pauses (4xx other than 408/429 are not retried).

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

function verifyWebhook(rawBody, headers, secret) {
  const ts = headers['x-timestamp']
  if (!ts || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false  // replay guard
  const expected = 'sha256=' + createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex')
  const got = String(headers['x-signature'] ?? '')
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected))
}
```

Webhooks to private or local addresses are refused (whoever holds a key picks the URL),
unless `WEBHOOK_ALLOW_PRIVATE=true`, and redirects are not followed.

## Configuration

See [.env.example](.env.example). The ones you'll touch:

| Variable | Default | |
|---|---|---|
| `MONGODB_URI` | — | accounts and self-serve keys (see Authentication) |
| `BREVO_API_KEY` / `BREVO_SENDER_EMAIL` | — | sends the email codes |
| `API_KEYS` | — | static keys; needed when there's no `MONGODB_URI` (or `AUTH_DISABLED=true`) |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW` | `120` / `1 minute` | per key |
| `REDIS_URL` | — | set by Compose |
| `{PLATFORM}_PROXY` | — | e.g. `TIKTOK_PROXY`: only if a platform is blocked where you run |
| `YOUTUBE_PROXY` | — | used by the YouTube scraper and by YouTube downloads (yt-dlp) |
| `YOUTUBE_COOKIES` | — | a signed-in YouTube session (cookies.txt, as text or base64) for servers YouTube bot-checks; yt-dlp then lists the qualities and downloads signed in. See [.env.example](.env.example) |
| `UPSTREAM_TIMEOUT_MS` | `90000` | |
| `TRUST_PROXY` | `false` | set behind nginx / Cloudflare |
| `CORS_ORIGIN` | — | web apps allowed to call the API (comma-separated), e.g. `http://localhost:5173` |
| `JOB_CONCURRENCY` / `JOB_PAGE_DELAY_MS` | `2` / `1000` | jobs at once; pause between pages |
| `WEBHOOK_SECRET` | — | signs webhooks (`X-Signature`) |

**TikTok note:** TikTok is blocked in some countries (and on some networks). There,
set `TIKTOK_PROXY`. TikTok also answers video search only from the US and user
search only from Europe; put `{country}` in the proxy URL if your provider supports it.

## Updating the scrapers

The seven scrapers are copied into `scrapers/` as ordinary files, and their code is never edited
here. `scrapers/VERSIONS.json` records the upstream commit each came from.

```bash
node tools/update-scrapers.mjs --check   # which ones have something new (changes nothing)
node tools/update-scrapers.mjs           # update the ones that do (or name one: ... youtube)
cd gateway
npm run manifest                         # regenerate platform routes + docs from their code
npm run dev:all                          # in another terminal, then:
node scripts/capture-fixtures.mjs        # save fresh real answers to test/fixtures
npm test                                 # a failing converter test = a scraper changed its output
```

An update replaces a scraper's files with upstream's latest, so commit first if you want an easy
way back (`git diff scrapers/` shows exactly what changed). The YouTube downloader works the
same way: `yt-dlp` is pinned in `requirements-dev.txt` and the Dockerfile; bump both together.

`npm run manifest` reads each scraper's route table and parameter schemas
([tools/dump_endpoints.py](tools/dump_endpoints.py)), so new endpoints and params show
up in the platform routes and `/docs` automatically. The converters behind the unified
routes ([gateway/src/unified/normalize/](gateway/src/unified/normalize/)) are tested
against real captured answers, so a changed output shape shows up as a failing test.

## Project layout

```
api/
├── gateway/                 Node.js + TypeScript (Fastify)
│   ├── src/
│   │   ├── app.ts           plugins, error handler, public routes
│   │   ├── routes/catalog.ts    /v1/catalog, /v1/run
│   │   ├── routes/unified.ts    /v1/profiles, /posts, /users/posts, /posts/comments, /search, /resolve
│   │   ├── routes/jobs.ts       /v1/jobs
│   │   ├── routes/keys.ts       /v1/keys/* (email code -> key), /v1/me
│   │   ├── routes/downloads.ts  /v1/media, /v1/download
│   │   ├── downloads/       media per platform, signed links, streaming (ffmpeg, yt-dlp, ZIP)
│   │   ├── accounts/        MongoDB accounts, keys, codes, usage; Brevo email; plans
│   │   ├── catalog/         actions by platform and category, example values
│   │   ├── jobs/            job store (memory / Redis), runner, webhooks, CSV
│   │   ├── routes/scrapers.ts   /v1/{platform}/... pass-through
│   │   ├── unified/         shared types, link detection, one converter per platform
│   │   ├── scrape.ts        cache + coalescing in front of every scraper call
│   │   ├── upstream.ts      scraper client + error mapping
│   │   ├── auth.ts          API keys
│   │   ├── cache.ts         Redis / memory cache
│   │   ├── platforms.ts     platform registry + cache TTLs
│   │   └── manifest.json    generated: every endpoint and its params
│   ├── test/                vitest: fake scrapers + real captured answers (fixtures/)
│   └── scripts/             dev-all, keygen, manifest, capture-fixtures
├── scrapers/                the seven scrapers, unmodified (VERSIONS.json: where from)
├── tools/                   manifest generator (Python)
└── docker-compose.yml
```

## Responsible use

These scrapers collect publicly visible data without logging in. Respect each
platform's terms and local law (GDPR and similar laws apply to personal data), keep
rate limits reasonable, and don't build profiles of private individuals.

## License

Not chosen yet: add a LICENSE file before publishing. The bundled scrapers are
MIT-licensed by their authors (see [NOTICE.md](NOTICE.md)), which allows any license here.
