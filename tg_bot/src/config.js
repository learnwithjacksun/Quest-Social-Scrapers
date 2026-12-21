import { existsSync } from "node:fs";
import ffmpegStatic from "ffmpeg-static";

/** ffmpeg from the ffmpeg-static package (installed with the other packages), else the system one. */
function bundledFfmpeg() {
  return ffmpegStatic && existsSync(ffmpegStatic) ? ffmpegStatic : "ffmpeg";
}

/** Reads the environment once and stops with a clear message when something is missing. */

function required(name, problems) {
  const value = process.env[name]?.trim();
  if (!value) problems.push(name);
  return value ?? "";
}

function loadConfig() {
  const problems = [];
  const token = required("TELEGRAM_BOT_TOKEN", problems);
  const apiUrl = required("SCRAPER_API_URL", problems)
    .replace(/\/+$/, "")
    .replace(/\/v1$/, "");
  const apiKey = required("SCRAPER_API_KEY", problems);

  if (problems.length) {
    console.error(`Missing ${problems.join(", ")} in .env. See .env.example for what each one is.`);
    process.exit(1);
  }
  if (!/^https?:\/\//i.test(apiUrl)) {
    console.error("SCRAPER_API_URL must start with http:// or https://");
    process.exit(1);
  }

  const mb = Number(process.env.MAX_UPLOAD_MB?.trim() || 50);
  if (!Number.isFinite(mb) || mb <= 0) {
    console.error("MAX_UPLOAD_MB must be a positive number");
    process.exit(1);
  }

  const ids = (name) =>
    (process.env[name] ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number)
      .filter(Number.isInteger);
  const allowed = ids("ALLOWED_USER_IDS");

  const aiDailyLimit = Number(process.env.AI_DAILY_LIMIT?.trim() || 500);
  if (!Number.isInteger(aiDailyLimit) || aiDailyLimit < 0) {
    console.error("AI_DAILY_LIMIT must be a whole number (0 turns AI off)");
    process.exit(1);
  }

  // AI is optional: Groq first (fast), Gemini as a last resort. Without either key the bot
  // still downloads and searches; only chat and the caption tools need AI.
  const groqKey = process.env.GROQ_API_KEY?.trim() || "";
  const groqModel = process.env.GROQ_MODEL?.trim() || "";
  const groqBaseUrl = (process.env.GROQ_BASE_URL?.trim() || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const geminiModel = process.env.GEMINI_MODEL?.trim() || "gemini-flash-latest";
  const geminiBaseUrl = (process.env.GEMINI_BASE_URL?.trim() || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");

  return {
    token,
    groqKey,
    groqModel,
    groqBaseUrl,
    geminiKey,
    geminiModel,
    geminiBaseUrl,
    aiDailyLimit,
    // YouTube backup (RapidAPI "YouTube Media Downloader"), optional
    rapidApiKey: process.env.RAPIDAPI_KEY?.trim() || "",
    rapidApiHost: process.env.RAPIDAPI_YOUTUBE_HOST?.trim() || "youtube-media-downloader.p.rapidapi.com",
    /** ffmpeg joins YouTube video and audio for the backup. */
    ffmpegPath: process.env.FFMPEG_PATH?.trim() || bundledFfmpeg(),
    /** Only for tests or a proxy; normally https://<host>. */
    rapidApiBaseUrl: process.env.RAPIDAPI_YOUTUBE_BASE_URL?.trim().replace(/\/+$/, "") || "",
    adminUserIds: new Set(ids("ADMIN_USER_IDS")),
    apiUrl,
    apiKey,
    maxUploadBytes: Math.floor(mb * 1024 * 1024),
    allowedUserIds: new Set(allowed),
  };
}

export const config = loadConfig();
