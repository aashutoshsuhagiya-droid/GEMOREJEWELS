"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { MenuEditorData } from "@/lib/menu-admin";
import type { MenuRow } from "@/lib/menu-store";
import {
  AUTO_ITEMS, MENU_LIMITS, MENU_PLACES, appendItem, checkMenu, countItems, describeLink, findItem, handleFromName, indentItem,
  itemField, itemMoves, moveItem, moveItemTo, newItemId, outdentItem, placeLabel, removeItem, tidyLink, updateItem,
  type LinkTarget, type MenuErrors, type MenuItem, type MenuPlaceChoice,
} from "@/lib/menus";
import { useAdminToast } from "../toast";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import { Popover, MenuRow as PopoverRow } from "../collections/editor-ui";
import { FieldError, Sheet } from "../discounts/discount-ui";
import { MenuIcon, PlacePill, SaveBar, WhitePage, sp, touch } from "./menu-ui";

// Admin → Menus → Add menu / a saved menu, laid out like Shopify's: the name and handle in one card, then the menu
// items as a tree up to three levels deep. An item is a label and a link; the link field suggests the site's pages,
// collections, products and posts, or takes a pasted address. Items move by dragging their handle, by the arrow keys
// on the handle, or from the item's "More" menu (which also nests an item under the one above it).

type Draft = { title: string; handle: string; handleEdited: boolean; place: MenuPlaceChoice; items: MenuItem[] };
type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "error"; message: string };

const blankItem = (): MenuItem => ({ id: newItemId(), title: "", url: "", children: [] });
const draftFrom = (menu: MenuRow | null): Draft => menu
  ? { title: menu.title, handle: menu.handle, handleEdited: true, place: menu.places[0] ?? "none", items: menu.items }
  : { title: "", handle: "", handleEdited: false, place: "none", items: [blankItem()] };

// A row nobody typed in is left out of a save, as Shopify leaves out its empty first row.
const isBlank = (item: MenuItem) => !item.title.trim() && !item.url.trim() && !item.auto && !item.children.length;
function withoutBlanks(items: readonly MenuItem[]): MenuItem[] {
  return items.map(item => ({ ...item, children: withoutBlanks(item.children) })).filter(item => !isBlank(item));
}

const KIND_NAMES: Record<LinkTarget["kind"], string> = { page: "Page", collection: "Collection", product: "Product", post: "Blog post" };
const GROUPS: ReadonlyArray<{ kind: LinkTarget["kind"]; title: string }> = [{ kind: "page", title: "Pages" }, { kind: "collection", title: "Collections" }, { kind: "product", title: "Products" }, { kind: "post", title: "Blog posts" }];

