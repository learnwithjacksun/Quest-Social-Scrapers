// Applies Jackson's profile now, without starting the bot: name, commands, descriptions,
// and with --photo the profile photo from assets/profile.jpg.
//   npm run profile            texts and commands
//   npm run profile -- --photo also the photo
import { Api } from "grammy";
import { aiState, verifyAi } from "../src/ai.js";
import { config } from "../src/config.js";
import { syncProfile } from "../src/profile.js";

await verifyAi();
const api = new Api(config.token);
const changed = await syncProfile(api, { ai: aiState.enabled, photo: process.argv.includes("--photo") });
const me = await api.getMe();
console.log(`@${me.username} updated: ${changed.join(", ")}`);
