/**
 * Every error the gateway returns has this one shape, whichever platform it
 * came from:
 *
 *   { "error": { "code": "not_found", "message": "...", "platform": "tiktok",
 *                "details": {...}, "request_id": "req-1" } }
 */
export type ErrorCode =
  | "bad_request"
  | "not_supported"
  | "unauthorized"
  | "not_found"
  | "route_not_found"
  | "too_large"
  | "rate_limited"
  | "platform_blocked"
  | "upstream_error"
  | "upstream_timeout"
  | "scraper_unavailable"
  | "service_unavailable"
  | "internal_error";

export const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  not_supported: 400,
  unauthorized: 401,
  not_found: 404,
  route_not_found: 404,
  too_large: 413,
  rate_limited: 429,
  platform_blocked: 502,
  upstream_error: 502,
  upstream_timeout: 504,
  scraper_unavailable: 503,
  service_unavailable: 503,
  internal_error: 500,
};

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly platform?: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  get status(): number {
    return STATUS[this.code];
  }

  toBody(requestId?: string) {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.platform ? { platform: this.platform } : {}),
        ...(this.details !== undefined ? { details: this.details } : {}),
        ...(requestId ? { request_id: requestId } : {}),
      },
    };
  }
}

/** OpenAPI schema for the error body, shared by every route's docs. */
export const errorSchema = {
  $id: "Error",
  type: "object",
  properties: {
    error: {
      type: "object",
      properties: {
        code: { type: "string", enum: Object.keys(STATUS) },
        message: { type: "string" },
        platform: { type: "string" },
        details: {},
        request_id: { type: "string" },
      },
      required: ["code", "message"],
    },
  },
  required: ["error"],
} as const;
