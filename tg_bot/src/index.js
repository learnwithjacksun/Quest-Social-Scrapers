import { aiState, verifyAi } from "./ai.js";
import { createBot } from "./bot.js";
import { NAME } from "./persona.js";
import { startHealthServer } from "./health.js";
import { syncProfile } from "./profile.js";

// first, so a host's health check gets an answer while the rest starts up
const state = { bot: "starting" };
const health = startHealthServer(state);

await verifyAi();
console.log(aiState.enabled ? `AI on (Gemini, ${aiState.model})` : "AI off (no GEMINI_API_KEY, AI_DAILY_LIMIT=0, or the key/model didn't check out)");

const bot = createBot();
await syncProfile(bot.api, { ai: aiState.enabled }).catch((err) => console.warn("Could not update the bot profile:", err.message));

const stop = () => {
  health?.close();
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
