import { richTextBlocks } from "./safe-rich-text.ts";

// The body of a blog post (Admin → Blog posts, src/components/admin/blog/). It is stored as HTML in one small set of
// tags, the same set the post page draws (src/app/blog/[slug]/page.tsx):
//
//   blocks   <p> <h2> <h3> <h4> <blockquote>, each optionally style="text-align:center|right|justify"
//            <ul>/<ol> with <li>, <table><tbody><tr><td|th>
//            <div data-video="youtube:ID|vimeo:ID"></div>   a video, drawn as an embedded player
//   inline   <strong> <em> <u> <br> <a href="…"> <span style="color:#rrggbb"> (one of BLOG_COLORS) <img src alt>
//
// sanitizeBlogHtml turns any HTML (the editor's own, the code view's, something pasted) into that set: every other
// tag is dropped, script and style with their contents, and every attribute but those above. The server runs it on
// every save, and the post page runs it again before drawing. It reads the text as tokens, without a DOM, so the
// tests and the server can run it. No runtime imports apart from safe-rich-text, so tests/domain.test.mjs can load it.

export const BLOG_COLORS: ReadonlyArray<{ name: string; value: string }> = [
  { name: "Charcoal", value: "#1c1917" },
  { name: "Forest", value: "#1b382b" },
  { name: "Antique gold", value: "#8a6a3d" },
  { name: "Stone", value: "#5f5a55" },
  { name: "Garnet", value: "#a3262a" },
  { name: "Sapphire", value: "#1f4f99" },
];
export const BLOG_ALIGNMENTS = ["left", "center", "right", "justify"] as const;
export type BlogAlignment = typeof BLOG_ALIGNMENTS[number];
export const BLOG_BODY_LIMIT = 200_000;

const COLOR_VALUES = new Set(BLOG_COLORS.map(color => color.value));

// ── Links, pictures and videos ──

