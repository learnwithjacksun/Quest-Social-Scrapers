import { type EndpointSpec, type ParamSpec, PLATFORMS, type Platform } from "../platforms.js";
import { CALLS, type Operation } from "../unified/operations.js";
import { ACTION_EXAMPLES, EXAMPLES } from "./examples.js";

/**
 * The catalog: every platform's actions, grouped by category, each with its
 * params and an example. Built once from the scraper manifest, so it always
 * matches what the gateway can actually run.
 */

export interface ActionParam extends ParamSpec {
  example?: string;
}

export interface Action {
  /** "videos.details": the scraper path in dot form. */
  id: string;
  platform: string;
  category: string;
  title: string;
  description: string;
  /** Same data, called directly: GET {endpoint}?{params}. */
  endpoint: string;
  /** Scraper path, e.g. /videos/details. */
  path: string;
  params: ActionParam[];
  /** Takes cursor= for the next page. */
  paginated: boolean;
  /**
   * The unified route serving the same data in the shared shape, when there is one:
   * GET {route}?platform={platform}&{param}={value of this action's `from` param}
   */
  unified: { route: string; param: string; from: string } | null;
}

export interface Category {
  id: string;
  label: string;
  actions: Action[];
}

export interface PlatformCatalog {
  id: string;
  label: string;
  aliases: string[];
  source: string;
  action_count: number;
  categories: Category[];
}

/** First path segment -> category. */
const CATEGORY: Record<string, [id: string, label: string]> = {
  search: ["search", "Search"],
  users: ["profiles", "Profiles & channels"],
  channels: ["profiles", "Profiles & channels"],
  videos: ["content", "Videos & posts"],
  posts: ["content", "Videos & posts"],
  tweets: ["content", "Videos & posts"],
  shorts: ["content", "Videos & posts"],
  comments: ["content", "Videos & posts"],
  highlights: ["content", "Videos & posts"],
  hashtags: ["topics", "Hashtags, sounds & places"],
  music: ["topics", "Hashtags, sounds & places"],
  audio: ["topics", "Hashtags, sounds & places"],
  places: ["topics", "Hashtags, sounds & places"],
  locations: ["topics", "Hashtags, sounds & places"],
  effects: ["topics", "Hashtags, sounds & places"],
  playlists: ["collections", "Playlists, lists & communities"],
  collections: ["collections", "Playlists, lists & communities"],
  lists: ["collections", "Playlists, lists & communities"],
  communities: ["collections", "Playlists, lists & communities"],
  feed: ["discovery", "Discovery & trends"],
  explore: ["discovery", "Discovery & trends"],
  trends: ["discovery", "Discovery & trends"],
  charts: ["discovery", "Discovery & trends"],
  hashflags: ["discovery", "Discovery & trends"],
  live: ["live", "Live"],
  ads: ["ads", "Ads"],
  resolve: ["utilities", "Utilities"],
  // search engines (yandex, duckduckgo)
  images: ["images", "Images"],
  news: ["news", "News"],
};

/** Display order of categories. */
const ORDER = ["search", "images", "profiles", "content", "news", "topics", "collections", "discovery", "live", "ads", "utilities"];

const UNIFIED_ROUTES: Record<Operation, { route: string; param: string }> = {
  profile: { route: "/v1/profiles", param: "user" },
  post: { route: "/v1/posts", param: "id" },
  userPosts: { route: "/v1/users/posts", param: "user" },
  comments: { route: "/v1/posts/comments", param: "id" },
  search: { route: "/v1/search", param: "q" },
};

export const actionId = (path: string) => path.replace(/^\//, "").replace(/\//g, ".");

function categoryOf(path: string): [string, string] {
  const first = path.split("/").filter(Boolean)[0] ?? "other";
  return CATEGORY[first] ?? [first, first.charAt(0).toUpperCase() + first.slice(1)];
}

function unifiedFor(platform: string, path: string) {
  for (const [op, byPlatform] of Object.entries(CALLS) as [Operation, (typeof CALLS)[Operation]][]) {
    const call = byPlatform[platform as keyof typeof byPlatform];
    if (call?.path === path) return { ...UNIFIED_ROUTES[op], from: call.param };
  }
  return null;
}

function buildAction(platform: Platform, e: EndpointSpec): Action {
  const [category] = categoryOf(e.path);
  const examples = { ...EXAMPLES[platform.id], ...ACTION_EXAMPLES[platform.id]?.[actionId(e.path)] };
  return {
    id: actionId(e.path),
    platform: platform.id,
    category,
    title: e.title,
    description: e.description,
    endpoint: `/v1/${platform.id}${e.path}`,
    path: e.path,
    params: e.params.map((p) => {
      const example = examples[p.name] ?? p.enum?.[0];
      // Only required params get one: an example in an optional param would change the answer.
      return p.required && example !== undefined ? { ...p, example } : { ...p };
    }),
    paginated: e.params.some((p) => p.name === "cursor"),
    unified: unifiedFor(platform.id, e.path),
  };
}

function buildPlatform(platform: Platform): PlatformCatalog {
  const groups = new Map<string, Category>();
  for (const e of platform.endpoints) {
    const action = buildAction(platform, e);
    const [id, label] = categoryOf(e.path);
    if (!groups.has(id)) groups.set(id, { id, label, actions: [] });
    groups.get(id)!.actions.push(action);
  }
  const rank = (id: string) => (ORDER.indexOf(id) === -1 ? ORDER.length : ORDER.indexOf(id));
  const categories = [...groups.values()].sort((a, b) => rank(a.id) - rank(b.id));
  return {
    id: platform.id,
    label: platform.label,
    aliases: platform.aliases,
    source: platform.repo,
    action_count: platform.endpoints.length,
    categories,
  };
}

export class Catalog {
  readonly platforms: PlatformCatalog[];
  private readonly byName = new Map<string, PlatformCatalog>();
  private readonly actions = new Map<string, Map<string, Action>>();

  constructor(platforms: Platform[] = PLATFORMS) {
    this.platforms = platforms.map(buildPlatform);
    for (const p of this.platforms) {
      this.byName.set(p.id, p);
      for (const alias of p.aliases) this.byName.set(alias, p);
      const index = new Map<string, Action>();
      for (const c of p.categories) for (const a of c.actions) index.set(a.id, a);
      this.actions.set(p.id, index);
    }
  }

  platform(name: string): PlatformCatalog | undefined {
    return this.byName.get(name.trim().toLowerCase());
  }

  /** Accepts "videos.details", "videos/details" or "/videos/details". */
  action(platform: string, action: string): Action | undefined {
    const p = this.platform(platform);
    if (!p) return undefined;
    const id = action.trim().replace(/^\//, "").replace(/\//g, ".");
    return this.actions.get(p.id)?.get(id);
  }

  /** Summary for GET /v1/catalog. */
  summary() {
    return this.platforms.map((p) => ({
      id: p.id,
      label: p.label,
      aliases: p.aliases,
      source: p.source,
      action_count: p.action_count,
      categories: p.categories.map((c) => ({ id: c.id, label: c.label, action_count: c.actions.length })),
      unified: (Object.keys(CALLS) as Operation[]).filter((op) => CALLS[op][p.id as keyof (typeof CALLS)[Operation]]),
      links: { actions: `/v1/catalog/${p.id}` },
    }));
  }
}
