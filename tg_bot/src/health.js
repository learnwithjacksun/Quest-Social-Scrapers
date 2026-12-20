import { createServer } from "node:http";

/**
 * Hosts that run every app as a web service (they give it a PORT and check it answers) would
 * mark the bot as failed, because long polling needs no port. When PORT is set, this answers
 * every request with 200 and the bot's state. Without PORT, nothing is opened.
 */
export function startHealthServer(state) {
  const port = Number(process.env.PORT);
  if (!port) return null;
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, bot: state.bot, uptime_s: Math.round(process.uptime()) }));
  });
  server.listen(port, "0.0.0.0", () => console.log(`Health check answering on port ${port}`));
  return server;
}
