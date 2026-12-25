# Jackson (@tryjackson_bot)

A Telegram bot that downloads TikTok, YouTube, Instagram, Threads and X posts, and searches
the web (DuckDuckGo, with Yandex as backup), through the scraper API gateway (`../api`). Plain JavaScript (ES modules), Node 22.9+, grammY.

Jackson is nonchalant, lazy and dry, but he always delivers. Capitals are the only formal thing about him. Every line he says, and the
instructions that give the AI his character, live in `src/persona.js`.

## What it does

| Send | Jackson |
|---|---|
| a post link | 🎬 Just video · 📝 With caption · 🎵 Audio (when the post has a sound track). A single video then asks for the quality ("1080p · H.265 · 10 MB", ⚡ Best that fits); one over 50 MB comes as its signed download link (valid 30 min) instead of a smaller file |
| a profile link, or `@handle` | creator card (avatar, followers, bio) and 📼 latest posts with ⬇️ buttons; `@handle` checks every platform |
| "find cats on tiktok", "#fyp", `/search tiktok cats` | search through the gateway, no AI needed; if one platform's search is down, he searches the others |
| "search the web for …", "google …", `/web …` | web results with links, DuckDuckGo's quick answer, ⬇️ for video links, ➡️ More |
| "pictures of …", "… wallpapers", `/img …` | an album of 10 pictures, their sources, ➡️ More |
| "news about …", "… news", `/news …` | headlines with source and time |
| `/video …` | videos from the whole web, ⬇️ for the ones Jackson can download |
| "pizza near me", "hotels in Lekki", `/places …`, a shared 📍 location | places with rating, address, phone, opening state and a map link; "near me" asks for the location once (kept 15 min) |
| a voice note | Whisper writes it down, then it's handled like typed text |
| anything else | chat (AI); for things that change (news, scores, prices) the AI searches the web, answers from the results, and lists the sources |

Under captions: ✍️ Rewrite (6 styles, 🔁 again) and 🌐 Translate. Under videos: 📝 Transcript
and 💬 Vibe check (an AI summary of the comments). `/me` sets how Jackson addresses you and which
daily messages you get. `/new` wipes his chat memory: the last 20 messages, kept 24 hours in RAM
and cleared on restart.

## Daily messages

🌅 morning (07:00–09:00), 💡 vibe of the day (12:00–17:00), 🌙 night (21:30–23:00) and 👀 nudges
for people who've been away 18 h or more (10:00–21:00). All times are in `BOT_TIMEZONE`.

- **Spread out:** each person gets a fixed minute inside each window.
- **Limits:**
  - each kind at most once a day, and 3 messages a day in total
  - at most one nudge a day
  - nudges stop after 2 ignored in a row, and start again when the person comes back
- **Opting out:** every message has a 🔕 button; `/me` turns any kind on or off. People who
  blocked the bot are left alone.
- **Where the lines come from:**
  - **Morning, night and nudge:** Groq writes a fresh batch once a day per kind (about 3 AI calls
    a day in total, not per person). There are curated fallbacks in `src/daily-content.js`.
  - **The daily vibe** is curated and never AI, so there are no made-up quotes. It rotates
    between well-known quotes with solid attribution, laws of nature, mindset lines and motivation.
- **The user list** is saved in `DATA_DIR/users.json`. On a host without a persistent disk it
  starts empty after each redeploy and refills as people use the bot. Mount a volume at
  `DATA_DIR` to keep it. `DAILY_MESSAGES=off` turns all of this off.

## AI (optional)

Groq first, then a second Groq model, then Gemini. A provider that just failed is skipped for
a minute. Voice notes and transcripts use Groq Whisper (`whisper-large-v3-turbo`).

**Search never needs AI.** Without any key, links, search (posts and the web), places, creators and 🎵 still work.
An answer from the web costs two AI calls (the search request, then the answer).

**Limits:**
- 20 AI answers per person per 10 minutes
- `AI_DAILY_LIMIT` per day (default 500)
- repeats come from a cache

`/usage` shows today's use.

## YouTube backup and ffmpeg