export function MenuEditor({ data }: { data: MenuEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const ids = useId();
  const [stored, setStored] = useState<MenuRow | null>(data.menu);
  const [saved, setSaved] = useState<Draft>(() => draftFrom(data.menu));
  const [draft, setDraft] = useState<Draft>(saved);
  const [open, setOpen] = useState<Set<string>>(() => new Set(data.menu ? [] : saved.items.map(item => item.id)));
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<MenuErrors>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [confirming, setConfirming] = useState<null | "discard" | "delete" | { item: MenuItem }>(null);
  const [editingHandle, setEditingHandle] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [drag, setDrag] = useState<DragState | null>(null);
  const leaving = useRef(false);

  const isNew = stored === null;
  const handle = draft.handleEdited ? draft.handle : handleFromName(draft.title);
  const input = useMemo(() => ({ title: draft.title, handle, items: withoutBlanks(draft.items) }), [draft.title, handle, draft.items]);
  const check = useMemo(() => checkMenu(input, { id: stored?.id ?? "new", now: new Date().toISOString(), takenHandles: new Set(data.takenHandles) }), [input, stored, data.takenHandles]);
  const localErrors: MenuErrors = check.errors ?? {};
  const shownError = (field: string, itemId?: string) => (attempted || (itemId && touched.has(itemId)) ? serverErrors[field] ?? localErrors[field] : undefined);
  const errorId = (field: string) => `${ids}-${field.replace(/[^A-Za-z0-9_-]/g, "-")}-error`;

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useLeaveGuard(dirty && !leaving.current, "Leave this menu? Your changes have not been saved.");
  const setItems = useCallback((change: (items: MenuItem[]) => MenuItem[]) => {
    setDraft(current => ({ ...current, items: change(current.items) }));
    setServerErrors(current => Object.keys(current).length ? {} : current);
  }, []);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft(current => ({ ...current, [key]: value })); setServerErrors(current => Object.keys(current).length ? {} : current); };

  // The save bar sits under the admin's fixed top bar, whatever its height.
  const [barTop, setBarTop] = useState(56);
  useEffect(() => {
    const measure = () => setBarTop(document.querySelector<HTMLElement>(".admin-root header")?.getBoundingClientRect().height ?? 56);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // ── Saving ──

  const save = useCallback(async () => {
    if (saveState.kind === "saving") return;
    setAttempted(true);
    setServerErrors({});
    if (check.errors) {
      openItemsWithErrors(check.errors);
      const count = Object.keys(check.errors).length;
      setSaveState({ kind: "error", message: `${count === 1 ? "1 field needs" : `${count} fields need`} attention.` });
      scrollToFirst(check.errors);
      return;
    }
    setSaveState({ kind: "saving" });
    const response = await fetch(stored ? `/api/admin/menus/${encodeURIComponent(stored.id)}` : "/api/admin/menus", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(stored ? { action: "save", value: input, place: draft.place, seenEditedAt: stored.editedAt } : { value: input, place: draft.place }),
    }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { menu?: MenuRow; error?: string; errors?: MenuErrors } | null;
    if (!response || !response.ok || !answer?.menu) {
      const message = answer?.error ?? "The menu could not be saved. Check your connection and try again.";
      if (answer?.errors) { setServerErrors(answer.errors); openItemsWithErrors(answer.errors); scrollToFirst(answer.errors); }
      setSaveState({ kind: "error", message });
      notify(message, "error");
      return;
    }
    const next = answer.menu;
    notify(`${next.title} saved.`);
    setSaveState({ kind: "idle" });
    setAttempted(false);
    setTouched(new Set());
    if (!stored) { leaving.current = true; setSaved(draft); router.replace(`/admin/menus/${encodeURIComponent(next.id)}`); router.refresh(); return; }
    const nextDraft = draftFrom(next);
    setStored(next); setSaved(nextDraft); setDraft(nextDraft); setOpen(new Set());
    router.refresh();
  }, [saveState.kind, check.errors, stored, input, draft, notify, router]);

  function openItemsWithErrors(errors: MenuErrors) {
    const withErrors = Object.keys(errors).flatMap(field => field.startsWith("item.") ? [field.split(".")[1]] : []);
    if (withErrors.length) setOpen(current => new Set([...current, ...withErrors]));
  }
  function scrollToFirst(errors: MenuErrors) {
    const first = Object.keys(errors)[0];
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(first)}"]`);
      target?.scrollIntoView({ behavior: "instant", block: "center" });
      target?.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
    }));
  }

  // Ctrl/⌘+S saves.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); void saveRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function discard() {
    setConfirming(null);
    if (isNew) { leaving.current = true; setSaved(draft); router.push("/admin/menus"); return; }
    setDraft(saved); setAttempted(false); setServerErrors({}); setSaveState({ kind: "idle" }); setTouched(new Set()); setOpen(new Set());
  }

  async function deleteMenu() {
    if (!stored) return;
    setConfirming(null);
    const response = await fetch(`/api/admin/menus/${encodeURIComponent(stored.id)}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", seenEditedAt: stored.editedAt }) }).catch(() => null);
    const answer = await response?.json().catch(() => null) as { deleted?: boolean; error?: string } | null;
    if (!response?.ok || !answer?.deleted) { notify(answer?.error ?? "The menu could not be deleted. Check your connection and try again.", "error"); return; }
    leaving.current = true;
    setSaved(draft);
    notify(`${stored.title} deleted.`);
    router.push("/admin/menus");
    router.refresh();
  }

  // ── Items ──

  const focusHandle = (id: string) => window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-drag-handle="${id}"]`)?.focus());
  const focusLabel = (id: string) => window.requestAnimationFrame(() => document.getElementById(`${ids}-${id}-label`)?.focus());

  function addItem(parentId: string | null) {
    const item = blankItem();
    setItems(items => appendItem(items, parentId, item));
    setOpen(current => new Set([...current, item.id]));
    focusLabel(item.id);
  }

  function done(id: string) {
    const fieldsWithErrors = [itemField(id, "title"), itemField(id, "url")].filter(field => localErrors[field]);
    const entry = findItem(draft.items, id);
    if (entry && isBlank(entry.item)) { setItems(items => removeItem(items, id)); return; }
    if (fieldsWithErrors.length) { setTouched(current => new Set([...current, id])); document.getElementById(`${ids}-${id}-${fieldsWithErrors[0].endsWith(".title") ? "label" : "link"}`)?.focus(); return; }
    setOpen(current => { const next = new Set(current); next.delete(id); return next; });
    focusHandle(id);
  }

  function deleteItem(item: MenuItem) {
    if (item.children.length && !confirming) { setConfirming({ item }); return; }
    setConfirming(null);
    setItems(items => removeItem(items, item.id));
    setAnnouncement(`${item.title || "Item"} deleted.`);
  }

  function move(id: string, how: "up" | "down" | "in" | "out") {
    const entry = findItem(draft.items, id);
    if (!entry) return;
    const moves = itemMoves(draft.items, id);
    const name = entry.item.title || "Item";
    if (how === "up" && moves.up) { setItems(items => moveItem(items, id, -1)); setAnnouncement(`${name} moved up.`); }
    else if (how === "down" && moves.down) { setItems(items => moveItem(items, id, 1)); setAnnouncement(`${name} moved down.`); }
    else if (how === "in" && moves.into) { const into = moves.into.title || "the item above"; setItems(items => indentItem(items, id)); setAnnouncement(`${name} moved into ${into}.`); }
    else if (how === "out" && moves.out && entry.parent) { setItems(items => outdentItem(items, id)); setAnnouncement(`${name} moved out of ${entry.parent.title || "its parent"}.`); }
    else return;
    focusHandle(id);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    const how = ({ ArrowUp: "up", ArrowDown: "down", ArrowRight: "in", ArrowLeft: "out" } as const)[event.key as "ArrowUp" | "ArrowDown" | "ArrowRight" | "ArrowLeft"];
    if (!how) return;
    event.preventDefault();
    move(id, how);
  }

  // Dragging a handle moves the item among its siblings. While the pointer moves, a blue line shows where the item
  // will go (its place is the number of siblings whose middle is above the pointer); the item moves when it is let go.
  // Nothing in the page moves during the drag, so the handle keeps the pointer it captured, a finger's too (the handle
  // has touch-action: none, so the page does not scroll instead).
  const dragRef = useRef<DragState | null>(null);
  const siblingRows = (parent: string) => [...document.querySelectorAll<HTMLElement>(`[data-menu-row][data-parent="${parent}"]`)];
  function startDrag(event: PointerEvent<HTMLButtonElement>, id: string, parent: string) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { id, parent, index: Math.max(0, siblingRows(parent).findIndex(row => row.dataset.itemId === id)) };
    setDrag(dragRef.current);
  }
  function dragMove(event: PointerEvent<HTMLButtonElement>) {
    const current = dragRef.current;
    if (!current) return;
    const others = siblingRows(current.parent).filter(row => row.dataset.itemId !== current.id);
    const index = others.filter(row => { const box = row.getBoundingClientRect(); return box.top + box.height / 2 < event.clientY; }).length;
    if (index !== current.index) { dragRef.current = { ...current, index }; setDrag(dragRef.current); }
  }
  function endDrag(drop: boolean) {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current || !drop) return;
    const entry = findItem(draft.items, current.id);
    const before = siblingRows(current.parent).findIndex(row => row.dataset.itemId === current.id);
    if (!entry || before === current.index) return;
    setItems(items => moveItemTo(items, current.id, current.index));
    setAnnouncement(`${entry.item.title || "Item"} moved.`);
  }

  const placeHint = MENU_PLACES.find(place => place.place === draft.place)?.hint;
  const holdsPlace = Boolean(stored?.places.length);
  const showBar = isNew || dirty || saveState.kind !== "idle";
  const barText = saveState.kind === "saving" ? "Saving…" : saveState.kind === "error" ? saveState.message : "Unsaved changes";
  const typedSomething = isNew && dirty;
  const total = countItems(withoutBlanks(draft.items));

  const itemContext: ItemContext = {
    ids, open, drag, data, depthLimit: MENU_LIMITS.depth,
    shownError, errorId,
    onChange: (id, patch) => setItems(items => updateItem(items, id, patch)),
    onEdit: id => { setOpen(current => new Set([...current, id])); focusLabel(id); },
    onDone: done, onDelete: deleteItem, onAdd: addItem, onMove: move, onKey: handleKey,
    onDragStart: startDrag, onDragMove: dragMove, onDragEnd: endDrag,
    moves: id => itemMoves(draft.items, id),
  };

  return <div data-shopify-page className="pb-16 text-[#303030]">
    <WhitePage/>
    {showBar ? <SaveBar top={barTop} text={barText} saving={saveState.kind === "saving"} onSave={() => void save()} onDiscard={() => { if (isNew && !typedSomething) { discard(); return; } setConfirming("discard"); }}/> : null}

    <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm text-[#616161]">
      <Link href="/admin/menus" aria-label="Back to Menus" className={`${sp.icon} rounded-full border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.05)]`}><MenuIcon name="back" className="h-4 w-4 text-[#303030]"/></Link>
      <MenuIcon name="menu" className="h-4 w-4"/>
      <Link href="/admin/menus" className={`inline-flex min-h-8 items-center rounded px-0.5 hover:text-[#303030] hover:underline ${sp.ring} ${touch}`}>Menus</Link>
    </nav>
    <div className="mx-auto mt-4 max-w-[980px]">
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="m-0 min-w-0 break-words font-[family-name:inherit] text-[26px] font-semibold leading-tight tracking-normal text-[#303030] sm:text-[30px]">{isNew ? "Add menu" : stored.title}</h1>
      {stored?.places.map(place => <PlacePill key={place}>{placeLabel(place)}</PlacePill>)}
    </div>

    <div className="mt-5 grid min-w-0 gap-6">
      <div className={`${sp.card} p-4 sm:p-5`}>
        <div data-field="title">
          <label htmlFor={`${ids}-title`} className={sp.label}>Name</label>
          <input id={`${ids}-title`} value={draft.title} maxLength={MENU_LIMITS.name + 20} onChange={event => set("title", event.target.value)} placeholder="e.g., Sidebar menu" autoComplete="off"
            className={sp.field} aria-invalid={shownError("title") ? true : undefined} aria-describedby={shownError("title") ? errorId("title") : undefined}/>
          <FieldError id={errorId("title")} message={shownError("title")}/>
        </div>
        <div className="mt-3" data-field="handle">
          {editingHandle ? <>
            <label htmlFor={`${ids}-handle`} className={sp.label}>Handle</label>
            <input id={`${ids}-handle`} value={handle} onChange={event => setDraft(current => ({ ...current, handle: event.target.value.toLowerCase(), handleEdited: true }))} autoComplete="off" spellCheck={false}
              className={sp.field} aria-invalid={shownError("handle") ? true : undefined} aria-describedby={`${ids}-handle-hint${shownError("handle") ? ` ${errorId("handle")}` : ""}`}/>
            <span id={`${ids}-handle-hint`} className={sp.hint}>Lowercase letters, numbers and hyphens. Only the admin uses it.</span>
          </> : <p className="m-0 flex flex-wrap items-center gap-x-2 text-sm text-[#303030]">
            <span className="font-medium">Handle:</span><span className="break-all text-[#4a4a4a]">{handle || <span className="text-[#8a8a8a]">made from the name</span>}</span>
            <button type="button" onClick={() => { setEditingHandle(true); window.requestAnimationFrame(() => document.getElementById(`${ids}-handle`)?.focus()); }} className={sp.link}>Edit</button>
          </p>}
          <FieldError id={errorId("handle")} message={shownError("handle")}/>
        </div>
        <div className="mt-4" data-field="place">
          <label htmlFor={`${ids}-place`} className={sp.label}>Shows on the site in</label>
          <select id={`${ids}-place`} value={draft.place} disabled={holdsPlace} onChange={event => set("place", event.target.value as MenuPlaceChoice)} className={`${sp.field} sm:max-w-sm`}
            aria-describedby={`${ids}-place-hint`} aria-invalid={shownError("place") ? true : undefined}>
            <option value="none">Not shown</option>
            {MENU_PLACES.map(place => <option key={place.place} value={place.place}>{place.label}</option>)}
          </select>
          <span id={`${ids}-place-hint`} className={sp.hint}>{holdsPlace
            ? `This menu is the ${draft.place === "header" ? "header" : "footer"}'s. To show another menu there, open that menu and choose "${placeLabel(draft.place === "header" ? "header" : "footer")}" for it.`
            : draft.place !== "none"
              ? `${data.placementTitles[data.placement[draft.place]] ?? "Another menu"} shows there now. Saving this menu puts it in its place.`
              : "A menu that isn't shown can be prepared and switched in later."}{placeHint ? ` ${placeHint}` : ""}</span>
          <FieldError id={errorId("place")} message={shownError("place")}/>
        </div>
      </div>

      <section aria-labelledby={`${ids}-items-title`} className="min-w-0" data-field="items">
        <h2 id={`${ids}-items-title`} className="m-0 mb-3 px-1 font-[family-name:inherit] text-[17px] font-semibold leading-6 tracking-normal text-[#303030]">Menu items</h2>
        <div className={`${sp.card} p-4 sm:p-5`} title={`Up to ${MENU_LIMITS.items} items, ${MENU_LIMITS.depth} levels deep (${total} now)`}>
          <p id={`${ids}-drag-help`} className="sr-only">Press the arrow keys to move the item: up and down among its neighbours, right to put it inside the item above, left to move it out a level.</p>
          {draft.items.length ? <ItemList items={draft.items} depth={1} parentId="root" context={itemContext}/> : null}
          <button type="button" onClick={() => addItem(null)} className={`mt-2 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[#e3e3e3] px-4 text-left text-sm font-semibold text-[#303030] hover:bg-[#f7f7f7] ${sp.ring} ${touch}`}>
            <MenuIcon name="plus-circle" className="h-5 w-5 text-[#005bd3]"/>Add menu item
          </button>
          <FieldError id={errorId("items")} message={shownError("items")}/>
        </div>
      </section>

      {stored ? <div className="flex flex-wrap items-center gap-3 border-t border-[#e3e3e3] pt-5">
        <button type="button" className={sp.danger} disabled={holdsPlace} onClick={() => setConfirming("delete")}>Delete menu</button>
        {holdsPlace ? <span className="text-[13px] text-[#616161]">A menu that shows on the site can't be deleted.</span> : null}
      </div> : null}
    </div>
    </div>

    <p role="status" aria-live="polite" className="sr-only">{announcement}</p>

    {confirming === "discard" ? <Sheet title="Discard all unsaved changes?" onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Keep editing</button>
      <button type="button" className={sp.danger} onClick={discard}>Discard changes</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">{isNew ? "This menu will not be created." : "The menu goes back to how it was last saved."}</p></Sheet> : null}
    {confirming === "delete" && stored ? <Sheet title={`Delete ${stored.title}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => void deleteMenu()}>Delete menu</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">The menu and its {countItems(stored.items)} {countItems(stored.items) === 1 ? "item" : "items"} are deleted. This can't be undone.</p></Sheet> : null}
    {confirming && typeof confirming === "object" ? <Sheet title={`Delete ${confirming.item.title || "this item"}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => deleteItem(confirming.item)}>Delete item</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">Its {countItems(confirming.item.children)} {countItems(confirming.item.children) === 1 ? "sub-item is" : "sub-items are"} deleted with it. Nothing is saved until you press Save.</p></Sheet> : null}
  </div>;
}

// ── The tree ──

type DragState = { id: string; parent: string; index: number };
type ItemContext = {
  ids: string;
  open: ReadonlySet<string>;
  drag: DragState | null;
  data: MenuEditorData;
  depthLimit: number;
  shownError: (field: string, itemId?: string) => string | undefined;
  errorId: (field: string) => string;
  onChange: (id: string, patch: Partial<Omit<MenuItem, "id" | "children">>) => void;
  onEdit: (id: string) => void;
  onDone: (id: string) => void;
  onDelete: (item: MenuItem) => void;
  onAdd: (parentId: string | null) => void;
  onMove: (id: string, how: "up" | "down" | "in" | "out") => void;
  onKey: (event: KeyboardEvent<HTMLButtonElement>, id: string) => void;
  onDragStart: (event: PointerEvent<HTMLButtonElement>, id: string, parent: string) => void;
  onDragMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onDragEnd: (drop: boolean) => void;
  moves: (id: string) => ReturnType<typeof itemMoves>;
};

function ItemList({ items, depth, parentId, context }: { items: MenuItem[]; depth: number; parentId: string; context: ItemContext }) {
  // Where a dragged sibling will land: a blue line before the sibling at its new place, or after the last one.
  const drag = context.drag?.parent === parentId ? context.drag : null;
  const from = drag ? items.findIndex(item => item.id === drag.id) : -1;
  const line = <li key="drop-line" aria-hidden="true" className="-my-1 h-0.5 rounded bg-[#005bd3]"/>;
  const rows: ReactNode[] = [];
  let others = 0;
  for (const item of items) {
    if (drag && item.id !== drag.id && others === drag.index && drag.index !== from) rows.push(line);
    if (item.id !== drag?.id) others += 1;
    rows.push(<ItemRow key={item.id} item={item} depth={depth} parentId={parentId} context={context}/>);
  }
  if (drag && drag.index === others && drag.index !== from) rows.push(line);
  return <ul className={`m-0 grid list-none gap-2 p-0 ${depth > 1 ? "mt-2 border-l-2 border-[#ebebeb] pl-3 sm:ml-5 sm:pl-4" : ""}`}>{rows}</ul>;
}

function ItemRow({ item, depth, parentId, context }: { item: MenuItem; depth: number; parentId: string; context: ItemContext }) {
  const { ids, open, data } = context;
  const dragging = context.drag?.id;
  const editing = open.has(item.id);
  const titleField = itemField(item.id, "title");
  const urlField = itemField(item.id, "url");
  const titleError = context.shownError(titleField, item.id);
  const urlError = context.shownError(urlField, item.id);
  const canNest = !item.auto && depth < context.depthLimit;
  const name = item.title || "Untitled item";

  const handle = <button type="button" data-drag-handle={item.id} aria-label={`Move ${name}`} aria-describedby={`${ids}-drag-help`}
    onKeyDown={event => context.onKey(event, item.id)} onPointerDown={event => context.onDragStart(event, item.id, parentId)} onPointerMove={context.onDragMove} onPointerUp={() => context.onDragEnd(true)} onPointerCancel={() => context.onDragEnd(false)}
    className={`${sp.icon} cursor-grab touch-none text-[#616161] active:cursor-grabbing`}><MenuIcon name="drag" className="h-4 w-4"/></button>;

  return <li data-menu-row data-item-id={item.id} data-parent={parentId} className={`min-w-0 rounded-xl ${dragging === item.id ? "bg-[#f7f7f7] outline outline-2 outline-[#005bd3]/40" : ""}`}>
    {editing ? <div className="min-w-0 rounded-xl border border-[#e3e3e3] p-3">
      <div className="flex min-w-0 items-start gap-1 sm:gap-2">
        <div className="pt-6">{handle}</div>
        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0" data-field={titleField}>
            <label htmlFor={`${ids}-${item.id}-label`} className={sp.label}>Label</label>
            <input id={`${ids}-${item.id}-label`} value={item.title} onChange={event => context.onChange(item.id, { title: event.target.value })} placeholder="e.g., About us" autoComplete="off"
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); context.onDone(item.id); } }}
              className={sp.field} aria-invalid={titleError ? true : undefined} aria-describedby={titleError ? context.errorId(titleField) : undefined}/>
            <FieldError id={context.errorId(titleField)} message={titleError}/>
          </div>
          <div className="min-w-0" data-field={urlField}>
            <LinkField id={`${ids}-${item.id}-link`} item={item} depth={depth} data={data} invalid={Boolean(urlError)} describedBy={urlError ? context.errorId(urlField) : undefined}
              onChange={patch => context.onChange(item.id, patch)} onEnter={() => context.onDone(item.id)}/>
            <FieldError id={context.errorId(urlField)} message={urlError}/>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1 pt-6 sm:flex-row">
          <button type="button" onClick={() => context.onDone(item.id)} aria-label={`Done editing ${name}`} title="Done" className={sp.icon}><MenuIcon name="check" className="h-4 w-4"/></button>
          <button type="button" onClick={() => context.onDelete(item)} aria-label={`Delete ${name}`} title="Delete" className={sp.icon}><MenuIcon name="trash" className="h-4 w-4"/></button>
        </div>
      </div>
    </div> : <div className="flex min-w-0 items-center gap-1 rounded-xl border border-[#ebebeb] bg-white py-1 pl-1 pr-1 sm:gap-2 sm:pr-2">
      {handle}
      <button type="button" onClick={() => context.onEdit(item.id)} className={`min-h-10 min-w-0 flex-1 rounded-lg px-1 py-1 text-left hover:bg-[#f7f7f7] ${sp.ring} ${touch}`} aria-label={`Edit ${name}`}>
        <span className="block break-words text-sm font-medium text-[#303030]">{name}</span>
        <ItemLinkText item={item} data={data}/>
      </button>
      <ItemMore item={item} context={context} canNest={canNest}/>
    </div>}
    {item.auto ? <p className="m-0 mt-1 pl-12 text-xs leading-5 text-[#616161]">{data.headerCollections.length ? <>Shows now: {data.headerCollections.join(", ")}. </> : <>No collection has Header menu on, so this shows nothing. </>}<Link href="/admin/collections" className="text-[#005bd3] underline-offset-2 hover:underline">Change in Collections</Link></p> : null}
    {item.children.length ? <>
      <ItemList items={item.children} depth={depth + 1} parentId={item.id} context={context}/>
      {canNest ? <button type="button" onClick={() => context.onAdd(item.id)} className={`ml-3 mt-1 inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-[#005bd3] hover:bg-[#f1f6fe] ${sp.ring} sm:ml-9 ${touch}`}>
        <MenuIcon name="plus-circle" className="h-4 w-4"/>Add menu item to {name}
      </button> : null}
    </> : null}
  </li>;
}

