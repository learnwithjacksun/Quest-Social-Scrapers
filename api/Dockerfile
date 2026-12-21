# The whole backend in one image (gateway + seven scrapers), for Render and similar hosts.
# docker-compose.yml is the other way: one container each.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY gateway/package.json gateway/package-lock.json ./
# mongodb-memory-server is only for tests: don't download a database while building
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN npm ci --no-fund --no-audit
COPY gateway/tsconfig.json gateway/tsconfig.build.json ./
COPY gateway/src ./src
RUN npm run build && npm prune --omit=dev

FROM python:3.12-slim-bookworm
ENV NODE_ENV=production PYTHONUNBUFFERED=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libstdc++6 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
# yt-dlp needs updating every so often (platforms change): bump the version and redeploy.
COPY requirements-dev.txt .
RUN grep -v '^pytest' requirements-dev.txt > requirements.txt \
 && pip install --no-cache-dir -r requirements.txt
COPY scrapers ./scrapers
COPY deploy ./deploy
COPY --from=build /app/node_modules ./gateway/node_modules
COPY --from=build /app/dist ./gateway/dist
COPY gateway/package.json ./gateway/
RUN useradd --system app && chown -R app /app
USER app
EXPOSE 3000
CMD ["node", "deploy/start.mjs"]
