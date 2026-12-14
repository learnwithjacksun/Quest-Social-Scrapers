import { ApiError } from "./errors.js";

/** Calls one scraper and turns its answer into either a JSON string or an ApiError. */
export class Upstream {
  constructor(
    readonly platform: string,
    readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  async get(path: string, query: URLSearchParams): Promise<string> {
    const qs = query.toString();
    const url = `${this.baseUrl.replace(/\/$/, "")}${path}${qs ? `?${qs}` : ""}`;

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw this.transportError(err);
    }

    const body = await res.text();
    if (res.ok) return body;
    throw this.statusError(res.status, body);
  }

  async health(): Promise<{ ok: boolean; ms: number; error?: string }> {
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/health`, {
        signal: AbortSignal.timeout(5000),
      });
      return { ok: res.ok, ms: Date.now() - started, ...(res.ok ? {} : { error: `HTTP ${res.status}` }) };
    } catch (err) {
      return { ok: false, ms: Date.now() - started, error: this.transportError(err).message };
    }
  }

  private transportError(err: unknown): ApiError {
    const e = err as { name?: string; cause?: { code?: string } };
    if (e?.name === "TimeoutError" || e?.name === "AbortError") {
      return new ApiError(
        "upstream_timeout",
        `The ${this.platform} scraper did not answer within ${Math.round(this.timeoutMs / 1000)}s`,
        this.platform,
      );
    }
    return new ApiError(
      "scraper_unavailable",
      `The ${this.platform} scraper is not reachable${e?.cause?.code ? ` (${e.cause.code})` : ""}`,
      this.platform,
    );
  }

  /** The scrapers answer 400 / 404 / 502 / 500 with {"error": "...", "errors"?: {...}}. */
  private statusError(status: number, body: string): ApiError {
    let message = "";
    let details: unknown;
    try {
      const parsed = JSON.parse(body) as { error?: unknown; errors?: unknown };
      if (typeof parsed.error === "string") message = parsed.error;
      if (parsed.errors !== undefined) details = parsed.errors;
    } catch {
      message = body.slice(0, 300);
    }
    message ||= `HTTP ${status} from the ${this.platform} scraper`;

    if (status === 400) return new ApiError("bad_request", message, this.platform, details);
    if (status === 404) return new ApiError("not_found", message, this.platform);
    if (status === 429 || /blocked|rate.?limit|login wall/i.test(message)) {
      return new ApiError("platform_blocked", message, this.platform);
    }
    return new ApiError("upstream_error", message, this.platform);
  }
}