// The line under a closed item: where it goes, or what it is.
function ItemLinkText({ item, data }: { item: MenuItem; data: MenuEditorData }) {
  if (item.auto) return <span className="mt-0.5 flex items-center gap-1 text-xs text-[#616161]"><MenuIcon name="auto" className="h-3.5 w-3.5"/>Automatic · {AUTO_ITEMS[item.auto].name}</span>;
  if (!item.url) return <span className="mt-0.5 block text-xs text-[#616161]">Heading · {item.children.length ? `${countItems(item.children)} ${countItems(item.children) === 1 ? "sub-item" : "sub-items"}` : "no link"}</span>;
  const { target, missing } = describeLink(item.url, data.targets);
  const warning = missing ? "Nothing on the site at this address" : target?.note?.includes("isn't shown") ? target.note : null;
  return <span className="mt-0.5 block min-w-0 text-xs text-[#616161]">
    <span className="block truncate">{target ? `${KIND_NAMES[target.kind]} · ` : ""}{item.url}</span>
    {warning ? <span className="mt-0.5 flex items-center gap-1 text-[#8a5a00]"><MenuIcon name="warning" className="h-3.5 w-3.5"/>{warning}</span> : null}
  </span>;
}

function ItemMore({ item, context, canNest }: { item: MenuItem; context: ItemContext; canNest: boolean }) {
  const [open, setOpen] = useState(false);
  const moves = context.moves(item.id);
  const name = item.title || "Untitled item";
  const close = () => setOpen(false);
  const act = (run: () => void) => { close(); run(); };
  return <div className="relative shrink-0">
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="dialog" aria-label={`More actions for ${name}`} title="More actions" className={sp.icon}><MenuIcon name="more" className="h-4 w-4"/></button>
    <Popover open={open} onClose={close} label={`Actions for ${name}`} align="end" widthClass="sm:w-[260px]">
      <div className="grid gap-0.5">
        <PopoverRow selected={false} onSelect={() => act(() => context.onEdit(item.id))} title="Edit"/>
        {canNest ? <PopoverRow selected={false} onSelect={() => act(() => context.onAdd(item.id))} title="Add sub-item"/> : null}
        {moves.up ? <PopoverRow selected={false} onSelect={() => act(() => context.onMove(item.id, "up"))} title="Move up"/> : null}
        {moves.down ? <PopoverRow selected={false} onSelect={() => act(() => context.onMove(item.id, "down"))} title="Move down"/> : null}
        {moves.into ? <PopoverRow selected={false} onSelect={() => act(() => context.onMove(item.id, "in"))} title={`Move into ${moves.into.title || "the item above"}`} text="As its last sub-item"/> : null}
        {moves.out ? <PopoverRow selected={false} onSelect={() => act(() => context.onMove(item.id, "out"))} title="Move out a level"/> : null}
        <PopoverRow selected={false} onSelect={() => act(() => context.onDelete(item))} title="Delete" text={item.children.length ? "With its sub-items" : undefined}/>
      </div>
    </Popover>
  </div>;
}

