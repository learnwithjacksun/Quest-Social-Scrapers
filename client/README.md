# Social Scraper API: web app

Sign in with an email code, manage API keys, try every action in the playground, download
media from a post link, and read short integration guides. React, Vite, Tailwind, Figtree,
light and dark themes, works on phones.

## Run it

Start the API ([../api](../api/README.md)) with this app allowed
(`CORS_ORIGIN=http://localhost:5173` in `api/gateway/.env`), then:

```bash
bun install
cp .env.example .env.local   # VITE_API_URL=http://localhost:3000
bun run dev                  # http://localhost:5173
```

| | |
|---|---|
| `bun run build` | type check and production build into `dist/` |
| `bun run lint` | oxlint |
| `bun run preview` | serve the build |

## Deploy

`dist/` is static: host it anywhere (Vercel, Netlify, Cloudflare Pages), with a fallback to
`index.html` for every path, and build with `VITE_API_URL=https://api.your-domain.com`.
Or use the Dockerfile: `docker build --build-arg VITE_API_URL=https://api.your-domain.com .`

The sign-in token is kept in `localStorage` and sent as a header, so the app and the API can
be on different domains. Because scripts can read it, don't add third-party scripts to the
app.

## Layout

```
src/
├── components/        header, theme toggle, shared UI (button, dialog, states)
├── lib/               API client, hooks, sign-in token, theme, code snippets
└── pages/             landing, signin, dashboard, developers, playground, download, docs
```
