# Deploy: API on Render, web app on Vercel

Two repositories: this one (`api/`) for Render, and `client/` for Vercel.
Keep them **private**: the test fixtures contain real public posts and comments.

## 1. Push

```bash
# in api/  (already a git repo, scrapers are submodules)
git add -A
git commit -m "Social scraper API"
git remote add origin https://github.com/<you>/social-scraper-api.git
git push -u origin main

# in client/
git init -b main
git add -A
git commit -m "Social scraper web app"
git remote add origin https://github.com/<you>/social-scraper-web.git
git push -u origin main
```

## 2. API on Render

1. **New > Blueprint**, pick the API repo. `render.yaml` creates one Docker web service that
   runs the gateway and all five scrapers.
2. Fill in the variables it asks for (copy the values from your `gateway/.env`):
   `MONGODB_URI`, `KEY_ENCRYPTION_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`,
   `BREVO_SENDER_NAME`. Set `PUBLIC_URL` to the service's address. `CORS_ORIGIN` comes in step 4.
3. In **MongoDB Atlas > Network Access**, allow Render to connect (`0.0.0.0/0`, or Render's
   outbound addresses from the service's page).
4. Check `https://<service>.onrender.com/ping` answers `{"status":"ok"}`, then `/health`.

## 3. Web app on Vercel

1. **Add New > Project**, pick the web repo. `vercel.json` sets the build and routing.
2. Add the environment variable `VITE_API_URL=https://<service>.onrender.com` (no slash at
   the end), then deploy. Changing it later needs a redeploy.

## 4. Connect them

On Render set `CORS_ORIGIN=https://<your-app>.vercel.app` (add your own domain after a comma if
you have one). Render redeploys by itself.

## 5. Keep it awake

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake.
Open [script.google.com](https://script.google.com), create a project, paste
[deploy/keep-awake.gs](deploy/keep-awake.gs), put your address in `URL`, and run `setup` once.

`/ping` needs no key and touches no scraper or database. The free plan's monthly hours cover
one service running all the time, not two.

## What to watch on the free plan

- **Memory (512 MB).** Six processes fit, but a large download can run out of memory and restart
  the service. A paid instance fixes that.
- **Blocked platforms.** YouTube and Instagram often challenge data-center addresses. If they
  do, set `YOUTUBE_PROXY` / `INSTAGRAM_PROXY`.
- **Sign-in emails fail on Render but work at home.** Check Brevo > Security > Authorized IPs.
- **Restarts and deploys** clear the cache and background jobs (there is no Redis here). To keep
  jobs, add a Redis (Render Key Value) and set `REDIS_URL`.
