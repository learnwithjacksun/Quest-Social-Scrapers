# Deploy: API on Render, web app on Vercel

One repository with two folders: `api/` goes to Render, `client/` goes to Vercel.
Keep it **private**: the test fixtures contain real public posts and comments.

## 1. API on Render (a normal Web Service)

**New > Web Service**, pick the repository, then set:

| Setting | Value |
|---|---|
| Language | **Docker** |
| Root Directory | **`api`** |
| Dockerfile Path | leave the default (`Dockerfile` inside `api`) |
| Health Check Path | `/ping` |

No build or start command is needed: the Dockerfile runs the gateway and all seven scrapers.

Environment variables (add them **before** the first deploy, the server won't start without
them). Copy the first group from your `gateway/.env`; don't copy `PORT`.

| Variable | Value |
|---|---|
| `MONGODB_URI`, `KEY_ENCRYPTION_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | same as local |
| `MONGODB_DB` | `social_scraper` |
| `CORS_ORIGIN` | your Vercel address (step 2), e.g. `https://your-app.vercel.app`, no slash at the end |
| `PUBLIC_URL` | this service's address |
| `TRUST_PROXY` | `true` |
| `JOB_CONCURRENCY`, `DOWNLOAD_MAX_YTDLP` | `1` (the free instance is small) |
| `DOWNLOAD_MAX_CONCURRENT` | `2` |

In **MongoDB Atlas > Network Access**, allow Render to connect (`0.0.0.0/0`, or the outbound
addresses shown on the service's page). Then check `https://<service>.onrender.com/ping`
answers `{"status":"ok"}`, and `/health`.

(`render.yaml` is only for Blueprint deploys; a Web Service ignores it.)

## 2. Web app on Vercel

**Add New > Project**, pick the same repository, then:

1. Root Directory: **`client`** (`vercel.json` there sets the build and routing).
2. Environment variable `VITE_API_URL=https://<service>.onrender.com` (no slash at the end).
   Changing it later needs a redeploy.
3. Deploy, then put the address Vercel gives you into `CORS_ORIGIN` on Render.

## 3. Keep it awake

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake.
Open [script.google.com](https://script.google.com), create a project, paste
[deploy/keep-awake.gs](deploy/keep-awake.gs), put your address in `URL`, and run `setup` once.

`/ping` needs no key and touches no scraper or database. The free plan's monthly hours cover
one service running all the time, not two.

## What to watch on the free plan

- **Memory (512 MB).** Six processes fit, but a large download can run out of memory and restart
  the service. A paid instance fixes that.
- **Blocked platforms.** YouTube and Instagram often challenge data-center addresses. If they
  do, set `YOUTUBE_PROXY` / `INSTAGRAM_PROXY`. `YOUTUBE_PROXY` is used for YouTube data and for
  YouTube downloads, so video traffic counts against your proxy's bandwidth. If YouTube still
  answers "Sign in to confirm you're not a bot", also set `YOUTUBE_COOKIES` (how to get them is in
  [.env.example](.env.example)).
- **Sign-in emails fail on Render but work at home.** Check Brevo > Security > Authorized IPs.
- **Restarts and deploys** clear the cache and background jobs (there is no Redis here). To keep
  jobs, add a Redis (Render Key Value) and set `REDIS_URL`.
