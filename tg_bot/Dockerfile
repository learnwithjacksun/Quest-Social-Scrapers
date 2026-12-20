# Jackson, the Telegram bot. Long polling: needs no port or public URL. Run exactly one copy.
FROM node:22-alpine

# ffmpeg joins YouTube video and audio for the RapidAPI backup
RUN apk add --no-cache ffmpeg

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts
COPY assets ./assets

ENV NODE_ENV=production
USER node
CMD ["node", "src/index.js"]
