import type { PlatformId } from "../unified/types.js";

/**
 * Paged jobs walk one listing page after page up to `limit`:
 *   comments, user_posts, search
 * Bulk jobs look up many things one by one:
 *   profiles (usernames or profile links), posts (ids or post links)
 */
export type JobType = "comments" | "user_posts" | "search" | "profiles" | "posts";
export const PAGED_TYPES = ["comments", "user_posts", "search"] as const;
export const BULK_TYPES = ["profiles", "posts"] as const;
export const JOB_TYPES: JobType[] = [...PAGED_TYPES, ...BULK_TYPES];

export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";
export const ACTIVE: JobStatus[] = ["queued", "running"];

export interface WebhookState {
  url: string;
  status: "pending" | "delivered" | "failed";
  attempts: number;
  last_error: string | null;
}

export interface Job {
  id: string;
  /** Name of the API key that created it; only that key can see it. */
  owner: string;
  type: JobType;
  status: JobStatus;

  /** Paged jobs: one platform + one target (user, post id/link, or query). */
  platform: PlatformId | null;
  target: string | null;
  /** Bulk jobs: what to look up. Each is a username/id (with platform) or a link. */
  inputs: string[] | null;
  limit: number;

  progress: {
    /** Results stored so far. */
    items: number;
    pages: number;
    /** Bulk jobs: inputs processed, and how many of them failed. */
    inputs_done: number;
    inputs_failed: number;
    /** Total the platform reports (e.g. all comments on a post), when it does. */
    platform_total: number | null;
  };
  /** Paged jobs: where to continue (survives restarts). */
  cursor: string | null;
  stop_reason: null | "limit_reached" | "no_more_pages" | "no_new_items" | "all_inputs_done";
  error: { code: string; message: string } | null;
  webhook: WebhookState | null;

  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  /** Last sign of life from the worker running it (used to recover crashed jobs). */
  heartbeat_at: string | null;
  expires_at: string;
}

/** One line of a bulk job's results. */
export interface BulkResult {
  input: string;
  platform: PlatformId | null;
  ok: boolean;
  data?: unknown;
  error?: { code: string; message: string };
}
