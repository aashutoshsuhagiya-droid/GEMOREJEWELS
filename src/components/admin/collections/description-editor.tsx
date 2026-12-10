"use client";

import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { editorToStored, linkAddressError, storedToEditorHtml, storedToPastedHtml } from "@/lib/rich-text-editor";
import { Icon, Popover, ui } from "./editor-ui";

// The collection's Description, edited as formatted text. It offers only what the collection page shows: paragraphs,
// headings, bold, italic and links. The text is stored as it always was (src/lib/rich-text-editor.ts converts both
// ways), and the code view shows that stored markup. The product editor still uses RichTextField.
//
// How it stays well-behaved:
// - React renders the content once. After that the browser owns it, and every change is read back with
//   editorToStored, so whatever the browser writes (<b>, <div>, styled spans) is stored in the four tags.
// - Nothing is written back until the admin changes the text, so opening a collection never makes it unsaved.
// - Toolbar buttons keep the focus in the text (mousedown is cancelled), so on an iPhone the keyboard stays open.
// - Pasted HTML is parsed in an inert document and converted to stored text before anything is inserted.

type Marks = { bold: boolean; italic: boolean; link: boolean; heading: boolean };
const NO_MARKS: Marks = { bold: false, italic: false, link: false, heading: false };
// Formatting the storefront cannot show. Keyboard shortcuts and the iPhone's own B/I/U menu ask for it with these.
const BLOCKED_INPUT = new Set(["formatUnderline", "formatStrikeThrough", "formatSuperscript", "formatSubscript", "formatJustifyFull", "formatJustifyCenter", "formatJustifyRight", "formatJustifyLeft", "formatIndent", "formatOutdent", "formatFontColor", "formatBackColor", "formatFontName", "formatRemove", "insertOrderedList", "insertUnorderedList", "insertHorizontalRule", "insertLink"]);
const isMacLike = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function DescriptionEditor({ value, onChange, label, placeholder, hint, limit }: { value: string; onChange: (stored: string) => void; label: string; placeholder: string; hint: ReactNode; limit: number }) {
  const ids = { editor: useId(), hint: useId(), code: useId(), link: useId(), linkError: useId() };
  const editor = useRef<HTMLDivElement>(null);
  const saved = useRef<Range | null>(null);
  const pinned = useRef<Range | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const internalDrag = useRef(false);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  // One object for the whole life of the editor. The React bundled with Next writes innerHTML again whenever the
  // dangerouslySetInnerHTML object is a new one, even with the same HTML in it, which would wipe what was typed.
  const [initialMarkup] = useState(() => ({ __html: storedToEditorHtml(value) }));
  const [empty, setEmpty] = useState(() => !initialMarkup.__html);
  const [code, setCode] = useState(false);
  const [marks, setMarks] = useState<Marks>(NO_MARKS);
  const [blockMenu, setBlockMenu] = useState(false);
  const [link, setLink] = useState<{ href: string; editing: boolean; error: string | null } | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [menuByKeyboard, setMenuByKeyboard] = useState(false);
  // Read after mount, so the server and the browser render the same labels.
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(isMacLike()), []);

  const withinEditor = (node: Node | null | undefined) => Boolean(node && editor.current && editor.current.contains(node));

  function currentAnchor(): HTMLAnchorElement | null {
    const node = saved.current?.startContainer ?? null;
    const element = node instanceof Element ? node : node?.parentElement ?? null;
    const anchor = element?.closest("a");
    return anchor && withinEditor(anchor) ? anchor : null;
  }

  function currentBlock(): HTMLElement | null {
    const node = saved.current?.startContainer ?? null;
    let element: HTMLElement | null = node instanceof HTMLElement ? node : node?.parentElement ?? null;
    while (element && element !== editor.current && !/^(P|DIV|H[1-6]|LI)$/.test(element.tagName)) element = element.parentElement;
    return element && element !== editor.current ? element : null;
  }

  function readMarks(): Marks {
    try {
      return { bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), link: Boolean(currentAnchor()), heading: /^H[1-6]$/.test(currentBlock()?.tagName ?? "") };
    } catch { return NO_MARKS; }
  }

  // The selection inside the text, kept so a toolbar command or the link dialog acts on it after focus has moved.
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
  }, []);

  // Formatting the page cannot show is refused before the browser applies it.
  useEffect(() => {
    const element = editor.current;
    if (!element) return;
    const onBeforeInput = (event: InputEvent) => { if (BLOCKED_INPUT.has(event.inputType)) event.preventDefault(); };
    element.addEventListener("beforeinput", onBeforeInput);
    return () => element.removeEventListener("beforeinput", onBeforeInput);
  }, []);

  // Leaving the code view shows the markup as it now stands, formatted.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (!code && editor.current) { editor.current.innerHTML = storedToEditorHtml(latest.current); saved.current = null; setEmpty(!editor.current.textContent?.trim()); }
  }, [code]);

  function emit() {
    const element = editor.current;
    if (!element) return;
    setEmpty(!element.textContent?.trim());
    onChange(editorToStored(element));
  }

  function prepare() {
    try { document.execCommand("defaultParagraphSeparator", false, "p"); document.execCommand("styleWithCSS", false, "false"); } catch { /* older browsers */ }
  }

  // Put the focus and the kept selection back in the text. Without a kept selection, the caret goes to the end.
  function restore() {
    const element = editor.current;
    const selection = document.getSelection();
    if (!element || !selection) return false;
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

  function setBlock(heading: boolean) {
    setBlockMenu(false);
    run("formatBlock", heading ? "<h3>" : "<p>");
  }

  function clearFormatting() {
    if (!restore()) return;
    const selection = document.getSelection();
    // With only a caret, the whole paragraph or heading it is in is cleared.
    if (selection && selection.isCollapsed) { const block = currentBlock(); if (block) { const range = document.createRange(); range.selectNodeContents(block); selection.removeAllRanges(); selection.addRange(range); } }
    // Only a heading is turned into a paragraph: formatBlock would also split a paragraph at its line breaks.
    const range = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
    const startElement = range ? (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement) : null;
    const hasHeading = Boolean(range && (startElement?.closest("h1, h2, h3, h4, h5, h6") || range.cloneContents().querySelector("h1, h2, h3, h4, h5, h6")));
    document.execCommand("removeFormat");
    document.execCommand("unlink");
    if (hasHeading) document.execCommand("formatBlock", false, "<p>");
    document.getSelection()?.collapseToEnd();
    emit();
    setMarks(readMarks());
  }

  function openLink() {
    if (code) return;
    if (!saved.current) restore();
    // The selection the link is for. Focusing the dialog's field, and focusing the text again afterwards, both move
    // the browser's selection, so the dialog works on this copy.
    pinned.current = saved.current?.cloneRange() ?? null;
    const anchor = currentAnchor();
    setLink({ href: anchor?.getAttribute("href") ?? "", editing: Boolean(anchor), error: null });
  }

  // After the dialog closes, focus first goes back to where it was (use-dialog-focus.ts, one frame later), which puts
  // the caret at the start of the text. The command waits one more frame, then puts the pinned selection back.
  const afterDialog = (work: () => void) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
    if (pinned.current) saved.current = pinned.current;
    pinned.current = null;
    work();
  }));

  function applyLink() {
    if (!link) return;
    const href = link.href.trim();
    const error = linkAddressError(href);
    if (error) { setLink({ ...link, error }); return; }
    setLink(null);
    afterDialog(() => {
      if (!restore()) return;
      const anchor = currentAnchor();
      const selection = document.getSelection();
      if (anchor) { anchor.setAttribute("href", href); }
      else if (!selection || selection.isCollapsed) { document.execCommand("insertHTML", false, `<a href="${escapeAttribute(href)}">${escapeAttribute(href)}</a>`); }
      else { document.execCommand("createLink", false, href); }
      emit();
      setMarks(readMarks());
    });
  }

  function removeLink() {
    setLink(null);
    afterDialog(() => {
      if (!restore()) return;
      const anchor = currentAnchor();
      if (anchor) { const range = document.createRange(); range.selectNodeContents(anchor); const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(range); }
      document.execCommand("unlink");
      document.getSelection()?.collapseToEnd();
      emit();
      setMarks(readMarks());
    });
  }

  function closeLink() {
    setLink(null);
    afterDialog(() => { restore(); });
  }

  function insertStored(stored: string) {
    if (!stored.trim()) return;
    prepare();
    document.execCommand("insertHTML", false, storedToPastedHtml(stored));
    emit();
  }

  // Pasted HTML is read in a document of its own, which runs no script and loads no image, and only the text the
  // page can show is inserted.
  function storedFromTransfer(data: DataTransfer) {
    const html = data.getData("text/html");
    if (html) { const stored = editorToStored(new DOMParser().parseFromString(html, "text/html").body); if (stored) return stored; }
    return data.getData("text/plain").replace(/\r\n?/g, "\n");
  }

  function onPaste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    insertStored(storedFromTransfer(event.clipboardData));
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    // Text moved inside the editor is moved by the browser, and read back on input.
    if (internalDrag.current) return;
    event.preventDefault();
    if (event.dataTransfer.files.length) return;
    const stored = storedFromTransfer(event.dataTransfer);
    const point = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(event.clientX, event.clientY);
    editor.current?.focus({ preventScroll: true });
    if (point && withinEditor(point.startContainer)) { const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(point); }
    insertStored(stored);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const mod = mac ? event.metaKey : event.ctrlKey;
    if (!mod || event.altKey) return;
    const key = event.key.toLowerCase();
    // In the text, Ctrl/⌘+K adds a link, as in Shopify. The admin's own Ctrl/⌘+K (search, shell.tsx) listens on
    // window, so the event stops here; anywhere else on the page it still opens the search.
    if (key === "k") { event.preventDefault(); event.stopPropagation(); openLink(); }
    // Underline cannot be shown on the collection page.
    if (key === "u") event.preventDefault();
    if (key === "b" || key === "i") { event.preventDefault(); run(key === "b" ? "bold" : "italic"); }
  }

  // The toolbar is one tab stop; the arrow keys move between its buttons.
  const toolbarCount = 6;
  function onToolbarKey(event: KeyboardEvent<HTMLDivElement>) {
    // Only the toolbar's own buttons: the link dialog and the style menu inside it keep their arrow keys.
    if (!(event.target instanceof HTMLButtonElement) || !buttons.current.includes(event.target)) return;
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    let next: number | undefined;
    if (event.key in moves) next = focusIndex + moves[event.key];
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = toolbarCount - 1;
    if (next === undefined) return;
    event.preventDefault();
    const enabled = buttons.current.map((button, index) => button && !button.disabled ? index : -1).filter(index => index >= 0);
    if (!enabled.length) return;
    const step = event.key === "ArrowLeft" ? -1 : 1;
    let target = ((next % toolbarCount) + toolbarCount) % toolbarCount;
    while (!enabled.includes(target)) target = (((target + step) % toolbarCount) + toolbarCount) % toolbarCount;
    setFocusIndex(target);
    buttons.current[target]?.focus();
  }

  const keepFocus = { onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault() };
  const toolButton = (index: number, name: string, labelText: string, onClick: () => void, pressed?: boolean, content?: ReactNode, disabled = code) =>
    <button key={name} ref={element => { buttons.current[index] = element; }} type="button" tabIndex={focusIndex === index ? 0 : -1} aria-label={labelText} title={labelText} aria-pressed={pressed} aria-controls={ids.editor} disabled={disabled} onClick={onClick} onFocus={() => setFocusIndex(index)} {...keepFocus}
      className={`${ui.icon} h-8 min-h-8 w-8 rounded-lg ${pressed ? "bg-[#e5eee7] text-[#236339]" : ""}`}>{content ?? <Icon name={name}/>}</button>;
  const shortcut = (key: string) => mac ? `⌘${key}` : `Ctrl+${key}`;
  const over = value.length > limit;

  return <div>
    <div className={`${ui.card} relative focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/15`}>
      <div role="toolbar" aria-label={`${label} formatting`} aria-controls={ids.editor} onKeyDown={onToolbarKey} className="relative flex flex-wrap items-center gap-0 border-b border-[#efebe5] px-2 py-1.5 sm:px-3">
        <div className="relative">
          <button ref={element => { buttons.current[0] = element; }} type="button" tabIndex={focusIndex === 0 ? 0 : -1} onFocus={() => setFocusIndex(0)} {...keepFocus} disabled={code}
            onClick={event => { setMenuByKeyboard(event.detail === 0); setBlockMenu(open => !open); }} aria-haspopup="menu" aria-expanded={blockMenu} aria-label={`Text style: ${marks.heading ? "Heading" : "Paragraph"}`}
            className={`inline-flex h-8 min-h-8 items-center gap-1 rounded-lg px-2.5 text-[13px] font-medium text-[#3f3c39] transition hover:bg-[#f3efe9] disabled:cursor-not-allowed disabled:opacity-35 ${ui.focusRing} ${ui.touch}`}>
            {marks.heading ? "Heading" : "Paragraph"}<Icon name="down" className="h-4 w-4"/>
          </button>
          {blockMenu ? <>
            <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => setBlockMenu(false)}/>
            <div role="menu" aria-label="Text style" className="absolute left-0 top-[calc(100%+4px)] z-50 w-44 rounded-xl border border-[#e3e0dc] bg-white p-1 shadow-xl" onKeyDown={event => {
              if (event.key === "Escape") { event.stopPropagation(); setBlockMenu(false); buttons.current[0]?.focus(); return; }
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitemradio]")];
              const at = items.indexOf(document.activeElement as HTMLButtonElement);
              items[(at + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
            }}>
              {([[false, "Paragraph"], [true, "Heading"]] as const).map(([heading, name]) => <button key={name} type="button" role="menuitemradio" aria-checked={marks.heading === heading} autoFocus={menuByKeyboard && marks.heading === heading} {...keepFocus} onClick={() => setBlock(heading)}
                className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left ${heading ? "text-base font-medium" : "text-sm"} text-[#253e2b] hover:bg-[#f6f3ee] ${ui.focusRing} ${ui.touch}`}>
                <span className="flex h-4 w-4 items-center justify-center text-[#236339]">{marks.heading === heading ? <Icon name="check" className="h-4 w-4"/> : null}</span>{name}
              </button>)}
            </div>
          </> : null}
        </div>
        <span className="mx-1 hidden h-5 w-px bg-[#e7e2db] sm:block" aria-hidden="true"/>
        {toolButton(1, "bold", `Bold (${shortcut("B")})`, () => run("bold"), marks.bold, <span className="text-[15px] font-bold">B</span>)}
        {toolButton(2, "italic", `Italic (${shortcut("I")})`, () => run("italic"), marks.italic, <span className="text-[15px] italic">I</span>)}
        {toolButton(3, "link", `Link (${shortcut("K")})`, openLink, marks.link)}
        <span className="mx-1 hidden h-5 w-px bg-[#e7e2db] sm:block" aria-hidden="true"/>
        {toolButton(4, "clear", "Clear formatting", clearFormatting)}
        <span className="ml-auto"/>
        {toolButton(5, "code", code ? "Show formatted text" : "Show code", () => setCode(open => !open), code, undefined, false)}
        <Popover open={Boolean(link)} onClose={closeLink} label={link?.editing ? "Edit link" : "Add link"} widthClass="sm:w-[340px]">
          {/* Not a form element: the editor sits inside the collection's form, and a submit here would also save the collection. */}
          {link ? <div>
            <label htmlFor={ids.link} className={ui.label}>Link address</label>
            <input id={ids.link} data-autofocus value={link.href} onChange={event => setLink({ ...link, href: event.target.value, error: null })} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); applyLink(); } }} placeholder="https://… or /collections/…" inputMode="url" enterKeyHint="done" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={Boolean(link.error)} aria-describedby={link.error ? ids.linkError : undefined} className={`${ui.field} mt-1.5`}/>
            {link.error ? <p id={ids.linkError} className="mt-1.5 text-xs text-red-700">{link.error}</p> : <p className={ui.hint}>A web address, an email as mailto:…, or a page of this site starting with /.</p>}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              {link.editing ? <button type="button" onClick={removeLink} className={`${ui.pill} mr-auto text-red-700 hover:bg-red-50`}>Remove link</button> : null}
              <button type="button" onClick={closeLink} className={`${ui.pill} ${ui.outlined}`}>Cancel</button>
              <button type="button" onClick={applyLink} className={`${ui.pill} ${ui.primary}`}>{link.editing ? "Save link" : "Add link"}</button>
            </div>
          </div> : null}
        </Popover>
      </div>
      <div
        ref={editor}
        id={ids.editor}
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-describedby={ids.hint}
        contentEditable={!code}
        suppressContentEditableWarning
        hidden={code}
        data-description-editor
        data-empty={empty ? "true" : "false"}
        data-placeholder={placeholder}
        dangerouslySetInnerHTML={initialMarkup}
        onInput={emit}
        onPaste={onPaste}
        onDrop={onDrop}
        onDragStart={() => { internalDrag.current = true; }}
        onDragEnd={() => { internalDrag.current = false; }}
        onKeyDown={onKeyDown}
        onFocus={prepare}
        className="min-h-[200px] cursor-text break-words px-4 py-3.5 text-base leading-7 text-[#232323] outline-none sm:min-h-[220px] lg:text-[15px] lg:leading-7 data-[empty=true]:before:pointer-events-none data-[empty=true]:before:float-left data-[empty=true]:before:h-0 data-[empty=true]:before:text-[#a09c97] data-[empty=true]:before:content-[attr(data-placeholder)] [&_a]:text-[#236339] [&_a]:underline [&_a]:underline-offset-2 [&_b]:font-semibold [&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:font-sans [&_h3]:tracking-normal [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:leading-7 [&_h3]:text-[#253e2b] [&_h3:first-child]:mt-0 [&_p]:mb-3 [&_p:last-child]:mb-0 [&_strong]:font-semibold"
      />
      {code ? <textarea id={ids.code} aria-label={`${label}, as code`} value={value} onChange={event => onChange(event.target.value)} spellCheck={false} rows={10}
        className="block min-h-[220px] w-full resize-y rounded-b-xl bg-[#fcfbf9] px-4 py-3.5 font-mono text-base leading-6 text-[#232323] outline-none sm:rounded-b-2xl lg:text-[13px]"/> : null}
    </div>
    <p id={ids.hint} className={ui.hint}>{hint}</p>
    {over ? <p role="alert" className="mt-1 text-xs text-red-700">The description is {value.length.toLocaleString("en-US")} characters long, and at most {limit.toLocaleString("en-US")} can be saved. Shorten it before saving.</p> : null}
  </div>;
}
