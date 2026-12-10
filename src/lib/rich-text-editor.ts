import { richTextBlocks } from "./safe-rich-text.ts";

// The visual Description editor in Admin → Collections (src/components/admin/collections/description-editor.tsx)
// edits text in the format the storefront has always read: paragraphs separated by a blank line, "\n" for a line
// break, and four tags, <strong>, <em>, <a href="…"> and <h3>. This module turns that text into the editor's HTML,
// and the editor's content (or anything pasted into it) back into that text. Nothing else ever reaches the stored
// Description. No runtime imports apart from safe-rich-text, so tests/domain.test.mjs can load it.

// The addresses a stored link may have. The same rule as sanitizeLimitedRichText: any other address is shown as "#".
export function isAllowedLinkAddress(href: string) {
  const value = href.trim();
  return /^(?:https?:\/\/\S|mailto:\S|#)/i.test(value) || /^\/(?!\/)/.test(value);
}

export function linkAddressError(href: string): string | null {
  const value = href.trim();
  if (!value) return "Enter an address.";
  if (/[\u0000-\u001f\u007f]/.test(value)) return "An address cannot have line breaks or tabs in it.";
  if (!isAllowedLinkAddress(value)) return "Use an address that starts with https://, http://, mailto:, # or a single /.";
  return null;
}

// Stored text as the editor's HTML: a <p> per paragraph and an <h3> per heading. Every block's html has been
// through sanitizeLimitedRichText, so the editor never shows markup that could run.
export function storedToEditorHtml(value: string) {
  return richTextBlocks(value).map(block => block.kind === "heading" ? `<h3>${block.html}</h3>` : `<p>${block.html.replace(/<br \/>/g, "<br>")}</p>`).join("");
}

// The editor's HTML for text pasted in: the inline html of a single paragraph, so a pasted sentence joins the
// paragraph it is pasted into, or whole blocks when there are several.
export function storedToPastedHtml(value: string) {
  const blocks = richTextBlocks(value);
  if (blocks.length === 1 && blocks[0].kind === "paragraph") return blocks[0].html.replace(/<br \/>/g, "<br>");
  return storedToEditorHtml(value);
}

// What the conversion needs from a DOM node. The browser hands it real nodes; the tests hand it plain objects.
export type EditorNode = {
  nodeType: number;
  nodeName: string;
  childNodes?: ArrayLike<EditorNode>;
  textContent?: string | null;
  getAttribute?: (name: string) => string | null;
  style?: { fontWeight?: string; fontStyle?: string };
};

type Run = { text: string; bold: boolean; italic: boolean; href?: string } | { br: true };
type Block = { heading: boolean; runs: Run[] };
type State = { bold: boolean; italic: boolean; href?: string; heading: boolean };

const ELEMENT = 1, TEXT = 3;
// Whole elements that are dropped, text and all.
const DROPPED = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IMG", "PICTURE", "VIDEO", "AUDIO", "SOURCE", "TRACK", "IFRAME", "OBJECT", "EMBED", "SVG", "CANVAS", "MATH", "HEAD", "META", "LINK", "TITLE", "INPUT", "SELECT", "TEXTAREA", "BUTTON", "HR"]);
// Elements that end the line of text before them and start a new block.
const BLOCKS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "UL", "OL", "DL", "DT", "DD", "BLOCKQUOTE", "PRE", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "TD", "TH", "CAPTION", "SECTION", "ARTICLE", "ASIDE", "HEADER", "FOOTER", "NAV", "MAIN", "FIGURE", "FIGCAPTION", "ADDRESS", "DETAILS", "SUMMARY", "FORM", "FIELDSET", "LEGEND", "BODY", "HTML"]);
const HEADINGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);

function weight(value: string | undefined): boolean | undefined {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return undefined;
  if (text === "bold" || text === "bolder") return true;
  if (text === "normal" || text === "lighter") return false;
  const number = Number(text);
  return Number.isFinite(number) ? number >= 600 : undefined;
}

function slant(value: string | undefined): boolean | undefined {
  const text = (value ?? "").trim().toLowerCase();
  if (!text) return undefined;
  if (text.startsWith("italic") || text.startsWith("oblique")) return true;
  if (text === "normal") return false;
  return undefined;
}

