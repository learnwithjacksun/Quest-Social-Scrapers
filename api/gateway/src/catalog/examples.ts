/**
 * Example values for action params, used to prefill forms and docs.
 * Keyed by platform, then by param name. Values are public accounts and posts;
 * ids were taken from live scraper answers. Required params with a fixed list
 * of values default to the first one (see catalog.ts).
 */
export const EXAMPLES: Record<string, Record<string, string>> = {
  tiktok: {
    user: "tiktok",
    video: "7692114317151423775",
    query: "nasa",
    music: "7692114426937346847",
    playlist: "7681171537575824159",
    hashtag: "fyp",
    country: "US",
  },
  youtube: {
    video: "kJQP7kiw5Fk",
    channel: "@NASA",
    query: "lofi",
    link: "https://www.youtube.com/@NASA",
    videos: "kJQP7kiw5Fk,9bZkp7q19f0",
    playlist: "PLF98rxtslw6s",
    post: "Ugkxc4uDyKye0LTsnAaI4TGbF_mihQvXxZ7v",
    hashtag: "space",
    country: "US",
  },
  twitter: {
    user: "nasa",
    users: "nasa,esa",
    tweet: "1585841080431321088",
    tweets: "1585841080431321088",
    source: "nasa",
    target: "esa",
    location: "US",
    query: "london",
  },
  instagram: {
    user: "nasa",
    post: "DgqSvVqn29N",
    query: "space",
    tag: "travel",
    highlight: "18418674406093901",
    audio: "41322537234011358",
  },
  threads: {
    user: "zuck",
    post: "Dgps-VkkfXs",
    query: "ai",
    tag: "photography",
  },
  yandex: {
    query: "nasa",
    image: "https://upload.wikimedia.org/wikipedia/commons/a/a3/Eq_it-na_pizza-margherita_sep2005_sml.jpg",
  },
  duckduckgo: {
    query: "nasa",
  },
};

/** Per-action overrides, where an action needs a special kind of item. */
export const ACTION_EXAMPLES: Record<string, Record<string, Record<string, string>>> = {
  youtube: {
    // needs a live stream (or a replay with chat): a 24/7 stream
    "videos.live-chat": { video: "4xDzrJKXOOY" },
  },
};
