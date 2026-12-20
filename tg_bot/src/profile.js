import { existsSync } from "node:fs";
import { InputFile } from "grammy";
import { BOT_DESCRIPTION, BOT_NAME, BOT_SHORT_DESCRIPTION, commands } from "./persona.js";

export const PHOTO_PATH = new URL("../assets/profile.jpg", import.meta.url);

/**
 * The bot's profile: display name, command menu, the text in an empty chat and the profile blurb.
 * Only what changed is sent: Telegram limits how often a name can be changed.
 * With photo: true, also uploads assets/profile.jpg as the profile photo.
 * Returns the list of things it changed.
 */
export async function syncProfile(api, { ai, photo = false }) {
  const [name, description, short] = await Promise.all([api.getMyName(), api.getMyDescription(), api.getMyShortDescription()]);
  const changed = ["commands"];
  const jobs = [api.setMyCommands(commands({ ai }))];
  if (name.name !== BOT_NAME) {
    jobs.push(api.setMyName(BOT_NAME));
    changed.push("name");
  }
  if (description.description !== BOT_DESCRIPTION) {
    jobs.push(api.setMyDescription(BOT_DESCRIPTION));
    changed.push("description");
  }
  if (short.short_description !== BOT_SHORT_DESCRIPTION) {
    jobs.push(api.setMyShortDescription(BOT_SHORT_DESCRIPTION));
    changed.push("short description");
  }
  if (photo) {
    if (!existsSync(PHOTO_PATH)) throw new Error("assets/profile.jpg is missing");
    jobs.push(api.setMyProfilePhoto({ type: "static", photo: new InputFile(PHOTO_PATH) }));
    changed.push("photo");
  }
  await Promise.all(jobs);
  return changed;
}
