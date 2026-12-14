// npm run keygen -- alice      ->  alice:sk_live_...   (a static key for API_KEYS)
// npm run keygen -- --secret   ->  a KEY_ENCRYPTION_SECRET for self-serve keys
import { randomBytes } from "node:crypto";

const arg = process.argv[2];
if (arg === "--secret") {
  console.log(randomBytes(48).toString("base64url"));
  console.error("\nPut it in KEY_ENCRYPTION_SECRET and keep it: stored keys can't be shown again without it.");
} else {
  const key = `sk_live_${randomBytes(24).toString("base64url")}`;
  console.log(arg ? `${arg}:${key}` : key);
  console.error("\nAdd it to API_KEYS in gateway/.env (comma-separated, optional name: prefix).");
}
