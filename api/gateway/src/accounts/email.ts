import type { FastifyBaseLogger } from "fastify";
import type { AccountsConfig } from "../config.js";
import { ApiError } from "../errors.js";

export interface Mailer {
  readonly kind: "brevo" | "log" | "off";
  sendCode(to: string, code: string, ttlMin: number): Promise<void>;
}

const subject = (code: string) => `${code} is your sign-in code`;

const text = (code: string, ttlMin: number) =>
  [
    `Your code: ${code}`,
    "",
    `Enter it on the sign-in page. It works for ${ttlMin} minutes.`,
    "",
    "If you didn't ask for it, ignore this email: nothing happens without the code.",
  ].join("\n");

const html = (code: string, ttlMin: number) => `<!doctype html>
<html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#18181b;padding:24px">
  <p style="margin:0 0 16px">Your sign-in code:</p>
  <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:0 0 16px">${code}</p>
  <p style="margin:0 0 8px">Enter it on the sign-in page. It works for ${ttlMin} minutes.</p>
  <p style="margin:0;color:#71717a;font-size:13px">If you didn't ask for it, ignore this email: nothing happens without the code.</p>
</body></html>`;

const NOT_CONNECTED = new Set(["UND_ERR_CONNECT_TIMEOUT", "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "ETIMEDOUT"]);

/** Brevo transactional email: POST /v3/smtp/email. */
export class BrevoMailer implements Mailer {
  readonly kind = "brevo" as const;
  constructor(
    private readonly cfg: AccountsConfig["brevo"],
    private readonly log?: FastifyBaseLogger,
  ) {}

  async sendCode(to: string, code: string, ttlMin: number) {
    if (!this.cfg.senderEmail) {
      throw new ApiError("service_unavailable", "Email sending isn't set up (BREVO_SENDER_EMAIL is missing)");
    }
    const send = () =>
      fetch(`${this.cfg.apiUrl.replace(/\/$/, "")}/v3/smtp/email`, {
        method: "POST",
        headers: { "api-key": this.cfg.apiKey!, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          sender: { email: this.cfg.senderEmail, name: this.cfg.senderName },
          to: [{ email: to }],
          subject: subject(code),
          textContent: text(code, ttlMin),
          htmlContent: html(code, ttlMin),
        }),
        signal: AbortSignal.timeout(15_000),
      });

    let res: Response | undefined;
    for (let attempt = 1; !res; attempt++) {
      try {
        res = await send();
      } catch (err) {
        // the network reason (ENOTFOUND, a timeout, ...) is for the operator, not the visitor
        const cause = (err as { cause?: { code?: string } }).cause?.code ?? (err as Error).name;
        // only retry when no connection was made, so a code is never sent twice
        if (attempt < 3 && NOT_CONNECTED.has(cause)) {
          await new Promise((r) => setTimeout(r, attempt * 1000));
          continue;
        }
        this.log?.error({ cause, attempt }, `Couldn't reach ${this.cfg.apiUrl}: check this server's DNS and network`);
        throw new ApiError("service_unavailable", "Couldn't reach the email service. Try again in a minute.");
      }
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new ApiError("service_unavailable", `The email service refused the message (HTTP ${res.status}). Try again later.`, undefined, {
        brevo: body.slice(0, 300),
      });
    }
  }
}

/** Local development without Brevo: the code goes to the server log. */
export class LogMailer implements Mailer {
  readonly kind = "log" as const;
  constructor(private readonly log: FastifyBaseLogger) {}
  async sendCode(to: string, code: string) {
    this.log.warn({ to, code }, `EMAIL CODE for ${to}: ${code}   (no BREVO_API_KEY: logged instead of emailed)`);
  }
}

export class NoMailer implements Mailer {
  readonly kind = "off" as const;
  async sendCode(): Promise<void> {
    throw new ApiError("service_unavailable", "Email sending isn't set up on this server (BREVO_API_KEY is missing)");
  }
}

export function makeMailer(cfg: AccountsConfig, log: FastifyBaseLogger): Mailer {
  if (cfg.brevo.apiKey) return new BrevoMailer(cfg.brevo, log);
  return cfg.logCodes ? new LogMailer(log) : new NoMailer();
}