// Read a node tree into blocks of runs. A block element starts a new block wherever it sits, so a <div> pasted
// inside a <strong> still makes a paragraph of its own.
function readBlocks(root: EditorNode): Block[] {
  const blocks: Block[] = [];
  let current: Block = { heading: false, runs: [] };
  const flush = () => { if (current.runs.length) blocks.push(current); current = { heading: false, runs: [] }; };

  const walk = (node: EditorNode, state: State) => {
    if (node.nodeType === TEXT) {
      // \s takes in the non-breaking spaces the browser writes for spaces typed in a row.
      const text = (node.textContent ?? "").replace(/\s+/g, " ");
      if (text) { current.heading = current.heading || state.heading; current.runs.push({ text, bold: state.bold, italic: state.italic, href: state.href }); }
      return;
    }
    if (node.nodeType !== ELEMENT) return;
    const tag = node.nodeName.toUpperCase();
    if (DROPPED.has(tag)) return;
    if (tag === "BR") { current.runs.push(state.heading ? { text: " ", bold: state.bold, italic: state.italic, href: state.href } : { br: true }); return; }
    const next: State = { ...state };
    if (tag === "B" || tag === "STRONG") next.bold = true;
    if (tag === "I" || tag === "EM") next.italic = true;
    const styleWeight = weight(node.style?.fontWeight), styleSlant = slant(node.style?.fontStyle);
    if (styleWeight !== undefined) next.bold = styleWeight;
    if (styleSlant !== undefined) next.italic = styleSlant;
    if (tag === "A" && !state.href) {
      const href = (node.getAttribute?.("href") ?? "").trim();
      if (href && isAllowedLinkAddress(href) && !/[\u0000-\u001f\u007f]/.test(href)) next.href = href;
    }
    const block = BLOCKS.has(tag);
    if (block) { flush(); if (HEADINGS.has(tag)) next.heading = true; }
    const children = node.childNodes ? Array.from(node.childNodes) : [];
    for (const child of children) walk(child, next);
    if (block) flush();
  };

  walk(root, { bold: false, italic: false, heading: false });
  flush();
  return blocks;
}

// A link's address as stored: the tag's own characters are written as %-escapes so the address cannot end the tag.
const storedHref = (href: string) => href.replace(/"/g, "%22").replace(/</g, "%3C").replace(/>/g, "%3E");

function trimRuns(runs: Run[]): Run[] {
  const list = [...runs];
  const isBlank = (run: Run | undefined) => run !== undefined && ("br" in run || !run.text.trim());
  while (isBlank(list[0])) list.shift();
  while (isBlank(list[list.length - 1])) list.pop();
  return list;
}

function writeBlock(block: Block): string {
  const runs = trimRuns(block.runs);
  if (!runs.length) return "";
  type Open = { tag: "a" | "strong" | "em"; href?: string };
  const stack: Open[] = [];
  let out = "";
  let last = "";
  const close = (count: number) => { while (stack.length > count) { const open = stack.pop()!; out += `</${open.tag}>`; } };
  for (const run of runs) {
    // A line break closes the tags open before it: Chrome puts the <br> of Shift+Enter inside a link that ends the
    // line, and the link would then run on over the break. The next run opens them again if it needs them.
    if ("br" in run) { close(0); out += "\n"; last = "\n"; continue; }
    let text = run.text;
    // One space between words, whatever the runs around it hold.
    if ((last === " " || last === "\n" || last === "") && text.startsWith(" ")) text = text.slice(1);
    if (!text) continue;
    // A space between two words stays inside whatever tags are open, so "<strong>a b</strong>" is not split around
    // it. Only a change of link closes them.
    if (!text.trim() && stack.find(open => open.tag === "a")?.href === run.href) { out += text; last = text[text.length - 1]; continue; }
    const wanted: Open[] = [];
    if (run.href) wanted.push({ tag: "a", href: run.href });
    // Whitespace alone opens no bold or italic, so "<strong> </strong>" is never written.
    if (text.trim()) { if (run.bold) wanted.push({ tag: "strong" }); if (run.italic) wanted.push({ tag: "em" }); }
    let same = 0;
    while (same < stack.length && same < wanted.length && stack[same].tag === wanted[same].tag && stack[same].href === wanted[same].href) same += 1;
    close(same);
    for (const open of wanted.slice(same)) { out += open.tag === "a" ? `<a href="${storedHref(open.href!)}">` : `<${open.tag}>`; stack.push(open); }
    out += text;
    last = text[text.length - 1];
  }
  close(0);
  // Spaces at the ends of a line, and a space just inside a closing tag at the very end, are not kept.
  out = out.replace(/ +\n/g, "\n").replace(/\n +/g, "\n").replace(/ +((?:<\/(?:a|strong|em)>)*)$/, "$1").trim();
  if (!out.replace(/<[^>]+>/g, "").trim()) return "";
  return block.heading ? `<h3>${out.replace(/\n/g, " ")}</h3>` : out;
}

// The editor's content (or pasted HTML, parsed but never inserted) as stored text.
export function editorToStored(root: EditorNode): string {
  return readBlocks(root).map(writeBlock).filter(Boolean).join("\n\n");
}

// Two stored texts that the storefront shows the same way. The editor compares with this, so a text that was only
// written back in another spelling does not count as a change.
export function sameStoredText(a: string, b: string) {
  if (a === b) return true;
  return JSON.stringify(richTextBlocks(a)) === JSON.stringify(richTextBlocks(b));
}
