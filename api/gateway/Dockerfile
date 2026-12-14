FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# mongodb-memory-server is only for tests: don't download a database while building
ENV MONGOMS_DISABLE_POSTINSTALL=1
RUN npm ci --no-fund --no-audit
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
# Downloads: ffmpeg joins YouTube video + audio and makes mp3s; yt-dlp is the fallback for
# TikTok videos. yt-dlp needs updating often (platforms change): bump YTDLP_VERSION and rebuild.
ARG YTDLP_VERSION=2026.12.12
RUN apk add --no-cache ffmpeg python3 \
 && wget -qO /usr/local/bin/yt-dlp "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp" \
 && chmod a+rx /usr/local/bin/yt-dlp
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1
CMD ["node", "dist/index.js"]