export function isSafeHref(href: string) {
  const value = href.trim();
  return /^(?:https?:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:\+?[0-9()\-. ]{3,}|#[^\s"'<>]*)$/i.test(value) || /^\/(?!\/)[^\s"'<>\\]*$/.test(value);
}
export function isSafeImageSrc(src: string) {
  const value = src.trim();
  return /^\/media\/[a-z0-9]+\.(?:webp|png|jpe?g)$/i.test(value) || /^https:\/\/[^\s"'<>]+$/i.test(value);
}

export type BlogVideo = { provider: "youtube" | "vimeo"; id: string };
const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID = /^\d{5,12}$/;
export function parseVideoUrl(input: string): BlogVideo | null {
  const text = input.trim();
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`); } catch { return null; }
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  const parts = url.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  if (host === "youtu.be") id = parts[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") id = url.searchParams.get("v") ?? (["embed", "shorts", "live", "v"].includes(parts[0]) ? parts[1] : undefined);
  if (id && YOUTUBE_ID.test(id)) return { provider: "youtube", id };
  if (host === "vimeo.com") id = parts.find(part => VIMEO_ID.test(part));
  else if (host === "player.vimeo.com" && parts[0] === "video") id = parts[1];
  return id && VIMEO_ID.test(id) ? { provider: "vimeo", id } : null;
}
export const readVideo = (value: string): BlogVideo | null => {
  const match = /^(youtube|vimeo):(.+)$/.exec(value.trim());
  if (!match) return null;
  const provider = match[1] as BlogVideo["provider"];
  return (provider === "youtube" ? YOUTUBE_ID : VIMEO_ID).test(match[2]) ? { provider, id: match[2] } : null;
};
export const videoEmbedUrl = (video: BlogVideo) => video.provider === "youtube" ? `https://www.youtube-nocookie.com/embed/${video.id}` : `https://player.vimeo.com/video/${video.id}`;
export const videoName = (video: BlogVideo) => video.provider === "youtube" ? "YouTube video" : "Vimeo video";

// ── Escaping ──

const ENTITY = /&(?:amp|lt|gt|quot|apos|nbsp|#39|#\d{1,7}|#x[0-9a-f]{1,6});/gi;
const escapeText = (text: string) => text.replace(/&(?!(?:amp|lt|gt|quot|apos|nbsp|#39|#\d{1,7}|#x[0-9a-f]{1,6});)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function decodeEntities(value: string) {
  return value.replace(ENTITY, entity => {
    const name = entity.slice(1, -1).toLowerCase();
    if (name === "amp") return "&"; if (name === "lt") return "<"; if (name === "gt") return ">"; if (name === "quot") return "\""; if (name === "apos" || name === "#39") return "'"; if (name === "nbsp") return " ";
    const code = name.startsWith("#x") ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
  });
}

function readAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const pattern = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    const name = match[1].toLowerCase();
    if (!attributes.has(name)) attributes.set(name, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ""));
  }
  return attributes;
}

function styleValue(style: string | undefined, property: string): string | undefined {
  if (!style) return undefined;
  for (const declaration of style.split(";")) {
    const at = declaration.indexOf(":");
    if (at > 0 && declaration.slice(0, at).trim().toLowerCase() === property) return declaration.slice(at + 1).trim().toLowerCase();
  }
  return undefined;
}

// A colour as #rrggbb, from #rgb, #rrggbb or rgb(r, g, b), or undefined.
export function normalizeColor(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const text = value.trim().toLowerCase();
  let match = /^#([0-9a-f]{3})$/.exec(text);
  if (match) return `#${match[1].split("").map(digit => digit + digit).join("")}`;
  match = /^#([0-9a-f]{6})$/.exec(text);
  if (match) return `#${match[1]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/.exec(text);
  if (rgb) return `#${rgb.slice(1, 4).map(part => Math.min(255, Number(part)).toString(16).padStart(2, "0")).join("")}`;
  return undefined;
}

// ── The sanitizer ──

type Tag = "p" | "h2" | "h3" | "h4" | "blockquote" | "ul" | "ol" | "li" | "table" | "tbody" | "tr" | "td" | "th" | "strong" | "em" | "u" | "span" | "a";
// An entry on the stack: a tag that was written out, or one that was read but leaves no tag behind (a <span> whose
// colour is not in the palette, a <p> inside a list item). Both are closed by their own closing tag.
type Open = { tag: Tag | string; written: boolean; closeAs?: string };

const ROOT_BLOCKS = new Set(["p", "h2", "h3", "h4", "blockquote", "ul", "ol", "table"]);
const TEXT_HOLDERS = new Set(["p", "h2", "h3", "h4", "blockquote", "li", "td", "th"]);
const INLINE = new Set(["strong", "em", "u", "span", "a"]);
// Tags read as another: the browser's own bold and italic, an H1, H5 or H6, a plain <div> (a paragraph), a table head.
const ALIASES: Record<string, string> = { b: "strong", i: "em", h1: "h2", h5: "h4", h6: "h4", div: "p", thead: "tbody", tfoot: "tbody", font: "span", ins: "u", section: "p", article: "p", header: "p", footer: "p" };
// Tags dropped with everything inside them.
const DROP_WITH_CONTENT = new Set(["script", "style", "template", "noscript", "iframe", "object", "embed", "svg", "math", "head", "title", "textarea", "select", "button", "canvas", "audio", "video", "picture", "map"]);

export function sanitizeBlogHtml(input: string): string {
  const source = String(input ?? "").replace(/<!--[\s\S]*?(?:-->|$)/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "").replace(/<!DOCTYPE[^>]*>/gi, "").replace(/<\?[\s\S]*?\?>/g, "");
  const out: string[] = [];
  const stack: Open[] = [];
  let dropping: { tag: string; depth: number } | null = null;
  let videoDepth = 0;

  const top = () => stack[stack.length - 1];
  const writtenTop = () => { for (let index = stack.length - 1; index >= 0; index -= 1) if (stack[index].written) return stack[index].tag; return undefined; };
  const close = (count: number) => { for (let index = 0; index < count; index += 1) { const entry = stack.pop(); if (entry?.written) out.push(`</${entry.closeAs ?? entry.tag}>`); } };
  const closeToRoot = () => close(stack.length);
  const open = (tag: string, html: string) => { out.push(html); stack.push({ tag, written: true }); };
  // Where text and inline tags may go: inside a paragraph, heading, quote, list item or cell. At the top level a
  // paragraph is opened for them, and inside a list an item. In a table outside a cell they are dropped.
  const ensureText = (): boolean => {
    const holder = writtenTop();
    if (holder === undefined) { open("p", "<p>"); return true; }
    if (TEXT_HOLDERS.has(holder) || INLINE.has(holder)) return true;
    if (holder === "ul" || holder === "ol") { open("li", "<li>"); return true; }
    return false;
  };
  // Closes the open tags until `fits` is true of the innermost written one, or nothing is open. Returns whether it fits.
  const closeUntil = (fits: (tag: string | undefined) => boolean) => {
    while (stack.length && !fits(writtenTop())) close(1);
    return fits(writtenTop());
  };
  const alignment = (attributes: Map<string, string>) => {
    const value = styleValue(attributes.get("style"), "text-align") ?? attributes.get("align")?.toLowerCase();
    return value === "center" || value === "right" || value === "justify" ? ` style="text-align:${value}"` : "";
  };

  for (const token of source.split(/(<[^>]*>)/)) {
    if (!token) continue;
    if (!token.startsWith("<") || token.length < 3) {
      if (dropping || videoDepth) continue;
      if (!token.trim() && (stack.length === 0 || ["ul", "ol", "table", "tbody", "tr"].includes(String(writtenTop())))) continue;
      const text = token.startsWith("<") ? escapeText(token) : escapeText(token.replace(/\r\n?/g, "\n").replace(/\n/g, " "));
      if (ensureText()) out.push(text);
      continue;
    }
    // A tag's name follows "<" (or "</") at once, as in HTML: "a < b" is text.
    const tagMatch = /^<(\/)?([a-zA-Z][a-zA-Z0-9:-]*)(?=[\s/>])([^>]*?)(\/)?>$/.exec(token);
    if (!tagMatch) { if (!dropping && !videoDepth && ensureText()) out.push(escapeText(token)); continue; }
    const closing = Boolean(tagMatch[1]);
    const raw = tagMatch[2].toLowerCase();
    const attributes = closing ? new Map<string, string>() : readAttributes(tagMatch[3]);

    if (dropping) {
      if (raw === dropping.tag) dropping.depth += closing ? -1 : 1;
      if (dropping.depth <= 0) dropping = null;
      continue;
    }
    if (DROP_WITH_CONTENT.has(raw)) { if (!closing && !tagMatch[4]) dropping = { tag: raw, depth: 1 }; continue; }
    // A video: written once, and what the editor put inside it (its label) is not read.
    if (videoDepth) {
      if (raw === "div") videoDepth += closing ? -1 : 1;
      continue;
    }
    if (!closing && raw === "div" && attributes.has("data-video")) {
      const video = readVideo(attributes.get("data-video") ?? "");
      closeToRoot();
      if (video) out.push(`<div data-video="${video.provider}:${video.id}"></div>`);
      if (!tagMatch[4]) videoDepth = 1;
      continue;
    }

    const tag = ALIASES[raw] ?? raw;
    if (closing) {
      for (let index = stack.length - 1; index >= 0; index -= 1) {
        if (stack[index].tag !== tag) continue;
        close(stack.length - index);
        break;
      }
      continue;
    }

    if (tag === "br") { if (ensureText()) out.push("<br>"); continue; }
    if (tag === "img") {
      const src = attributes.get("src") ?? "";
      if (!isSafeImageSrc(src)) continue;
      if (ensureText()) out.push(`<img src="${escapeAttribute(src.trim())}" alt="${escapeAttribute((attributes.get("alt") ?? "").replace(/\s+/g, " ").trim().slice(0, 200))}">`);
      continue;
    }
    if (INLINE.has(tag)) {
      if (tag === "a") {
        const href = attributes.get("href") ?? "";
        const insideLink = stack.some(entry => entry.tag === "a" && entry.written);
        if (!isSafeHref(href) || insideLink) { stack.push({ tag, written: false }); continue; }
        if (!ensureText()) { stack.push({ tag, written: false }); continue; }
        open("a", `<a href="${escapeAttribute(href.trim())}">`);
        continue;
      }
      if (tag === "span") {
        const color = normalizeColor(styleValue(attributes.get("style"), "color") ?? attributes.get("color"));
        // A <b> or <i> written as a styled span by the browser.
        const weight = styleValue(attributes.get("style"), "font-weight");
        if (color && COLOR_VALUES.has(color) && ensureText()) { open("span", `<span style="color:${color}">`); continue; }
        if ((weight === "bold" || Number(weight) >= 600) && ensureText()) { out.push("<strong>"); stack.push({ tag: "span", written: true, closeAs: "strong" }); continue; }
        stack.push({ tag, written: false });
        continue;
      }
      // Google Docs wraps a whole paste in <b style="font-weight:normal">, which is no bold at all.
      const weight = styleValue(attributes.get("style"), "font-weight");
      if (tag === "strong" && (weight === "normal" || weight === "400")) { stack.push({ tag, written: false }); continue; }
      if (!ensureText()) { stack.push({ tag, written: false }); continue; }
      open(tag, `<${tag}>`);
      continue;
    }
    if (tag === "li") {
      if (!closeUntil(holder => holder === "ul" || holder === "ol")) open("ul", "<ul>");
      open("li", "<li>");
      continue;
    }
    if (tag === "tbody") {
      if (closeUntil(holder => holder === "table")) open("tbody", "<tbody>"); else stack.push({ tag, written: false });
      continue;
    }
    if (tag === "tr") {
      if (closeUntil(holder => holder === "tbody" || holder === "table")) open("tr", "<tr>"); else stack.push({ tag, written: false });
      continue;
    }
    if (tag === "td" || tag === "th") {
      if (closeUntil(holder => holder === "tr")) open(tag, `<${tag}>`); else stack.push({ tag, written: false });
      continue;
    }
    if (ROOT_BLOCKS.has(tag)) {
      // A block inside a list item, a cell or a quote (where browsers put a <p>) adds no tag of its own.
      const holder = writtenTop();
      if (holder === "li" || holder === "td" || holder === "th" || (holder === "blockquote" && tag === "p")) {
        // A second paragraph in the same item, cell or quote starts on a new line.
        if (!/^<(?:li|td|th|blockquote)\b/.test(out[out.length - 1] ?? "")) out.push("<br>");
        stack.push({ tag, written: false });
        continue;
      }
      closeToRoot();
      open(tag, tag === "ul" || tag === "ol" || tag === "table" ? `<${tag}>` : `<${tag}${alignment(attributes)}>`);
      continue;
    }
    // Any other tag (a <section>, a Word <o:p>) is left out, and what it holds is kept.
    stack.push({ tag, written: false });
  }
  closeToRoot();
  // Empty inline tags go, and so do blocks with nothing in them at all (a blank line typed in the editor is
  // <p><br></p>, which stays). An empty list item or cell keeps a <br> so it can still be typed into.
  return out.join("")
    .replace(/<(strong|em|u|a|span)(?: [^>]*)?><\/\1>/g, "")
    .replace(/<(p|h2|h3|h4|blockquote)(?: style="[^"]*")?><\/\1>/g, "")
    .replace(/<(li|td|th)><\/\1>/g, match => match.replace("></", "><br></"))
    .trim();
}

// ── Reading the stored body ──

// Posts saved before the editor stored HTML hold the old format: paragraphs separated by a blank line and four tags.
export const isBlogHtml = (body: string) => /^\s*<(?:p|h[1-6]|blockquote|ul|ol|table|div)\b/i.test(body);
export function legacyBodyToHtml(body: string): string {
  return sanitizeBlogHtml(richTextBlocks(body).map(block => block.kind === "heading" ? `<h3>${block.html}</h3>` : `<p>${block.html}</p>`).join(""));
}
export const storedBodyToHtml = (body: string) => !body.trim() ? "" : isBlogHtml(body) ? sanitizeBlogHtml(body) : legacyBodyToHtml(body);

// The editor shows a video as a box it cannot type into, labelled with what it is.
export function blogHtmlToEditorHtml(html: string): string {
  return storedBodyToHtml(html).replace(/<div data-video="(youtube|vimeo):([A-Za-z0-9_-]+)"><\/div>/g, (_match, provider: string, id: string) =>
    `<div data-video="${provider}:${id}" contenteditable="false" class="blog-editor-video">${provider === "youtube" ? "YouTube" : "Vimeo"} video · ${id}</div>`);
}

// What the post page draws: the stored body sanitized again, each video as an embedded player, links to other
// websites with rel="noopener noreferrer", pictures loaded lazily.
export function renderBlogHtml(body: string): string {
  return storedBodyToHtml(body)
    .replace(/<div data-video="(youtube|vimeo):([A-Za-z0-9_-]+)"><\/div>/g, (_match, provider: string, id: string) => {
      const video = { provider, id } as BlogVideo;
      return `<div class="blog-video"><iframe src="${videoEmbedUrl(video)}" title="${videoName(video)}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
    })
    .replace(/<a href="(https?:[^"]*|mailto:[^"]*|tel:[^"]*)">/g, '<a href="$1" rel="noopener noreferrer">')
    .replace(/<img src=/g, '<img loading="lazy" src=')
    .replace(/<table>/g, '<div class="blog-table"><table>').replace(/<\/table>/g, "</table></div>");
}

export function blogHtmlToText(body: string): string {
  const html = storedBodyToHtml(body).replace(/<div data-video="[^"]*"><\/div>/g, " ").replace(/<br>/g, " ").replace(/<\/(p|h2|h3|h4|blockquote|li|td|th)>/g, " ");
  return decodeEntities(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

// The first words of the body, for a post without an excerpt (the list and the search listing preview).
export function textExcerpt(body: string, limit = 160): string {
  const text = blogHtmlToText(body);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
