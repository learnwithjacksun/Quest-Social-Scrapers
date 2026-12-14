import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type AccountsService, MAX_KEYS } from "../accounts/service.js";
import { sessionToken } from "../auth.js";
import { ApiError } from "../errors.js";

const off = () =>
  new ApiError("service_unavailable", "Sign-in is off on this server (MONGODB_URI is not set). Ask the operator for a key.");

/**
 * Public: signing in (and up) with an email code. No passwords, no cookies:
 * verify returns a session token the web app sends as `Authorization: Bearer`.
 *
 *   POST /v1/auth/request-code {email}   -> code emailed (Brevo)
 *   POST /v1/auth/verify {email, code}   -> session token; a new account also gets its first key
 *   GET  /v1/auth/session                -> who is signed in (user: null if nobody)
 *   POST /v1/auth/logout
 */
export async function authRoutes(app: FastifyInstance, opts: { accounts?: AccountsService }) {
  const { accounts } = opts;
  app.setValidatorCompiler(() => () => true); // checked in AccountsService with clearer messages
  const perIp = (max: number) => ({ rateLimit: { max, timeWindow: "1 hour" } });

  app.post(
    "/request-code",
    {
      config: perIp(10),
      schema: {
        tags: ["Account"],
        summary: "1. Email me a sign-in code",
        description: "Sends a 6-digit code to the email. It works for 10 minutes. One per minute, 5 per hour per email.",
        security: [],
        body: { type: "object", required: ["email"], properties: { email: { type: "string", format: "email" } } },
      },
    },
    async (req, reply) => {
      if (!accounts) throw off();
      const res = await accounts.requestCode((req.body as { email?: unknown } | undefined)?.email);
      return reply.status(202).send(res);
    },
  );

  app.post(
    "/verify",
    {
      config: perIp(30),
      schema: {
        tags: ["Account"],
        summary: "2. Enter the code to sign in",
        description: "Returns a session token (30 days). A new account also gets its first API key, shown only in this answer.",
        security: [],
        body: {
          type: "object",
          required: ["email", "code"],
          properties: { email: { type: "string" }, code: { type: "string", pattern: "^\\d{6}$" } },
        },
      },
    },
    async (req, reply) => {
      if (!accounts) throw off();
      const body = (req.body ?? {}) as { email?: unknown; code?: unknown };
      const { session, ...result } = await accounts.signIn(body.email, body.code);
      reply.header("cache-control", "no-store");
      return { ...result, token: session.token, expires_at: session.expires_at.toISOString() };
    },
  );

  app.get(
    "/session",
    { schema: { tags: ["Account"], summary: "Who is signed in", security: [] } },
    async (req) => {
      const token = sessionToken(req);
      const caller = token && accounts ? await accounts.session(token) : null;
      return { user: caller ? { email: caller.email, plan: caller.plan } : null, sign_in: !!accounts };
    },
  );

  app.post(
    "/logout",
    { schema: { tags: ["Account"], summary: "Sign out", security: [] } },
    async (req, reply) => {
      const token = sessionToken(req);
      if (token && accounts) await accounts.signOut(token);
      return reply.status(204).send();
    },
  );
}

/** Signed in or with a key: who am I, and (signed in only) managing API keys. */
export async function accountRoutes(app: FastifyInstance, opts: { accounts?: AccountsService; rateLimit: object }) {
  const { accounts } = opts;
  const config = { rateLimit: opts.rateLimit };
  app.setValidatorCompiler(() => () => true);

  app.get(
    "/me",
    {
      config,
      schema: {
        tags: ["Account"],
        summary: "Your account: email, plan, usage",
        description: "Usage covers the last 30 days, per day, platform and kind of request.",
      },
    },
    async (req) => {
      if (req.account && accounts) return accounts.me(req.account);
      // static API_KEYS key (or auth off): no account behind it
      return { email: null, key_name: req.apiKeyName ?? null, plan: "static", usage: null };
    },
  );

  // Keys are managed only by a signed-in person: a leaked key must not be able to mint more.
  const signedIn = (req: FastifyRequest) => {
    if (!accounts) throw off();
    if (req.account?.via !== "session") throw new ApiError("unauthorized", "Sign in to manage API keys (this can't be done with a key)");
    return req.account.email;
  };
  const doc = (summary: string) => ({ tags: ["Account"], summary, description: "Signed-in web app only (session token).", security: [] });
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const name = (req: FastifyRequest) => (req.body as { name?: unknown } | undefined)?.name;
  const noStore = (reply: FastifyReply) => reply.header("cache-control", "no-store");

  app.get("/account/keys", { config, schema: doc("List your API keys") }, async (req) => ({
    keys: await accounts!.listKeys(signedIn(req)),
    max: MAX_KEYS,
  }));

  app.post("/account/keys", { config, schema: doc("Create an API key") }, async (req, reply) => {
    const email = signedIn(req);
    return noStore(reply).status(201).send(await accounts!.createKey(email, name(req)));
  });

  app.post("/account/keys/:id/regenerate", { config, schema: doc("Replace a key's value") }, async (req, reply) => {
    const email = signedIn(req);
    return noStore(reply).send(await accounts!.regenerateKey(email, id(req)));
  });

  app.delete("/account/keys/:id", { config, schema: doc("Revoke a key") }, async (req, reply) => {
    await accounts!.revokeKey(signedIn(req), id(req));
    return reply.status(204).send();
  });
}
