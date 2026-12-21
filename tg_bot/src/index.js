import { aiState, verifyAi } from "./ai.js";
import { createBot } from "./bot.js";
import { ensureFfmpeg } from "./ffmpeg.js";
import { startHealthServer } from "./health.js";
import { NAME } from "./persona.js";
import { syncProfile } from "./profile.js";
import { startScheduler } from "./scheduler.js";
import { flush } from "./store.js";

// first, so a host's health check gets an answer while the rest starts up
const state = { bot: "starting" };
const health = startHealthServer(state);

// finds (or downloads) ffmpeg in the background; the YouTube backup and transcripts wait for it
ensureFfmpeg();

await verifyAi();
console.log(
  aiState.enabled
    ? `AI on: ${aiState.chain.join(" → ")}${aiState.whisper ? ` · voice: ${aiState.whisper}` : ""}`
    : "AI off (no GROQ_API_KEY or GEMINI_API_KEY that checks out, or AI_DAILY_LIMIT=0). Downloads and search still work.",
);

const bot = createBot();
await syncProfile(bot.api, { ai: aiState.enabled }).catch((err) => console.warn("Could not update the bot profile:", err.message));
const stopScheduler = startScheduler(bot.api);

const stop = async () => {
  stopScheduler();
  health?.close();
  await flush();
  return bot.stop();
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

await bot.start({
  onStart: (me) => {
    state.bot = "running";
    console.log(`${NAME} (@${me.username}) is running`);
  },
  drop_pending_updates: false,
});
