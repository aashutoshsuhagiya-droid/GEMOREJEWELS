const SIMPLE_MARKUP = new Map([
  ["<strong>", "<strong>"], ["</strong>", "</strong>"],
  ["<em>", "<em>"], ["</em>", "</em>"],
  ["<h3>", "<h3>"], ["</h3>", "</h3>"],
  ["</a>", "</a>"]
]);

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function sanitizeLimitedRichText(value: string) {
  return value.split(/(<[^>]+>)/g).map((token) => {
    const simple = SIMPLE_MARKUP.get(token.trim().toLowerCase());
    if (simple) return simple;

    const anchor = token.match(/^<a\s+href\s*=\s*(["'])([\s\S]*?)\1\s*>$/i);
    if (anchor) {
      const href = anchor[2].trim().replace(/[\u0000-\u001f\u007f]/g, "");
      const safe = /^(?:https?:\/\/|mailto:|#)/i.test(href) || /^\/(?!\/)/.test(href);
      return `<a href="${escapeHtml(safe ? href : "#")}" rel="noreferrer">`;
    }

    return escapeHtml(token);
  }).join("")
    // A heading is a block of its own, so the line breaks typed around it would only add empty lines.
    // No lookbehind: this runs in the browser too, and Safari before 16.4 cannot parse one.
    .replace(/\s+(?=<h3>)/g, "")
    .replace(/(<\/h3>)\s+/g, "$1")
    .replace(/\r?\n/g, "<br />");
}

// Bold, italic and link tags sit inside a sentence, so they leave no space behind. Any other tag ends a block.
export function richTextToPlainText(value: string) {
  return value.replace(/<\/?(?:strong|em|a)(?:\s[^>]*)?>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
