import type { FastifyRequest } from "fastify";
import type { Config } from "../config.js";

/**
 * Plans, keyed by the name stored on each account. Everything is free for now;
 * a paid plan is a new entry here plus `plan` on the account document.
 * null = the server-wide default from the config.
 */
export const PLANS = {
  free: {
    label: "Free",
    rateLimitMax: null as number | null,
    maxActiveJobs: null as number | null,
    /** null = counted, not capped. A number (bytes) turns on a daily download cap. */
    downloadBytesPerDay: null as number | null,
  },
} as const;

export type PlanId = keyof typeof PLANS;

export interface Limits {
  rateLimitMax: number;
  maxActiveJobs: number;
}

export function limitsFor(plan: string | undefined, config: Config): Limits {
  const p = PLANS[(plan ?? "free") as PlanId] ?? PLANS.free;
  return {
    rateLimitMax: p.rateLimitMax ?? config.rateLimit.max,
    maxActiveJobs: p.maxActiveJobs ?? config.jobs.maxActivePerKey,
  };
}

/** Limits for the request's caller (static keys and anonymous calls get the defaults). */
export const requestLimits = (req: FastifyRequest, config: Config) => limitsFor(req.account?.plan, config);

/** Route-level rate-limit setting shared by every /v1 route: the max follows the caller's plan. */
export interface RouteRateLimit {
  max: number | ((req: FastifyRequest, key: string) => number);
  timeWindow: string;
}
