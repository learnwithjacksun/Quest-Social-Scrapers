import manifest from "./manifest.json" with { type: "json" };

export interface ParamSpec {
  name: string;
  required: boolean;
  type: "string" | "integer" | "number" | "boolean";
  description?: string;
  enum?: string[];
  items_enum?: string[];
  default?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  format?: string;
}

export interface EndpointSpec {
  path: string;
  title: string;
  description: string;
  params: ParamSpec[];
}

export interface Platform {
  id: string;
  label: string;
  /** Extra URL prefixes served by the same scraper, e.g. /v1/x for twitter. */
  aliases: string[];
  repo: string;
  endpoints: EndpointSpec[];
}

const META: Record<string, Omit<Platform, "id" | "endpoints">> = {
  tiktok: { label: "TikTok", aliases: [], repo: "https://github.com/omkarcloud/tiktok-scraper" },
  youtube: { label: "YouTube", aliases: [], repo: "https://github.com/omkarcloud/youtube-scraper" },
  twitter: { label: "X (Twitter)", aliases: ["x"], repo: "https://github.com/omkarcloud/twitter-scraper" },
  instagram: { label: "Instagram", aliases: [], repo: "https://github.com/omkarcloud/instagram-scraper" },
  threads: { label: "Threads", aliases: [], repo: "https://github.com/omkarcloud/threads-scraper" },
  yandex: { label: "Yandex", aliases: [], repo: "https://github.com/omkarcloud/yandex-scraper" },
  duckduckgo: { label: "DuckDuckGo", aliases: ["ddg"], repo: "https://github.com/omkarcloud/duckduckgo-scraper" },
};

const data = manifest as unknown as Record<string, EndpointSpec[]>;

export const PLATFORMS: Platform[] = Object.entries(META).map(([id, meta]) => ({
  id,
  ...meta,
  endpoints: data[id] ?? [],
}));

/**
 * How long a successful answer stays cached, in seconds. Fast-moving data
 * (feeds, trends, live, comments) gets short TTLs; identity lookups long ones.
 */
export function cacheTtlFor(path: string): number {
  if (/resolve|\/countries|\/filters|\/categories|trends\/locations/.test(path)) return 24 * 3600;
  if (/live|trend|feed|explore|charts|hashflags|news/.test(path)) return 120;
  if (/comment|repl|search|thread|tweets|chat/.test(path)) return 300;
  return 600;
}