// ── The link field ──
// A combobox: typing filters the site's pages, collections, products and posts; Enter or a click picks one, and an
// empty label takes the picked one's name. Anything else typed or pasted is the link as it is. An item with no
// sub-items, two levels or less deep, can instead be the automatic list of the header menu's collections.

function LinkField({ id, item, depth, data, invalid, describedBy, onChange, onEnter }: { id: string; item: MenuItem; depth: number; data: MenuEditorData; invalid: boolean; describedBy?: string; onChange: (patch: Partial<Omit<MenuItem, "id" | "children">>) => void; onEnter: () => void }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `${id}-options`;
  const query = item.url.trim().toLowerCase();
  const allowAuto = !item.children.length && depth > 1;

  type Option = { key: string; group: string; title: string; sub: string; pick: () => void };
  const options = useMemo<Option[]>(() => {
    const pick = (target: LinkTarget) => () => onChange({ url: target.url, auto: undefined, ...(item.title.trim() ? {} : { title: target.title }) });
    const matches = (target: LinkTarget) => !query || target.title.toLowerCase().includes(query) || target.url.toLowerCase().includes(query);
    const found: Option[] = [];
    if (allowAuto && (!query || "automatic header menu collections".includes(query) || query.startsWith("auto"))) {
      found.push({ key: "auto", group: "Automatic", title: AUTO_ITEMS["header-collections"].name, sub: AUTO_ITEMS["header-collections"].description, pick: () => onChange({ auto: "header-collections", url: "", ...(item.title.trim() ? {} : { title: "Collections" }) }) });
    }
    for (const group of GROUPS) {
      const inGroup = data.targets.filter(target => target.kind === group.kind && matches(target)).slice(0, query ? 12 : group.kind === "page" ? 16 : 6);
      for (const target of inGroup) found.push({ key: `${group.kind}:${target.url}`, group: group.title, title: target.title, sub: target.note ? `${target.url} · ${target.note}` : target.url, pick: pick(target) });
    }
    return found;
  }, [allowAuto, data.targets, item.title, onChange, query]);

  useEffect(() => { setActive(0); }, [query]);
  const choose = (option: Option | undefined) => { if (!option) return; option.pick(); setOpen(false); };

  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); if (!open) setOpen(true); else setActive(index => Math.min(options.length - 1, index + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); if (open && options[active]) choose(options[active]); else { setOpen(false); onEnter(); } }
    else if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
  }

  if (item.auto) {
    return <div className="min-w-0">
      <span className={sp.label}>Link</span>
      <div className={`mt-1 flex min-h-10 min-w-0 items-center justify-between gap-2 rounded-[10px] border border-[#cfcac4] bg-[#f7f7f7] pl-3 pr-1 ${touch}`}>
        <span className="flex min-w-0 items-center gap-1.5 text-sm text-[#303030]"><MenuIcon name="auto" className="h-4 w-4"/><span className="truncate">Automatic · {AUTO_ITEMS[item.auto].name}</span></span>
        <button type="button" onClick={() => onChange({ auto: undefined })} aria-label="Remove the automatic list" className={`${sp.icon} h-8 min-h-8 w-8`}><MenuIcon name="close" className="h-4 w-4"/></button>
      </div>
      <span className={sp.hint}>{AUTO_ITEMS[item.auto].description}</span>
    </div>;
  }

  const { target, missing } = describeLink(item.url, data.targets);
  const note = !item.url ? (item.children.length ? "Leave empty to make this a heading for its sub-items." : "Search the site or paste a link.")
    : missing ? "Nothing on the site at this address yet." : target ? `${KIND_NAMES[target.kind]} · ${target.title}${target.note?.includes("isn't shown") ? ` · ${target.note}` : ""}` : "Opens another website.";
  let lastGroup = "";
  return <div className="relative min-w-0">
    <label htmlFor={id} className={sp.label}>Link</label>
    <div className="relative mt-1">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#616161]"><MenuIcon name="search" className="h-4 w-4"/></span>
      <input id={id} type="text" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} value={item.url} placeholder="Search or paste link"
        role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid || undefined} aria-describedby={`${id}-note${describedBy ? ` ${describedBy}` : ""}`}
        onChange={event => { onChange({ url: event.target.value }); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        onBlur={() => { setOpen(false); const tidy = tidyLink(item.url, data.siteHosts); if (tidy !== item.url) onChange({ url: tidy }); }}
        className={`${sp.field} mt-0 pl-9`}/>
    </div>
    <span id={`${id}-note`} className={`${sp.hint} ${missing || target?.note?.includes("isn't shown") ? "text-[#8a5a00]" : ""}`}>{note}</span>
    {open && options.length ? <ul id={listId} role="listbox" aria-label="Link suggestions" tabIndex={-1} className="absolute left-0 right-0 top-[66px] z-40 m-0 max-h-[min(320px,50dvh)] list-none overflow-y-auto overscroll-contain rounded-xl border border-[#e3e0dc] bg-white p-1 shadow-xl">
      {options.map((option, index) => {
        const heading = option.group !== lastGroup ? option.group : null;
        lastGroup = option.group;
        return <li key={option.key} role="presentation">
          {heading ? <span className="block px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8a8a8a]" aria-hidden="true">{heading}</span> : null}
          <div id={`${listId}-${index}`} role="option" aria-selected={index === active} onMouseDown={event => event.preventDefault()} onClick={() => choose(option)} onMouseEnter={() => setActive(index)}
            className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-lg px-2.5 py-1.5 ${index === active ? "bg-[#f1f1f1]" : ""}`}>
            <span className="block truncate text-sm text-[#303030]">{option.title}</span>
            <span className="block truncate text-xs text-[#616161]">{option.sub}</span>
          </div>
        </li>;
      })}
    </ul> : null}
  </div>;
}