When the gateway fails on YouTube, RapidAPI's "YouTube Media Downloader" steps in
(`RAPIDAPI_KEY`). YouTube serves video and audio as separate streams, so **ffmpeg** joins
them. ffmpeg also prepares audio for transcripts.

At start the bot looks for ffmpeg in this order: `FFMPEG_PATH`, the `ffmpeg-static` package,
the system's ffmpeg. If none works (hosts that skip npm install scripts never get
ffmpeg-static's program), **it downloads the same build itself** into the temp folder (about
80 MB, once per container). `/status` shows which one is in use.

## Admin

Ids in `ADMIN_USER_IDS` get their own command menu:
- `/status`: AI chain, voice, YouTube backup, ffmpeg, users, daily messages, uptime
- `/usage`: AI calls per model, fallbacks, cache hits, minutes of audio, tokens

## Setup

```bash
npm install
npm start        # reads .env if there is one
npm run dev      # restarts on changes
npm run profile  # applies name, commands and descriptions now (--photo: assets/profile.jpg too)
```

| Variable | |
|---|---|
| `TELEGRAM_BOT_TOKEN` | from @BotFather |
| `SCRAPER_API_URL`, `SCRAPER_API_KEY` | the gateway (public URL, without `/v1`) |
| `GROQ_API_KEY` | main AI + voice (optional) |
| `GEMINI_API_KEY` | AI fallback (optional) |
| `RAPIDAPI_KEY` | YouTube backup (optional) |
| `ADMIN_USER_IDS` | admin menu (optional) |
| `BOT_TIMEZONE` | daily messages' time zone, e.g. `Africa/Lagos` (default UTC) |
| `DATA_DIR` | where `users.json` lives (default `data`) |
| `DAILY_MESSAGES` | `off` to turn them off |
| `MAX_UPLOAD_MB`, `ALLOWED_USER_IDS`, `AI_DAILY_LIMIT`, `GROQ_MODEL`, `GROQ_WHISPER_MODEL`, `GEMINI_MODEL`, `FFMPEG_PATH` | optional, see `.env.example` |

## Deploy

The bot needs an always-on process, with no public URL. It uses long polling.
- **Health checks:** when the host sets `PORT`, the bot answers on it, so host health checks pass.
- **One copy:** run exactly one copy per token, and stop a local `npm run dev` first.
- **Host settings:** put the variables in the host's settings, not an uploaded `.env`.
- **Docker:** the Dockerfile here includes ffmpeg, but the bot doesn't need it to.

**TikTok search.** TikTok refuses keyword video search from the deployed scraper (it needs
residential proxies, `TIKTOK_PROXY` in the TikTok scraper's environment). Hashtag videos,
people search, trending, profiles and creators' posts still work, which is why Rello's TikTok
tabs work. So Jackson searches TikTok by hashtag when keyword search fails: "funny cats"
becomes #funnycats, then #funny. Mixed searches get TikTok's hashtag videos too. If
hashtags find nothing either, he searches the other platforms. With `TIKTOK_PROXY` set on the
scraper, keyword search comes back on its own.

## Files

```
src/index.js          start / stop (health check, ffmpeg, AI check, profile, scheduler)
src/bot.js            commands, messages, buttons
src/persona.js        Jackson's voice and the AI instructions
src/ai.js             AI chain (Groq → Gemini), Whisper, rewrite/translate, vibe check, daily lines
src/api.js            gateway client
src/send.js           downloads and uploads, qualities, MP3
src/web.js            web, pictures, news, videos, places (DuckDuckGo → Yandex)
src/tg.js             small Telegram helpers (edit, typing, long texts)
src/transcript.js     📝 transcripts
src/youtube.js        YouTube backup (RapidAPI)
src/ffmpeg.js         finds or downloads ffmpeg
src/intent.js         plain search requests (posts and the web), no AI
src/links.js          link finding, post vs profile, @handle
src/scheduler.js      daily messages
src/daily-content.js  quotes, facts, fallback lines
src/store.js          users.json
src/pending.js        in-memory state (choices, chats, captions, results)
src/profile.js        name, commands, descriptions, photo
src/health.js         answers health checks on PORT
src/config.js         environment
```
