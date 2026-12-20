# Jackson

Jackson is a Telegram bot that downloads TikTok, YouTube, Instagram, Threads and X posts through the
scraper API gateway (`../api`). Plain JavaScript (ES modules), Node 20.6 or newer, one
dependency ([grammY](https://grammy.dev)).

## Personality

Jackson is warm, quick and a little cheeky. Everything he says lives in `src/persona.js`:
the welcome, help, status lines, errors, the bot's profile texts, and the instructions that
give the AI his character. Change his voice there. Some lines pick at random from a few
versions, so he doesn't sound like a recording. The original caption is always sent as it is.

On start, the bot sets its display name, command menu, the text in an empty chat and the
profile blurb. It only sends what changed, because Telegram limits how often a name can change.
The @username can only be changed in @BotFather.

## AI (Google Gemini, optional)

With `GEMINI_API_KEY` set:
- **Caption tools:** every caption gets **✍️ Rewrite** and **🌐 Translate**.
  - Rewrite offers six styles: paraphrase, shorter, funnier, professional, casual, and X post (at most 270 characters). **🔁 Another take** asks for a fresh version.
  - Translate lists ten common languages, with the person's own Telegram language first.
  - Results arrive as replies to the original caption, which is never changed.
- **Search in plain words:** "find funny cat videos on TikTok" in chat. Gemini recognises the request in the same call as the chat reply (a function call), the bot searches through the gateway (`/v1/search`) and shows up to 8 results, each with a ⬇️ button. `/search tiktok funny cats` does the same without any AI.
- **Chat:** in a private chat, anything that isn't a link. Jackson remembers the last 10 messages, and `/new` starts over. In groups he only reacts to links.

### Keeping usage down

| | |
|---|---|
| Menus (Rewrite, Translate, Back) | no AI call |
| `/search`, the ⬇️ buttons | no AI call |
| Search asked in chat | part of the chat call, no extra call |
| The same rewrite or translation again | from the cache (6 hours), no AI call |
| Thinking | asked to stay low, since thinking tokens are billed as output |
| Per person | 20 AI answers per 10 minutes |
| Whole bot | `AI_DAILY_LIMIT` per UTC day (default 500, `0` turns AI off) |

`/usage` shows today's calls, cache hits and tokens to the ids in `ADMIN_USER_IDS`.

The model defaults to `gemini-flash-latest`, Google's alias for their current Flash model. To
pin one, set `GEMINI_MODEL` to an id from https://ai.google.dev/gemini-api/docs/models.
The bot checks the key and model at start. If either is wrong, it logs why and turns AI off;
downloads still work. History, captions, results and the cache are kept in memory, so a
restart clears them.

## YouTube backup (optional)

With `RAPIDAPI_KEY` set (subscribed to [YouTube Media Downloader](https://rapidapi.com/DataFanatic/api/youtube-media-downloader)),
YouTube links fall back to it in two cases:
- **Lookup:** the gateway can't look the video up.
- **Download:** a gateway download fails partway. The backup is asked once per post.

YouTube gives video and audio as separate streams, so the bot joins them with **ffmpeg**,
without re-encoding, which is fast. It uses H.264 mp4 video (plays on every phone) and AAC
audio, the largest that fits under 50 MB. ffmpeg comes with the `ffmpeg-static` package.

The free RapidAPI plan has 100 requests, and each backup use costs 1. If the backup fails
too, the user sees the gateway's original error.

## Profile

`npm run profile` applies the name, command menu and descriptions now; the bot also does this
on start. `npm run profile -- --photo` also uploads `assets/profile.jpg` as the profile photo
(a square JPG). `assets/profile-full.png` is the full-size version.

## How it works

1. Someone sends the bot a post link.
2. The bot looks up the post's media (`GET /v1/media`) and asks:
   **🎬 Video only** or **📝 Video + caption** ("Media" instead of "Video" for photo posts).
3. **Video only** sends just the file(s). **Video + caption** sends the file(s), then the
   post's full original caption as a separate message below it, as plain text. The caption
   comes from `GET /v1/posts`. For YouTube it's the title, then the description. If the post
   has no caption, the bot says so.

Details:
- Carousels are sent as albums of up to 10.
- Telegram bots can upload at most 50 MB. The bot uses the post's default quality when it
  fits, otherwise the best quality that fits. When nothing fits, it sends a download link
  from the gateway, valid 30 minutes.
- Each person can run one download at a time. Choices expire after 15 minutes. Only the
  person who sent the link can press the buttons.
- Files are stored in a temp folder while sending and deleted afterwards.

## Setup

```bash
npm install
```

Fill in `.env` (see `.env.example`):

| Variable | |
|---|---|
| `TELEGRAM_BOT_TOKEN` | from [@BotFather](https://t.me/BotFather) |
| `SCRAPER_API_URL` | the gateway's base URL, without `/v1`. It must be public for the "too big" links to work |
| `SCRAPER_API_KEY` | a gateway API key |
| `MAX_UPLOAD_MB` | optional, default 50 |
| `ALLOWED_USER_IDS` | optional, comma-separated Telegram user ids; empty means anyone |
| `GEMINI_API_KEY` | optional, from https://aistudio.google.com/apikey; turns on paraphrasing and chat |
| `GEMINI_MODEL` | optional, default `gemini-flash-latest` |
| `AI_DAILY_LIMIT` | optional, AI answers per UTC day for the whole bot, default 500 |
| `ADMIN_USER_IDS` | optional, Telegram user ids that may use `/usage` |
| `RAPIDAPI_KEY` | optional, the YouTube backup |

## Run

```bash
npm start      # reads .env when there is one
npm run dev    # restarts on file changes
```

## Deploy

The bot uses long polling: it needs **no port and no public URL**, just an always-on process.
That rules out serverless functions; use a VPS, Railway, Fly.io, a Render background worker,
or any Docker host. On hosts that put a web service to sleep, the bot stops answering.

1. Build from `tg_bot/`: `docker build -t jackson .` The image includes ffmpeg. Without
   Docker, use `npm ci --omit=dev && npm start` on Node 22.9 or newer, with ffmpeg installed.
2. Set the variables from `.env.example` in the host's settings. Don't upload `.env`.
3. **Run exactly one copy**, and **stop your local `npm run dev` first**. Two copies with the same
   token fight over updates (Telegram answers 409 Conflict), and chat history, buttons and
   caches live in memory, per copy.
4. A restart forgets open buttons, chats and caches. Old buttons then say they've expired.

**Hosts that run everything as a web service** give the app a `PORT` and fail the deploy when
nothing answers there. When `PORT` is set, the bot answers every HTTP request on it with
`200 {"ok":true,"bot":"running"}`, so the health check passes. Without `PORT` it opens nothing.

**ffmpeg** comes with the `ffmpeg-static` package, so the YouTube backup works whichever
Dockerfile the host builds with. `FFMPEG_PATH` overrides it.

## Files

```
src/index.js    start / stop
src/config.js   environment
src/api.js      gateway client (media, post, download to a temp file)
src/bot.js      commands, link messages, buttons, search, chat
src/send.js     quality choice, albums, "too big" links
src/caption.js  caption text and splitting at 4096 characters
src/links.js    finds a supported link in a message
src/pending.js  waiting choices, per-user lock, captions, chat history, AI limits
src/persona.js  Jackson's voice: every message the bot writes, and the AI's instructions
src/ai.js       Gemini client: rewrite, translate, chat (with the search tool), cache, usage
src/youtube.js  YouTube backup through RapidAPI
src/profile.js  name, commands, descriptions, photo
scripts/profile.js  applies the profile without starting the bot
```
