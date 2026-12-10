"use client";

import { useEffect, useId, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { BLOG_COLORS, blogHtmlToEditorHtml, escapeAttribute, isSafeHref, parseVideoUrl, renderBlogHtml, sanitizeBlogHtml } from "@/lib/blog-content";
import { Popover } from "../collections/editor-ui";
import { IMAGE_ACCEPT, uploadImage } from "../image-upload";
import { sp, touch } from "../menus/menu-ui";
import { BlogIcon, type BlogIconName } from "./blog-ui";

// A blog post's Content, edited like Shopify's: a toolbar with the text style (Paragraph, headings, quote), bold,
// italic, underline, text colour, alignment, link, image, video, table and more (lists, clear formatting), and at the
// right three views: the formatted text, a preview as the post page draws it, and the HTML.
//
// How it stays safe and well-behaved (as the collection's DescriptionEditor):
// - React renders the content once; after that the browser owns it, and every change is read back through
//   sanitizeBlogHtml (src/lib/blog-content.ts), so only the tags the post page draws are ever stored.
// - Toolbar buttons keep the focus in the text (mousedown is cancelled), so an iPhone keeps its keyboard open.
// - A dialog (link, image, video) pins the selection first and puts it back afterwards.
// - Pasted or dropped HTML goes through the same sanitizer before it is inserted; pasted or dropped pictures are
//   uploaded like any other (resized in the browser, stored at /media/…).

type Mode = "edit" | "preview" | "code";
type BlockTag = "p" | "h2" | "h3" | "h4" | "blockquote";
type Align = "left" | "center" | "right" | "justify";
type Marks = { bold: boolean; italic: boolean; underline: boolean; link: boolean; block: BlockTag; align: Align; list: "ul" | "ol" | null; table: boolean };
const NO_MARKS: Marks = { bold: false, italic: false, underline: false, link: false, block: "p", align: "left", list: null, table: false };
const BLOCK_NAMES: Record<BlockTag, string> = { p: "Paragraph", h2: "Heading 2", h3: "Heading 3", h4: "Heading 4", blockquote: "Quote" };
const ALIGN_ICONS: Record<Align, BlogIconName> = { left: "align-left", center: "align-center", right: "align-right", justify: "align-justify" };
const ALIGN_COMMANDS: Record<Align, string> = { left: "justifyLeft", center: "justifyCenter", right: "justifyRight", justify: "justifyFull" };
// A picture in a post is at most 1600px wide, whatever its shape (uploadDimensions keeps the shape).
const INLINE_IMAGE = { width: 1600, height: 1 };
const isMacLike = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const escapeText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Dialog = null | "block" | "color" | "align" | "table" | "more" | "link" | "image" | "video";

export function BlogContentEditor({ value, onChange, invalid = false, describedBy, onUploadError }: { value: string; onChange: (html: string) => void; invalid?: boolean; describedBy?: string; onUploadError: (message: string) => void }) {
  const ids = { editor: useId(), code: useId(), field: useId(), error: useId() };
  const editor = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const pinned = useRef<Range | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const internalDrag = useRef(false);
  // One object for the whole life of the editor: the React bundled with Next writes innerHTML again whenever the
  // dangerouslySetInnerHTML object is a new one, which would wipe what was typed.
  const [initialMarkup] = useState(() => ({ __html: blogHtmlToEditorHtml(value) }));
  const [empty, setEmpty] = useState(() => !value.trim());
  const [mode, setMode] = useState<Mode>("edit");
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [link, setLink] = useState({ href: "", editing: false, error: "" });
  const [image, setImage] = useState({ src: "", alt: "", uploading: false, error: "" });
  const [video, setVideo] = useState({ url: "", error: "" });
  const [table, setTable] = useState({ rows: "3", columns: "3" });
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMacLike()), []);
  const preview = useMemo(() => ({ __html: renderBlogHtml(value) }), [value]);

  const withinEditor = (node: Node | null | undefined) => Boolean(node && editor.current && editor.current.contains(node));
  const elementAt = (node: Node | null | undefined): HTMLElement | null => !node ? null : node instanceof HTMLElement ? node : node.parentElement;
  function closest(selector: string): HTMLElement | null {
    const element = elementAt(saved.current?.startContainer)?.closest<HTMLElement>(selector) ?? null;
    return element && withinEditor(element) ? element : null;
  }
  function currentBlock(): HTMLElement | null {
    let element = elementAt(saved.current?.startContainer);
    while (element && element !== editor.current && !/^(P|DIV|H[1-6]|LI|BLOCKQUOTE|TD|TH)$/.test(element.tagName)) element = element.parentElement;
    return element && element !== editor.current ? element : null;
  }

  function readMarks(): Marks {
    try {
      const block = currentBlock();
      const tag = block?.closest("blockquote") && withinEditor(block.closest("blockquote")) ? "blockquote" : (block?.tagName.toLowerCase() ?? "p");
      const align = (block ? getComputedStyle(block).textAlign : "left").replace("start", "left").replace("end", "right") as Align;
      const list = closest("ul, ol")?.tagName.toLowerCase() as "ul" | "ol" | undefined;
      return {
        bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), underline: document.queryCommandState("underline"),
        link: Boolean(closest("a")), block: (["h2", "h3", "h4", "blockquote"].includes(tag) ? tag : "p") as BlockTag,
        align: ["left", "center", "right", "justify"].includes(align) ? align : "left", list: list ?? null, table: Boolean(closest("table")),
      };
    } catch { return NO_MARKS; }
  }

  // The selection inside the text, kept so a toolbar command or a dialog acts on it after focus has moved.
  useEffect(() => {
    const onSelection = () => {
      const selection = document.getSelection();
      if (!selection || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (!withinEditor(range.commonAncestorContainer)) return;
      saved.current = range.cloneRange();
      setMarks(readMarks());
    };
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
    // readMarks and withinEditor only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back from the HTML view, the text shows the HTML as it now stands.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (mode === "edit" && editor.current) {
      editor.current.innerHTML = blogHtmlToEditorHtml(latest.current);
      saved.current = null;
      setEmpty(!latest.current.trim());
    }
  }, [mode]);

  function emit() {
    const element = editor.current;
    if (!element) return;
    const html = sanitizeBlogHtml(element.innerHTML);
    setEmpty(!html);
    onChange(html);
  }
  function prepare() {
    try { document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand("styleWithCSS", false, "false"); } catch { /* older browsers */ }
  }
  // Puts the focus and the kept selection back in the text; without one, the caret goes to the end.
  function restore() {
    const element = editor.current;
    const selection = document.getSelection();
    if (!element || !selection || mode !== "edit") return false;
    element.focus({ preventScroll: true });
    const range = saved.current && withinEditor(saved.current.commonAncestorContainer) ? saved.current : (() => { const end = document.createRange(); end.selectNodeContents(element); end.collapse(false); return end; })();
    selection.removeAllRanges();
    selection.addRange(range);
    prepare();
    return true;
  }
  function run(command: string, argument?: string) {
    if (!restore()) return;
    document.execCommand(command, false, argument);
    emit();
    setMarks(readMarks());
  }
  // After a dialog closes, focus first goes back to the button that opened it (use-dialog-focus.ts, one frame later).
  // The command waits one more frame, then puts the pinned selection back.
  const afterDialog = (work: () => void) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    if (pinned.current) saved.current = pinned.current;
    pinned.current = null;
    work();
  }));
  function openDialog(which: Exclude<Dialog, null>) {
    if (mode !== "edit") return;
    if (!saved.current) restore();
    pinned.current = saved.current?.cloneRange() ?? null;
    if (which === "link") { const anchor = closest("a"); setLink({ href: anchor?.getAttribute("href") ?? "", editing: Boolean(anchor), error: "" }); }
    if (which === "image") setImage({ src: "", alt: "", uploading: false, error: "" });
    if (which === "video") setVideo({ url: "", error: "" });
    setDialog(current => current === which ? null : which);
  }
  const closeDialog = (then?: () => void) => { setDialog(null); afterDialog(() => { if (then) then(); else restore(); }); };

  function insertHtml(html: string) {
    if (!restore()) return;
    document.execCommand("insertHTML", false, html);
    emit();
    setMarks(readMarks());
  }

  // ── Text style, colour, alignment ──

  function setBlock(tag: BlockTag) {
    closeDialog(() => {
      if (!restore()) return;
      // Out of a quote first: formatBlock would put the heading inside it.
      if (marks.block === "blockquote" && tag !== "blockquote") document.execCommand("formatBlock", false, "<p>");
      document.execCommand("formatBlock", false, `<${tag}>`);
      emit();
      setMarks(readMarks());
    });
  }
  function setColor(color: string | null) {
    closeDialog(() => {
      if (!restore()) return;
      if (color) {
        document.execCommand("styleWithCSS", false, "true");
        document.execCommand("foreColor", false, color);
        document.execCommand("styleWithCSS", false, "false");
      } else {
        // Default colour: the colour is taken off every coloured span the selection touches.
        const range = document.getSelection()?.getRangeAt(0);
        editor.current?.querySelectorAll<HTMLElement>("span[style], font[color]").forEach(element => {
          if (range && !range.intersectsNode(element)) return;
          element.style.removeProperty("color");
          element.removeAttribute("color");
          if (!element.getAttribute("style")?.trim() && (element.tagName === "SPAN" || element.tagName === "FONT")) element.replaceWith(...element.childNodes);
        });
      }
      emit();
    });
  }
  const setAlign = (align: Align) => closeDialog(() => run(ALIGN_COMMANDS[align]));
  function clearFormatting() {
    closeDialog(() => {
      if (!restore()) return;
      const selection = document.getSelection();
      if (selection && selection.isCollapsed) { const block = currentBlock(); if (block) { const range = document.createRange(); range.selectNodeContents(block); selection.removeAllRanges(); selection.addRange(range); } }
      document.execCommand("removeFormat");
      document.execCommand("unlink");
      if (marks.block !== "p") document.execCommand("formatBlock", false, "<p>");
      document.getSelection()?.collapseToEnd();
      emit();
      setMarks(readMarks());
    });
  }

  // ── Link ──

  function applyLink() {
    const href = link.href.trim();
    if (!href) { setLink({ ...link, error: "Enter an address." }); return; }
    if (!isSafeHref(href)) { setLink({ ...link, error: "Use an address that starts with https://, http://, mailto:, tel:, # or a single /." }); return; }
    closeDialog(() => {
      if (!restore()) return;
      const anchor = closest("a");
      const selection = document.getSelection();
      if (anchor) anchor.setAttribute("href", href);
      else if (!selection || selection.isCollapsed) document.execCommand("insertHTML", false, `<a href="${escapeAttribute(href)}">${escapeText(href)}</a>`);
      else document.execCommand("createLink", false, href);
      emit();
      setMarks(readMarks());
    });
  }
  function removeLink() {
    closeDialog(() => {
      if (!restore()) return;
      const anchor = closest("a");
      if (anchor) { const range = document.createRange(); range.selectNodeContents(anchor); const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); }
      document.execCommand("unlink");
      document.getSelection()?.collapseToEnd();
      emit();
      setMarks(readMarks());
    });
  }

  // ── Image and video ──

  async function upload(file: File): Promise<string | null> {
    try { return (await uploadImage(file, INLINE_IMAGE)).src; }
    catch (error) { onUploadError(error instanceof Error ? error.message : "That image could not be uploaded."); return null; }
  }
  async function chooseImage(file: File | undefined) {
    if (!file) return;
    setImage(current => ({ ...current, uploading: true, error: "" }));
    const src = await upload(file);
    setImage(current => ({ ...current, uploading: false, src: src ?? "", error: src ? "" : "That image could not be uploaded. Try another file." }));
  }
  function insertImage() {
    if (!image.src) { setImage({ ...image, error: "Upload an image first." }); return; }
    const html = `<img src="${escapeAttribute(image.src)}" alt="${escapeAttribute(image.alt.trim())}">`;
    closeDialog(() => insertHtml(html));
  }
  function insertVideo() {
    const parsed = parseVideoUrl(video.url);
    if (!parsed) { setVideo({ ...video, error: "Paste a YouTube or Vimeo link, for example https://www.youtube.com/watch?v=…" }); return; }
    closeDialog(() => insertHtml(`${blogHtmlToEditorHtml(`<div data-video="${parsed.provider}:${parsed.id}"></div>`)}<p><br></p>`));
  }

  // ── Table ──

  const cells = (count: number, tag = "td") => Array.from({ length: count }, () => `<${tag}><br></${tag}>`).join("");
  function insertTable() {
    const rows = Math.min(20, Math.max(1, Math.round(Number(table.rows) || 0)));
    const columns = Math.min(8, Math.max(1, Math.round(Number(table.columns) || 0)));
    closeDialog(() => insertHtml(`<table><tbody>${Array.from({ length: rows }, () => `<tr>${cells(columns)}</tr>`).join("")}</tbody></table><p><br></p>`));
  }
  function changeTable(action: "row-above" | "row-below" | "column-left" | "column-right" | "delete-row" | "delete-column" | "delete-table") {
    closeDialog(() => {
      if (!restore()) return;
      const cell = closest("td, th") as HTMLTableCellElement | null;
      const row = cell?.parentElement as HTMLTableRowElement | null;
      const tableElement = closest("table") as HTMLTableElement | null;
      if (!cell || !row || !tableElement) return;
      const index = cell.cellIndex;
      const rows = [...tableElement.rows];
      if (action === "row-above" || action === "row-below") {
        const fresh = document.createElement("tr");
        fresh.innerHTML = cells(row.cells.length);
        row.parentElement?.insertBefore(fresh, action === "row-above" ? row : row.nextSibling);
      } else if (action === "column-left" || action === "column-right") {
        for (const each of rows) { const fresh = document.createElement(each.cells[Math.min(index, each.cells.length - 1)]?.tagName === "TH" ? "th" : "td"); fresh.innerHTML = "<br>"; const at = each.cells[index]; each.insertBefore(fresh, action === "column-left" ? at ?? null : at?.nextSibling ?? null); }
      } else if (action === "delete-row") {
        if (rows.length === 1) tableElement.remove(); else row.remove();
      } else if (action === "delete-column") {
        if (row.cells.length === 1) tableElement.remove(); else for (const each of rows) each.cells[index]?.remove();
      } else tableElement.remove();
      emit();
      setMarks(readMarks());
    });
  }

  // ── Paste and drop ──

  async function insertFiles(files: FileList | File[]) {
    for (const file of [...files].filter(entry => IMAGE_ACCEPT.split(",").includes(entry.type)).slice(0, 10)) {
      const src = await upload(file);
      if (src) insertHtml(`<img src="${escapeAttribute(src)}" alt="">`);
    }
  }
  function htmlFromTransfer(data: DataTransfer) {
    const html = data.getData("text/html");
    if (html) { const clean = sanitizeBlogHtml(html); if (clean) return blogHtmlToEditorHtml(clean); }
    const text = data.getData("text/plain").replace(/\r\n?/g, "\n");
    const paragraphs = text.split(/\n{2,}/).filter(part => part.trim());
    if (paragraphs.length <= 1) return escapeText(text).replace(/\n/g, "<br>");
    return paragraphs.map(part => `<p>${escapeText(part).replace(/\n/g, "<br>")}</p>`).join("");
  }
  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.clipboardData.files.length) { void insertFiles(event.clipboardData.files); return; }
    prepare();
    document.execCommand("insertHTML", false, htmlFromTransfer(event.clipboardData));
    emit();
  }
  function onDrop(event: DragEvent<HTMLDivElement>) {
    // Text moved inside the editor is moved by the browser, and read back on input.
    if (internalDrag.current) return;
    event.preventDefault();
    const point = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(event.clientX, event.clientY);
    editor.current?.focus({ preventScroll: true });
    if (point && withinEditor(point.startContainer)) { const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(point); saved.current = point.cloneRange(); }
    if (event.dataTransfer.files.length) { void insertFiles(event.dataTransfer.files); return; }
    prepare();
    document.execCommand("insertHTML", false, htmlFromTransfer(event.dataTransfer));
    emit();
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const mod = mac ? event.metaKey : event.ctrlKey;
    if (!mod || event.altKey) return;
    const key = event.key.toLowerCase();
    // In the text, Ctrl/⌘+K adds a link, as in Shopify. The admin's own Ctrl/⌘+K (search) listens on window.
    if (key === "k") { event.preventDefault(); event.stopPropagation(); openDialog("link"); }
    if (key === "b" || key === "i" || key === "u") { event.preventDefault(); run(key === "b" ? "bold" : key === "i" ? "italic" : "underline"); }
  }

  // Leaving the HTML view stores what was typed there as the sanitizer reads it.
  function switchMode(next: Mode) {
    if (mode === "code" && next !== "code") onChange(sanitizeBlogHtml(latest.current));
    setDialog(null);
    setMode(next);
  }

  // ── The toolbar: one tab stop, the arrow keys move between its buttons ──

  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const [focusIndex, setFocusIndex] = useState(0);
  let counter = 0;
  function onToolbarKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!(event.target instanceof HTMLButtonElement) || !buttons.current.includes(event.target)) return;
    const list = buttons.current.filter((button): button is HTMLButtonElement => Boolean(button) && !button!.disabled);
    const at = list.indexOf(event.target);
    let next: number | undefined;
    if (event.key === "ArrowRight") next = (at + 1) % list.length;
    if (event.key === "ArrowLeft") next = (at - 1 + list.length) % list.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = list.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    const target = list[next];
    setFocusIndex(buttons.current.indexOf(target));
    target.focus();
  }
  const keepFocus = { onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault() };
  const disabled = mode !== "edit";
  function tool({ icon, label, onClick, pressed, expanded, content, always = false, wide = false }: { icon?: BlogIconName; label: string; onClick: () => void; pressed?: boolean; expanded?: boolean; content?: ReactNode; always?: boolean; wide?: boolean }) {
    const index = counter++;
    return <button ref={element => { buttons.current[index] = element; }} type="button" tabIndex={focusIndex === index ? 0 : -1} onFocus={() => setFocusIndex(index)} {...keepFocus}
      aria-label={label} title={label} aria-pressed={pressed} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : "dialog"} disabled={!always && disabled} onClick={onClick}
      className={`inline-flex h-8 min-h-8 shrink-0 items-center justify-center gap-0.5 rounded-lg text-[#303030] transition hover:bg-[#f1f1f1] disabled:cursor-not-allowed disabled:opacity-35 ${wide ? "px-2" : "w-8"} ${pressed ? "bg-[#e3e3e3]" : ""} ${sp.ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:min-w-[44px]`}>
      {content ?? (icon ? <BlogIcon name={icon} className="h-[18px] w-[18px]"/> : null)}
    </button>;
  }
  const shortcut = (key: string) => mac ? `⌘${key}` : `Ctrl+${key}`;
  const divider = <span className="mx-1 hidden h-5 w-px bg-[#e3e3e3] sm:block" aria-hidden="true"/>;
  const menuItem = (label: string, onClick: () => void, opts: { checked?: boolean; icon?: BlogIconName; className?: string } = {}) =>
    <button key={label} type="button" role="menuitemradio" aria-checked={opts.checked ?? false} {...keepFocus} onClick={onClick}
      className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm text-[#303030] hover:bg-[#f1f1f1] ${sp.ring} ${touch} ${opts.className ?? ""}`}>
      {opts.icon ? <BlogIcon name={opts.icon} className="h-4 w-4"/> : null}<span className="flex-1">{label}</span>{opts.checked ? <BlogIcon name="check" className="h-4 w-4"/> : null}
    </button>;

  return <div>
    <div className={`relative overflow-visible rounded-lg border bg-white ${invalid ? "border-[#e51c00]" : "border-[#d4d4d4]"} focus-within:border-[#303030]`}>
      <div role="toolbar" aria-label="Content formatting" aria-controls={ids.editor} onKeyDown={onToolbarKey} className="flex flex-wrap items-center gap-0.5 rounded-t-lg border-b border-[#ebebeb] bg-[#f7f7f7] px-1.5 py-1 sm:px-2">
        <div className="relative">
          {tool({ label: `Text style: ${BLOCK_NAMES[marks.block]}`, onClick: () => openDialog("block"), expanded: dialog === "block", wide: true, content: <><BlogIcon name="format" className="mr-1 hidden h-[18px] w-[18px] sm:block"/><span className="min-w-[72px] text-left text-sm">{BLOCK_NAMES[marks.block]}</span><BlogIcon name="chevron-down" className="h-4 w-4"/></> })}
          <Popover open={dialog === "block"} onClose={() => closeDialog()} label="Text style" widthClass="sm:w-[220px]">
            <div role="menu" aria-label="Text style" className="grid gap-0.5">
              {(Object.keys(BLOCK_NAMES) as BlockTag[]).map(tag => menuItem(BLOCK_NAMES[tag], () => setBlock(tag), { checked: marks.block === tag, className: tag === "h2" ? "text-lg font-semibold" : tag === "h3" ? "text-base font-semibold" : tag === "h4" ? "font-semibold" : tag === "blockquote" ? "italic" : "" }))}
            </div>
          </Popover>
        </div>
        {divider}
        {tool({ label: `Bold (${shortcut("B")})`, onClick: () => run("bold"), pressed: marks.bold, content: <span className="text-[15px] font-bold">B</span> })}
        {tool({ label: `Italic (${shortcut("I")})`, onClick: () => run("italic"), pressed: marks.italic, content: <span className="font-serif text-[16px] italic">I</span> })}
        {tool({ icon: "underline", label: `Underline (${shortcut("U")})`, onClick: () => run("underline"), pressed: marks.underline })}
        <div className="relative">
          {tool({ label: "Text colour", onClick: () => openDialog("color"), expanded: dialog === "color", wide: true, content: <><BlogIcon name="color" className="h-[18px] w-[18px]"/><BlogIcon name="chevron-down" className="h-3.5 w-3.5"/></> })}
          <Popover open={dialog === "color"} onClose={() => closeDialog()} label="Text colour" widthClass="sm:w-[240px]">
            <div role="menu" aria-label="Text colour" className="grid gap-0.5">
              {menuItem("Default colour", () => setColor(null))}
              {BLOG_COLORS.map(color => <button key={color.value} type="button" role="menuitem" {...keepFocus} onClick={() => setColor(color.value)} className={`flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm text-[#303030] hover:bg-[#f1f1f1] ${sp.ring} ${touch}`}>
                <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: color.value }} aria-hidden="true"/>{color.name}
              </button>)}
            </div>
          </Popover>
        </div>
        {divider}
        <div className="relative">
          {tool({ label: `Alignment: ${marks.align}`, onClick: () => openDialog("align"), expanded: dialog === "align", wide: true, content: <><BlogIcon name={ALIGN_ICONS[marks.align]} className="h-[18px] w-[18px]"/><BlogIcon name="chevron-down" className="h-3.5 w-3.5"/></> })}
          <Popover open={dialog === "align"} onClose={() => closeDialog()} label="Alignment" widthClass="sm:w-[200px]">
            <div role="menu" aria-label="Alignment" className="grid gap-0.5">
              {(["left", "center", "right", "justify"] as Align[]).map(align => menuItem({ left: "Align left", center: "Align centre", right: "Align right", justify: "Justify" }[align], () => setAlign(align), { checked: marks.align === align, icon: ALIGN_ICONS[align] }))}
            </div>
          </Popover>
        </div>
        {divider}
        <div className="relative">
          {tool({ icon: "link", label: `Link (${shortcut("K")})`, onClick: () => openDialog("link"), pressed: marks.link, expanded: dialog === "link" })}
          <Popover open={dialog === "link"} onClose={() => closeDialog()} label={link.editing ? "Edit link" : "Add link"} widthClass="sm:w-[340px]">
            <label htmlFor={`${ids.field}-link`} className={sp.label}>Link address</label>
            <input id={`${ids.field}-link`} data-autofocus value={link.href} onChange={event => setLink({ ...link, href: event.target.value, error: "" })} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); applyLink(); } }}
              placeholder="https://… or /collections/…" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={Boolean(link.error)} aria-describedby={link.error ? `${ids.error}-link` : undefined} className={sp.field}/>
            {link.error ? <p id={`${ids.error}-link`} className={sp.error}>{link.error}</p> : <p className={sp.hint}>A web address, an email as mailto:…, or a page of this site starting with /.</p>}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {link.editing ? <button type="button" onClick={removeLink} className={`${sp.secondary} mr-auto text-[#8e1f0b]`}>Remove link</button> : null}
              <button type="button" onClick={() => closeDialog()} className={sp.secondary}>Cancel</button>
              <button type="button" onClick={applyLink} className={sp.primary}>{link.editing ? "Save link" : "Add link"}</button>
            </div>
          </Popover>
        </div>
        <div className="relative">
          {tool({ icon: "image", label: "Insert image", onClick: () => openDialog("image"), expanded: dialog === "image" })}
          <Popover open={dialog === "image"} onClose={() => closeDialog()} label="Insert image" widthClass="sm:w-[340px]">
            {image.src ? <img src={image.src} alt="" className="mb-3 max-h-40 w-full rounded-lg border border-[#e3e3e3] object-contain"/> : null}
            <label className={`${sp.secondary} cursor-pointer ${image.uploading ? "opacity-50" : ""}`}>
              <BlogIcon name="upload" className="h-4 w-4"/>{image.uploading ? "Uploading…" : image.src ? "Choose another image" : "Upload image"}
              <input data-autofocus type="file" accept={IMAGE_ACCEPT} className="sr-only" disabled={image.uploading} onChange={event => { void chooseImage(event.target.files?.[0]); event.target.value = ""; }}/>
            </label>
            <p className={sp.hint}>JPG, PNG or WebP. A large photo is resized to 1600px wide.</p>
            <label htmlFor={`${ids.field}-alt`} className={`${sp.label} mt-3`}>Image description (alt text)</label>
            <input id={`${ids.field}-alt`} value={image.alt} maxLength={200} onChange={event => setImage({ ...image, alt: event.target.value })} placeholder="e.g., Oval diamond on a platinum band" className={sp.field}/>
            {image.error ? <p className={sp.error}>{image.error}</p> : null}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => closeDialog()} className={sp.secondary}>Cancel</button>
              <button type="button" onClick={insertImage} disabled={image.uploading} className={sp.primary}>Insert image</button>
            </div>
          </Popover>
        </div>
        <div className="relative">
          {tool({ icon: "video", label: "Insert video", onClick: () => openDialog("video"), expanded: dialog === "video" })}
          <Popover open={dialog === "video"} onClose={() => closeDialog()} label="Insert video" widthClass="sm:w-[340px]">
            <label htmlFor={`${ids.field}-video`} className={sp.label}>YouTube or Vimeo link</label>
            <input id={`${ids.field}-video`} data-autofocus value={video.url} onChange={event => setVideo({ url: event.target.value, error: "" })} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); insertVideo(); } }}
              placeholder="https://www.youtube.com/watch?v=…" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={Boolean(video.error)} className={sp.field}/>
            {video.error ? <p className={sp.error}>{video.error}</p> : <p className={sp.hint}>The post shows the video in a player. YouTube videos play without tracking cookies.</p>}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => closeDialog()} className={sp.secondary}>Cancel</button>
              <button type="button" onClick={insertVideo} className={sp.primary}>Insert video</button>
            </div>
          </Popover>
        </div>
        <div className="relative">
          {tool({ label: "Table", onClick: () => openDialog("table"), expanded: dialog === "table", wide: true, pressed: marks.table, content: <><BlogIcon name="table" className="h-[18px] w-[18px]"/><BlogIcon name="chevron-down" className="h-3.5 w-3.5"/></> })}
          <Popover open={dialog === "table"} onClose={() => closeDialog()} label="Table" widthClass="sm:w-[260px]">
            {marks.table ? <div role="menu" aria-label="Table" className="grid gap-0.5">
              {menuItem("Insert row above", () => changeTable("row-above"))}
              {menuItem("Insert row below", () => changeTable("row-below"))}
              {menuItem("Insert column left", () => changeTable("column-left"))}
              {menuItem("Insert column right", () => changeTable("column-right"))}
              {menuItem("Delete row", () => changeTable("delete-row"))}
              {menuItem("Delete column", () => changeTable("delete-column"))}
              {menuItem("Delete table", () => changeTable("delete-table"), { className: "text-[#8e1f0b]" })}
            </div> : <div>
              <div className="grid grid-cols-2 gap-2">
                <label className={sp.label}>Rows<input data-autofocus type="text" inputMode="numeric" value={table.rows} onChange={event => setTable({ ...table, rows: event.target.value.replace(/\D/g, "").slice(0, 2) })} className={sp.field}/></label>
                <label className={sp.label}>Columns<input type="text" inputMode="numeric" value={table.columns} onChange={event => setTable({ ...table, columns: event.target.value.replace(/\D/g, "").slice(0, 2) })} className={sp.field}/></label>
              </div>
              <p className={sp.hint}>Up to 20 rows and 8 columns.</p>
              <div className="mt-3 flex justify-end"><button type="button" onClick={insertTable} className={sp.primary}>Insert table</button></div>
            </div>}
          </Popover>
        </div>
        {divider}
        <div className="relative">
          {tool({ icon: "more", label: "More formatting", onClick: () => openDialog("more"), expanded: dialog === "more" })}
          <Popover open={dialog === "more"} onClose={() => closeDialog()} label="More formatting" widthClass="sm:w-[230px]">
            <div role="menu" aria-label="More formatting" className="grid gap-0.5">
              {menuItem("Bulleted list", () => closeDialog(() => run("insertUnorderedList")), { checked: marks.list === "ul", icon: "list-bullet" })}
              {menuItem("Numbered list", () => closeDialog(() => run("insertOrderedList")), { checked: marks.list === "ol", icon: "list-number" })}
              {menuItem("Clear formatting", clearFormatting, { icon: "clear" })}
            </div>
          </Popover>
        </div>
        <span className="ml-auto"/>
        <div role="group" aria-label="View" className="flex items-center gap-0.5 rounded-lg bg-white/60 p-0.5">
          {tool({ icon: "edit", label: "Edit the formatted text", onClick: () => switchMode("edit"), pressed: mode === "edit", always: true })}
          {tool({ icon: "eye", label: "Preview as the post page shows it", onClick: () => switchMode("preview"), pressed: mode === "preview", always: true })}
          {tool({ icon: "code", label: "Edit the HTML", onClick: () => switchMode("code"), pressed: mode === "code", always: true })}
        </div>
      </div>
      <div
        ref={editor}
        id={ids.editor}
        role="textbox"
        aria-multiline="true"
        aria-label="Content"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        contentEditable={mode === "edit"}
        suppressContentEditableWarning
        hidden={mode !== "edit"}
        data-blog-editor
        data-empty={empty ? "true" : "false"}
        data-placeholder="Write your post…"
        dangerouslySetInnerHTML={initialMarkup}
        onInput={emit}
        onPaste={onPaste}
        onDrop={onDrop}
        onDragStart={() => { internalDrag.current = true; }}
        onDragEnd={() => { internalDrag.current = false; }}
        onKeyDown={onKeyDown}
        onFocus={prepare}
        className="blog-content min-h-[190px] cursor-text rounded-b-lg px-4 py-3 !text-base !leading-7 !text-[#303030] outline-none data-[empty=true]:before:pointer-events-none data-[empty=true]:before:float-left data-[empty=true]:before:h-0 data-[empty=true]:before:text-[#8a8a8a] data-[empty=true]:before:content-[attr(data-placeholder)] lg:!text-[15px]"
      />
      {mode === "preview" ? <div className="min-h-[190px] rounded-b-lg px-4 py-4"><div className="blog-content" dangerouslySetInnerHTML={preview}/>{!value ? <p className="m-0 text-sm text-[#8a8a8a]">Nothing to preview yet.</p> : null}</div> : null}
      {mode === "code" ? <textarea id={ids.code} aria-label="Content, as HTML" value={value} onChange={event => onChange(event.target.value)} onBlur={() => onChange(sanitizeBlogHtml(latest.current))} spellCheck={false} rows={12}
        className="block min-h-[220px] w-full resize-y rounded-b-lg bg-[#fbfbfb] px-4 py-3 font-mono text-base leading-6 text-[#303030] outline-none lg:text-[13px]"/> : null}
    </div>
  </div>;
}
