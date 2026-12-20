/** The original caption, as plain text, in pieces Telegram accepts. */

export const TELEGRAM_TEXT_LIMIT = 4096;

const clean = (s) => (typeof s === "string" && s.trim() ? s.trim() : null);

/**
 * post: the unified Post from /v1/posts (may be null if that call failed).
 * media: the /v1/media answer, whose post.title is a fallback (TikTok and X put the caption there).
 */
export function buildCaption(post, media) {
  const title = clean(post?.title);
  const text = clean(post?.text);
  if (title && text && !text.startsWith(title)) return `${title}\n\n${text}`;
  return text ?? title ?? clean(media?.post?.title);
}

/** Splits at paragraph, line or word breaks where possible, never inside a surrogate pair. */
export function splitText(text, limit = TELEGRAM_TEXT_LIMIT) {
  const parts = [];
  let rest = text;
  while (rest.length > limit) {
    let cut = -1;
    for (const sep of ["\n\n", "\n", " "]) {
      const at = rest.lastIndexOf(sep, limit);
      if (at > limit / 2) {
        cut = at;
        break;
      }
    }
    if (cut === -1) {
      cut = limit;
      const code = rest.charCodeAt(cut - 1);
      if (code >= 0xd800 && code <= 0xdbff) cut -= 1; // keep emoji whole
    }
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}
