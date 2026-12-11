"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from "react";
import type { Collection, CollectionCondition, CollectionRule } from "@/shared/admin-types";
import type { CollectionEditorData, EditorProduct } from "@/lib/collection-admin";
import { COLLECTION_LIMITS, collectionHandleError, defaultCondition, defaultConditionValue, handleFromTitle, matchesRule, ruleError, ruleField, ruleFields } from "@/lib/collection-rules";
import { sameStoredText } from "@/lib/rich-text-editor";
import { tidyHandle, typedHandle } from "@/lib/url-handle";
import { COLLECTION_IMAGE_SIZE, sizeLabel } from "@/lib/site-images";
import { StatusPill } from "../catalog/admin-ui";
import { IMAGE_ACCEPT, previewSrc, uploadImage } from "../image-upload";
import { useAdminToast } from "../toast";
import { CollectionItems } from "./collection-items";
import { DescriptionEditor } from "./description-editor";
import { Counter, Icon, MenuRow, Popover, Switch, ui } from "./editor-ui";

// Admin → Collections → one collection, laid out like Shopify's collection page: a header with the image and the
// title, the description, the collection's products and the search listing in the main column, and how the products
// are chosen in a column on the right (from 1024px; one column below, in reading order). Save and Discard appear at
// the top as soon as something changes. The server checks every field again (the collection rules in
// src/lib/admin-repository.ts); the checks here only save a round trip.

type Form = {
  name: string; eyebrow: string; coverImage: string; description: string; about: string;
  automatic: boolean; productIds: string[]; match: CollectionRule["match"]; conditions: CollectionCondition[];
  homepage: boolean; megaProductId: string;
  seoTitle: string; seoDescription: string; slug: string; hidden: boolean;
};
type Panel = "image" | "visibility" | "menu" | "mode";

const UNSAVED = "You have unsaved changes. Leave this page without saving them?";
const EMPTY: Collection = { id: "", name: "", slug: "", description: "", coverImage: "", productIds: [], homepage: false, homepageOrder: 0, revenue30d: 0 };

function formFrom(collection: Collection, about: string, seo: { title: string; description: string }): Form {
  return {
    name: collection.name, eyebrow: collection.eyebrow ?? "", coverImage: collection.coverImage, description: collection.description, about,
    automatic: Boolean(collection.rule), productIds: collection.rule ? [] : collection.productIds, match: collection.rule?.match ?? "all", conditions: collection.rule?.conditions ?? [defaultCondition()],
    homepage: collection.homepage, megaProductId: collection.megaProductId ?? "",
    seoTitle: seo.title, seoDescription: seo.description, slug: collection.slug, hidden: collection.hidden === true,
  };
}

// Two forms hold the same collection when every field is equal and the descriptions read the same on the page.
function sameForm(a: Form, b: Form) {
  const { about: aboutA, ...restA } = a;
  const { about: aboutB, ...restB } = b;
  return JSON.stringify(restA) === JSON.stringify(restB) && sameStoredText(aboutA, aboutB);
}

// Long copy as it is sent: tabs and other characters the page cannot show are taken out, and line breaks are written one way.
const cleanCopy = (text: string) => text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "");

// The title, edited where it stands: one line that wraps onto more as it grows, and never takes a line break.
function TitleField({ id, value, onChange, invalid, describedBy }: { id: string; value: string; onChange: (value: string) => void; invalid: boolean; describedBy?: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const fit = () => { const element = field.current; if (!element) return; element.style.height = "0px"; element.style.height = `${element.scrollHeight}px`; };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    // A narrower screen wraps the title onto more lines. Measured a frame later, so the observer never loops.
    const parent = field.current?.parentElement;
    if (!parent || typeof ResizeObserver === "undefined") return;
    let width = parent.clientWidth;
    const observer = new ResizeObserver(() => { if (parent.clientWidth !== width) { width = parent.clientWidth; window.requestAnimationFrame(fit); } });
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  return <textarea ref={field} id={id} rows={1} value={value} onChange={event => onChange(event.target.value.replace(/[\r\n]+/g, " "))} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
    aria-invalid={invalid} aria-describedby={describedBy} placeholder="Radiant Cut Diamond Engagement Rings" spellCheck
    className="-mx-2 mt-0.5 block min-h-0 w-[calc(100%+1rem)] resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-2 py-1 text-2xl font-medium leading-[1.2] text-[#232323] outline-none transition placeholder:text-[#b8b2aa] hover:border-[#e3e0dc] focus:border-[#236339] focus:bg-white focus:ring-2 focus:ring-[#236339]/15 aria-[invalid=true]:border-red-300 sm:text-[30px]"/>;
}

function SearchResult({ product, onAdd }: { product: EditorProduct; onAdd: () => void }) {
  return <li className="flex items-center gap-3 px-3 py-2">
    <span className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#efebe5] bg-[#f6f3ee]" aria-hidden="true">{product.image ? <img src={previewSrc(product.image, 96)} alt="" loading="lazy" className="h-full w-full object-cover"/> : null}</span>
    <span className="min-w-0 flex-1">
      <strong className="block truncate text-[13px] font-medium text-[#232323]">{product.name}</strong>
      <span className="flex items-center gap-1.5"><span className="truncate font-mono text-[10px] text-[#737373]">{product.sku}</span>{product.status === "draft" ? <StatusPill tone="gold">Draft</StatusPill> : product.status === "archived" ? <StatusPill tone="neutral">Archived</StatusPill> : null}</span>
    </span>
    <button type="button" onClick={onAdd} className={`${ui.pill} ${ui.outlined} min-h-8 px-3 text-xs`}>Add<span className="sr-only"> {product.name}</span></button>
  </li>;
}

export function CollectionEditor({ data, siteHost }: { data: CollectionEditorData; siteHost: string }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const { products, builtIn } = data;
  const isBuiltIn = Boolean(builtIn);

  // `record` is what is saved now. `baseline` is the form as it was last saved, so "has something changed" is one
  // comparison. A copy made by Duplicate starts from an empty baseline, so every copied field counts as a change.
  const [record, setRecord] = useState(data.collection);
  const [saved, setSaved] = useState(data.saved);
  const [aboutSaved, setAboutSaved] = useState(data.aboutSaved);
  const [baseline, setBaseline] = useState(() => data.duplicateOf ? formFrom(EMPTY, "", { title: "", description: "" }) : formFrom(data.collection, data.about, data.seo));
  const [form, setForm] = useState(() => formFrom(data.collection, data.about, data.seo));
  const [handleEdited, setHandleEdited] = useState(false);
  const [redirectOld, setRedirectOld] = useState(true);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  // Discard puts the description back by making a fresh editor.
  const [resets, setResets] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const leaving = useRef(false);
  const ids = { title: useId(), titleProblem: useId(), eyebrow: useId(), intro: useId(), introCount: useId(), eyebrowCount: useId(), handle: useId(), seoTitle: useId(), seoDescription: useId(), seoFields: useId(), search: useId(), mega: useId(), match: useId(), settings: useId(), items: useId() };

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(current => ({ ...current, [key]: value }));
  const dirty = !sameForm(form, baseline);
  const isNew = !saved && !isBuiltIn;
  const byId = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);
  const togglePanel = (name: Panel) => setPanel(current => current === name ? null : name);

  // The members the page would have if it were saved now. An automatic list follows the conditions as they are typed.
  const rule: CollectionRule = { match: form.match, conditions: form.conditions };
  const conditionsProblem = form.automatic && !isBuiltIn ? ruleError(rule) : null;
  const members = useMemo(() => {
    if (builtIn) return builtIn.productIds.flatMap(id => byId.get(id) ?? []);
    if (form.automatic) return products.filter(product => matchesRule(product, { match: form.match, conditions: form.conditions }));
    return form.productIds.flatMap(id => byId.get(id) ?? []);
  }, [builtIn, byId, form.automatic, form.conditions, form.match, form.productIds, products]);
  const memberIds = useMemo(() => new Set(members.map(product => product.id)), [members]);
  const found = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    if (!wanted) return [];
    return products.filter(product => !memberIds.has(product.id) && `${product.name} ${product.sku}`.toLowerCase().includes(wanted)).slice(0, 8);
  }, [memberIds, products, search]);

  const titleProblem = !form.name.trim() ? "Enter a title." : form.name.trim().length > COLLECTION_LIMITS.title ? `Use ${COLLECTION_LIMITS.title} characters at most.` : null;
  // What the field holds may end in a hyphen being typed; the tidy handle is the one checked, shown and saved.
  const cleanHandle = tidyHandle(form.slug, COLLECTION_LIMITS.handle);
  const handleProblem = isBuiltIn ? null : collectionHandleError(cleanHandle);
  const problem = titleProblem ?? handleProblem ?? conditionsProblem;
  const handleChanged = saved && !isBuiltIn && cleanHandle !== record.slug;
  const pageTitle = form.seoTitle.trim() || form.name.trim();
  const pageDescription = form.seoDescription.trim() || form.description.trim();

  // Leaving with unsaved changes asks first: closing or reloading the tab, and any link in the admin. A link inside
  // the description is text being edited, not a way out, so it is left alone.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!leaving.current) { event.preventDefault(); event.returnValue = ""; } };
    const onClick = (event: MouseEvent) => {
      if (leaving.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor || anchor.closest("[data-description-editor]") || anchor.getAttribute("target") === "_blank" || anchor.hasAttribute("download")) return;
      if (!window.confirm(UNSAVED)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", onClick, true); };
  }, [dirty]);

  // Ctrl+S (⌘S on a Mac) saves, as in Shopify.
  const saveRef = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") { event.preventDefault(); void saveRef.current(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function changeTitle(name: string) {
    // On a new collection the handle follows the title until the admin types a handle. A saved one never changes by itself.
    setForm(current => ({ ...current, name, slug: !saved && !isBuiltIn && !handleEdited ? handleFromTitle(name) : current.slug }));
  }

  function changeHandle(input: HTMLInputElement) {
    setHandleEdited(true);
    set("slug", typedHandle(input));
  }

  function chooseMode(automatic: boolean) {
    setPanel(null);
    if (automatic === form.automatic) return;
    // To Manual: the products that match now become the hand-picked list. To Automatic: the list shows what the
    // conditions select, and the hand-picked list is replaced when the collection is saved.
    setForm(current => ({ ...current, automatic, productIds: automatic ? current.productIds : members.map(product => product.id) }));
    setSearch("");
  }

  function changeCondition(index: number, patch: Partial<CollectionCondition>) {
    set("conditions", form.conditions.map((condition, position) => {
      if (position !== index) return condition;
      if (patch.field !== undefined && patch.field !== condition.field) {
        const next = ruleField(patch.field);
        return next ? { field: next.id, relation: next.relations[0].id, value: defaultConditionValue(next) } : condition;
      }
      return { ...condition, ...patch };
    }));
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setPanel(null);
    setUploading(true);
    try {
      const uploaded = await uploadImage(file, COLLECTION_IMAGE_SIZE);
      set("coverImage", uploaded.src);
      notify(`${file.name} is uploaded. Save the collection to use it.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "That image could not be uploaded.", "error");
    } finally {
      setUploading(false);
    }
  }

  function onImageDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    void upload(event.dataTransfer.files?.[0]);
  }

  async function save() {
    if (saving || !dirty) return;
    if (problem) {
      setShowProblems(true);
      if (handleProblem) setSeoOpen(true);
      notify(problem, "error");
      return;
    }
    setSaving(true);
    try {
      const about = cleanCopy(form.about);
      // A new collection takes its handle as its id. A built-in page's record takes the page's slug.
      const taken = (candidate: string) => !candidate || candidate === "new" || data.takenIds.includes(candidate);
      const id = saved ? record.id : isBuiltIn ? (taken(record.slug) ? `builtin-${record.slug}` : record.slug) : taken(cleanHandle) ? `${cleanHandle.slice(0, 70)}-${Math.random().toString(36).slice(2, 6)}` : cleanHandle;
      const value = {
        id,
        name: form.name.trim(),
        slug: isBuiltIn ? record.slug : cleanHandle,
        description: form.description.trim(),
        coverImage: form.coverImage,
        productIds: isBuiltIn || form.automatic ? [] : form.productIds,
        homepage: form.homepage,
        homepageOrder: record.homepageOrder,
        megaProductId: form.megaProductId && memberIds.has(form.megaProductId) ? form.megaProductId : undefined,
        revenue30d: record.revenue30d,
        eyebrow: form.eyebrow.trim(),
        // The Description is saved once it has been written here. Until then the page keeps the paragraphs it has in code.
        ...(aboutSaved || !sameStoredText(form.about, baseline.about) ? { about } : {}),
        hidden: !isBuiltIn && form.hidden,
        ...(form.automatic && !isBuiltIn ? { rule } : {}),
      };
      const seo = { title: form.seoTitle.trim(), description: form.seoDescription.trim() };
      const response = await fetch("/api/admin/collections", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, seo, redirect: handleChanged && redirectOld, builtIn: isBuiltIn && !saved, create: !saved }),
      });
      const result = await response.json().catch(() => ({})) as Partial<Collection> & { error?: string };
      if (!response.ok || typeof result.id !== "string") {
        const message = result.error || "The collection could not be saved.";
        // A refusal about the address opens the search listing, where the handle is.
        if (/handle|address/i.test(message)) setSeoOpen(true);
        throw new Error(message);
      }
      const next = result as Collection;
      const nextForm = formFrom(next, next.about ?? form.about, { title: seo.title === next.name ? "" : seo.title, description: seo.description === next.description ? "" : seo.description });
      const wasNew = !saved;
      setRecord(next); setSaved(true); setAboutSaved(next.about !== undefined);
      setBaseline(nextForm); setForm(nextForm); setRedirectOld(true); setShowProblems(false);
      notify(`${next.name} is saved.`);
      leaving.current = true;
      if (wasNew && !isBuiltIn) router.replace(`/admin/collections/${next.id}`); else { router.refresh(); leaving.current = false; }
    } catch (error) {
      notify(error instanceof Error ? error.message : "The collection could not be saved.", "error");
    } finally {
      setSaving(false);
    }
  }
  saveRef.current = save;

  function discard() {
    if (isNew) {
      if (dirty && !window.confirm("Leave this new collection without saving it?")) return;
      leaving.current = true;
      router.push("/admin/collections");
      return;
    }
    if (!window.confirm("Discard all unsaved changes? Every field goes back to how it was last saved.")) return;
    setForm(baseline); setHandleEdited(false); setRedirectOld(true); setShowProblems(false); setSearch(""); setResets(count => count + 1);
  }

  async function remove() {
    if (deleting || !window.confirm(`Delete the collection "${record.name}"? Its products are not deleted. This cannot be undone.`)) return;
    setDeleting(true);
    try {
      const response = await fetch("/api/admin/collections", { method: "DELETE", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: record.id }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || "The collection could not be deleted.");
      notify(`${record.name} is deleted.`);
      leaving.current = true;
      router.replace("/admin/collections");
      router.refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : "The collection could not be deleted.", "error");
      setDeleting(false);
    }
  }

  const titleShown = form.name.trim() || (saved || isBuiltIn ? record.name : "New collection");
  const megaOptions = members.filter(product => product.status === "active" || product.id === form.megaProductId);
  const recordKey = saved ? record.id : record.slug;
  const liveUrl = (saved || isBuiltIn) && !(record.hidden && !isBuiltIn) ? `/collections/${record.slug}` : null;
  const viewOnSiteReason = !saved && !isBuiltIn ? "Save the collection to see it on the site" : "The collection is hidden from the storefront";
  const titleText = (text: string) => data.titleTemplate.includes("{page}") ? data.titleTemplate.replaceAll("{page}", text) : text;
  const statusText = saving ? "Saving…" : showProblems && problem ? problem : dirty ? "Unsaved changes" : isNew ? "Unsaved collection" : "All changes are saved.";

  // ── The top bar, or the save bar while something is unsaved ──
  const topBar = <div className="flex min-h-12 items-center gap-2 sm:gap-3">
    <Link href="/admin/collections" aria-label="Back to collections" title="Back to collections" className={`${ui.icon} border border-[#e3e0dc] bg-white shadow-sm`}><Icon name="back"/></Link>
    <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
      <Link href="/admin/collections" className={`hidden items-center gap-1.5 rounded text-[#5f5a55] hover:text-[#253e2b] sm:inline-flex ${ui.focusRing}`}><Icon name="collection" className="h-4 w-4"/>Collections</Link>
      <span className="hidden text-[#b8b2aa] sm:inline" aria-hidden="true">/</span>
      <span className="truncate font-medium text-[#232323]" aria-current="page">{titleShown}</span>
    </nav>
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <div className="flex items-center rounded-full border border-[#e3e0dc] bg-white p-0.5 shadow-sm">
        {saved || isBuiltIn ? <Link href={`/admin/collections/new?from=${encodeURIComponent(recordKey)}`} aria-label={`Duplicate ${record.name}`} title="Duplicate" className={ui.icon}><Icon name="duplicate"/></Link> : null}
        {liveUrl
          ? <a href={liveUrl} target="_blank" rel="noopener" aria-label="View on site (opens in a new tab)" title="View on site" className={ui.icon}><Icon name="eye"/></a>
          : <button type="button" disabled aria-label={`View on site: ${viewOnSiteReason.toLowerCase()}`} title={viewOnSiteReason} className={ui.icon}><Icon name="eye"/></button>}
        {saved && !isBuiltIn ? <button type="button" onClick={() => void remove()} disabled={deleting || saving} aria-label={`Delete ${record.name}`} title="Delete" className={`${ui.icon} hover:bg-red-50 hover:text-red-700`}><Icon name="trash"/></button> : null}
      </div>
      {saved || isBuiltIn ? <div className="flex items-center rounded-full border border-[#e3e0dc] bg-white p-0.5 shadow-sm">
        {data.previous ? <Link href={`/admin/collections/${encodeURIComponent(data.previous.key)}`} aria-label={`Previous: ${data.previous.title}`} title={`Previous: ${data.previous.title}`} className={ui.icon}><Icon name="up"/></Link> : <button type="button" disabled aria-label="Previous: none, this is the first collection" className={ui.icon}><Icon name="up"/></button>}
        {data.next ? <Link href={`/admin/collections/${encodeURIComponent(data.next.key)}`} aria-label={`Next: ${data.next.title}`} title={`Next: ${data.next.title}`} className={ui.icon}><Icon name="down"/></Link> : <button type="button" disabled aria-label="Next: none, this is the last collection" className={ui.icon}><Icon name="down"/></button>}
      </div> : null}
    </div>
  </div>;

  const saveBar = <div className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#d9d4cd] bg-white/95 py-1.5 pl-4 pr-1.5 shadow-[0_6px_24px_rgba(35,35,35,0.12)] backdrop-blur sm:gap-3" data-save-bar>
    <span className="hidden h-2 w-2 shrink-0 rounded-full bg-[#c58a12] sm:block" aria-hidden="true"/>
    <span role="status" aria-live="polite" className={`min-w-0 flex-1 truncate text-sm ${showProblems && problem ? "text-red-700" : "text-[#3f3c39]"}`} title={statusText}>{statusText}</span>
    <button type="button" onClick={discard} disabled={saving} className={`${ui.pill} ${ui.outlined}`}>Discard</button>
    <button type="submit" form="collection-form" disabled={!dirty || saving} className={`${ui.pill} ${ui.primary} px-5`}>{saving ? "Saving…" : "Save"}</button>
  </div>;
  const showSaveBar = dirty || isNew;

  // ── Header: image, title and the two chips ──
  const imageTile = <div className="relative shrink-0">
    <button type="button" onClick={() => form.coverImage ? togglePanel("image") : fileInput.current?.click()} disabled={uploading}
      onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onImageDrop}
      aria-label={form.coverImage ? "Collection image: replace or remove" : "Add image"} aria-haspopup={form.coverImage ? "dialog" : undefined} aria-expanded={form.coverImage ? panel === "image" : undefined}
      className={`relative flex h-[88px] min-h-0 w-[88px] items-center justify-center overflow-hidden rounded-2xl border bg-white transition sm:h-[150px] sm:w-[150px] ${form.coverImage ? "border-[#e3e0dc]" : "border-dashed border-[#d4d0cc] hover:border-[#236339] hover:bg-[#fbfaf7]"} ${dragging ? "border-[#236339] ring-2 ring-[#236339]/25" : ""} ${ui.focusRing}`}>
      {form.coverImage
        ? <img src={form.coverImage} alt="" className="h-full w-full object-cover"/>
        : <span className="flex flex-col items-center gap-1.5 text-[13px] text-[#5f5a55]"><Icon name="image" className="h-5 w-5"/>Add image</span>}
      {uploading ? <span className="absolute inset-0 flex items-center justify-center bg-white/85 text-xs font-medium text-[#253e2b]" role="status">Uploading…</span> : null}
    </button>
    <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void upload(file); }} className="sr-only" tabIndex={-1} aria-hidden="true"/>
    <Popover open={panel === "image"} onClose={() => setPanel(null)} label="Collection image" widthClass="sm:w-[280px]">
      <div className="grid gap-1">
        <MenuRow selected={false} onSelect={() => { setPanel(null); fileInput.current?.click(); }} title="Replace image"/>
        <MenuRow selected={false} onSelect={() => { setPanel(null); set("coverImage", ""); }} title="Remove image"/>
      </div>
      <p className="mt-2 border-t border-[#efebe5] px-1 pt-2 text-xs leading-5 text-[#737373]">Upload {sizeLabel(COLLECTION_IMAGE_SIZE.width, COLLECTION_IMAGE_SIZE.height)}, JPG, PNG or WebP. Shown when the collection&rsquo;s link is shared, and in this admin. The collection page shows no banner.</p>
    </Popover>
  </div>;

  const chip = `${ui.pill} ${ui.quiet} min-h-8 px-3 text-[13px]`;
  const header = <div className="flex items-start gap-4 sm:gap-6">
    {imageTile}
    <div className="min-w-0 flex-1 sm:pt-2">
      <label htmlFor={ids.title} className="text-[13px] text-[#6b6661]">Collection title</label>
      <TitleField id={ids.title} value={form.name} onChange={changeTitle} invalid={showProblems && Boolean(titleProblem)} describedBy={showProblems && titleProblem ? ids.titleProblem : undefined}/>
      {showProblems && titleProblem ? <p id={ids.titleProblem} className="mt-1 text-xs text-red-700">{titleProblem}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {isBuiltIn
          ? <span className={`${chip} cursor-default hover:bg-[#f3efe9]`} title="The site's own pages are always visible on the storefront"><Icon name="eye" className="h-4 w-4"/>Online Store</span>
          : <div className="relative">
            <button type="button" onClick={() => togglePanel("visibility")} aria-expanded={panel === "visibility"} aria-haspopup="dialog" className={`${chip} ${form.hidden ? "!bg-red-50 !text-red-700" : ""}`}><Icon name={form.hidden ? "eyeOff" : "eye"} className="h-4 w-4"/>{form.hidden ? "Hidden" : "Online Store"}</button>
            <Popover open={panel === "visibility"} onClose={() => setPanel(null)} label="Visibility">
              <Switch checked={!form.hidden} onChange={next => set("hidden", !next)}>Visible on the storefront</Switch>
              <p className={ui.hint}>{form.hidden ? "Hidden: the collection's address answers “Page not found”, search engines are told to leave it out, and it is not in the header menu. Its products stay in it." : "Shoppers can open the collection's page, and search engines can list it."}</p>
            </Popover>
          </div>}
        <div className="relative">
          <button type="button" onClick={() => togglePanel("menu")} aria-expanded={panel === "menu"} aria-haspopup="dialog" className={chip}><Icon name="menu" className="h-4 w-4"/>{form.homepage ? "In header menu" : "Not in header menu"}</button>
          <Popover open={panel === "menu"} onClose={() => setPanel(null)} label="Header menu" widthClass="sm:w-[320px]">
            <Switch checked={form.homepage} onChange={next => set("homepage", next)}>Show in the header menu</Switch>
            <p className={ui.hint}>Lists the collection under &ldquo;Collections&rdquo; in the menu that opens from the site header. Its place among the others is set on the Collections list.</p>
            {form.homepage ? <div className="mt-3 border-t border-[#efebe5] pt-3">
              <label htmlFor={ids.mega} className={ui.label}>Featured mega-menu tile</label>
              <select id={ids.mega} value={memberIds.has(form.megaProductId) ? form.megaProductId : ""} onChange={event => set("megaProductId", event.target.value)} className={`${ui.field} mt-1.5`}>
                <option value="">No featured tile</option>
                {megaOptions.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
              <p className={ui.hint}>One of this collection&rsquo;s products, shown with its photo at the side of the menu. The menu shows one tile: that of the first collection in the menu order that has one.</p>
            </div> : null}
          </Popover>
        </div>
        {isBuiltIn ? <StatusPill tone="gold">Built-in page</StatusPill> : null}
      </div>
      {!saved ? <p className="mt-2 text-xs text-[#737373]">{isBuiltIn ? "Shown as the site has it today. Nothing is saved until you save." : data.duplicateOf ? `A copy of ${data.duplicateOf.title}. Not saved yet.` : "Not saved yet."}</p> : null}
    </div>
  </div>;

  // ── Right column: how products are chosen ──
  const modeLabel = isBuiltIn ? "Built-in rule" : form.automatic ? "Automatic" : "Manual";
  const productsChooser = <div className="grid gap-3">
    <div className="relative flex items-center">
      {isBuiltIn
        ? <span className={`${chip} cursor-default bg-white shadow-sm ring-1 ring-[#e3e0dc] hover:bg-white`} title="This page chooses its products by a rule that is part of the site"><Icon name="tag" className="h-4 w-4"/>{modeLabel}</span>
        : <button type="button" onClick={() => togglePanel("mode")} aria-expanded={panel === "mode"} aria-haspopup="dialog" aria-label={`How products are chosen: ${modeLabel}`} className={`${chip} bg-white shadow-sm ring-1 ring-[#e3e0dc] hover:bg-[#faf8f5]`}><Icon name="tag" className="h-4 w-4"/>{modeLabel}<Icon name="updown" className="h-4 w-4 text-[#8a857f]"/></button>}
      <Popover open={panel === "mode"} onClose={() => setPanel(null)} label="How products are chosen" widthClass="sm:w-[320px]">
        <div className="grid gap-1">
          <MenuRow selected={!form.automatic} onSelect={() => chooseMode(false)} title="Manual" text="You pick the products one by one."/>
          <MenuRow selected={form.automatic} onSelect={() => chooseMode(true)} title="Automatic" text="Products that match your conditions join by themselves, including ones added later."/>
        </div>
      </Popover>
    </div>

    <div className={`${ui.card} ${ui.cardPad}`} data-products-chooser>
      {builtIn ? <>
        <h2 className={ui.cardHeading}>Products</h2>
        <p className="mt-2 text-sm leading-6 text-[#253e2b]">This is one of the site&rsquo;s own pages. It chooses its products by itself:</p>
        <p className="mt-2 rounded-xl bg-[#f6f3ee] p-3 text-sm leading-6 text-[#253e2b]" data-built-in-rule>{builtIn.sentence}</p>
        <p className={ui.hint}>The rule is part of the site and is not changed here. The list shows what it selects now.</p>
      </> : form.automatic ? <>
        <div className="flex items-center justify-between gap-3">
          <h2 className={ui.cardHeading} id={ids.match}>Products must match</h2>
          <span className="inline-flex min-h-7 items-center gap-1 rounded-full bg-[#f3efe9] px-2.5 text-xs font-medium tabular-nums text-[#253e2b]" title={`${members.length} ${members.length === 1 ? "product matches" : "products match"} now`} aria-label={`${members.length} ${members.length === 1 ? "product matches" : "products match"}`} data-match-count={members.length}><Icon name="sync" className="h-3.5 w-3.5"/>{members.length}</span>
        </div>
        <div role="group" aria-labelledby={ids.match} className="mt-2 grid grid-cols-2 rounded-full bg-[#f3efe9] p-0.5">
          {(["all", "any"] as const).map(match => <button key={match} type="button" aria-pressed={form.match === match} onClick={() => set("match", match)} className={`min-h-8 rounded-full px-3 text-[13px] font-medium transition ${form.match === match ? "bg-white text-[#253e2b] shadow-sm" : "text-[#6b6661] hover:text-[#253e2b]"} ${ui.focusRing} ${ui.touch}`}>{match === "all" ? "all conditions" : "any condition"}</button>)}
        </div>
        <ol className="mt-3 grid gap-2.5" aria-label="Conditions">
          {form.conditions.map((condition, index) => {
            const definition = ruleField(condition.field) ?? ruleFields[0];
            const number = index + 1;
            return <li key={index} className="rounded-xl border border-[#ebe6df] bg-[#fcfbf9] p-2.5">
              <div className="flex items-center justify-between gap-2 pl-1"><span className="text-xs font-medium text-[#737373]">Condition {number}</span>
                <button type="button" onClick={() => set("conditions", form.conditions.filter((_, position) => position !== index))} disabled={form.conditions.length === 1} aria-label={`Remove condition ${number}`} title="Remove condition" className={`${ui.icon} h-7 min-h-7 w-7 hover:bg-red-50 hover:text-red-700`}><Icon name="close" className="h-4 w-4"/></button>
              </div>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                <select aria-label={`Condition ${number}: field`} value={definition.id} onChange={event => changeCondition(index, { field: event.target.value })} className={ui.field}>{ruleFields.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select>
                <select aria-label={`Condition ${number}: relation`} value={condition.relation} onChange={event => changeCondition(index, { relation: event.target.value })} className={ui.field}>{definition.relations.map(relation => <option key={relation.id} value={relation.id}>{relation.label}</option>)}</select>
                {definition.input === "detail"
                  ? <select aria-label={`Condition ${number}: value`} value={condition.value} onChange={event => changeCondition(index, { value: event.target.value })} className={ui.field}><option value="">{data.detailOptions.length ? "Choose a detail" : "No product details yet"}</option>{[...new Set(data.detailOptions.map(option => option.group))].map(group => <optgroup key={group} label={group}>{data.detailOptions.filter(option => option.group === group).map(option => <option key={option.value} value={option.value}>{option.label.slice(group.length + 2)}</option>)}</optgroup>)}</select>
                  : definition.input === "choice"
                  ? <select aria-label={`Condition ${number}: value`} value={condition.value} onChange={event => changeCondition(index, { value: event.target.value })} className={ui.field}>{definition.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                  : <input aria-label={`Condition ${number}: value`} value={condition.value} onChange={event => changeCondition(index, { value: event.target.value })} {...(definition.input === "number" ? { type: "number", min: 0, step: "any", inputMode: "decimal" as const, placeholder: "0" } : { type: "text", maxLength: COLLECTION_LIMITS.conditionText, placeholder: definition.id === "setting" ? "Solitaire" : "Text to look for", list: definition.id === "setting" ? ids.settings : undefined })} className={ui.field}/>}
              </div>
            </li>;
          })}
        </ol>
        <datalist id={ids.settings}>{data.settings.map(setting => <option key={setting} value={setting}/>)}</datalist>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" disabled={form.conditions.length >= COLLECTION_LIMITS.conditions} onClick={() => set("conditions", [...form.conditions, defaultCondition()])} className={`${ui.pill} ${ui.outlined}`}><Icon name="plus" className="h-4 w-4"/>Add condition</button>
          <span className="text-xs text-[#737373]">{form.conditions.length} of {COLLECTION_LIMITS.conditions}</span>
        </div>
        {conditionsProblem ? <p className="mt-3 text-xs text-red-700" role="alert">{conditionsProblem}</p> : null}
        {!baseline.automatic && baseline.productIds.length ? <p className="mt-3 rounded-xl border border-[#ecd9a6] bg-[#fdf7e6] p-3 text-xs leading-5 text-[#6b5210]" role="note">The hand-picked list of {baseline.productIds.length} {baseline.productIds.length === 1 ? "product" : "products"} will be replaced by the products these conditions select when the collection is saved.</p> : null}
        <p className={ui.hint}>Capital letters and spaces at the ends make no difference. Draft products that match are members too, and join the page when they are published.</p>
      </> : <>
        <label htmlFor={ids.search} className={ui.cardHeading}>Add products</label>
        <input id={ids.search} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name or SKU" autoComplete="off" enterKeyHint="search" onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} className={`${ui.field} mt-2`}/>
        {search.trim() ? found.length ? <ul className="mt-2 divide-y divide-[#f0ece6] rounded-xl border border-[#ebe6df]" aria-label="Products found">
          {found.map(product => <SearchResult key={product.id} product={product} onAdd={() => set("productIds", [...form.productIds, product.id])}/>)}
        </ul> : <p className="mt-2 text-xs text-[#737373]">No other product has &ldquo;{search.trim()}&rdquo; in its name or SKU.</p> : <p className={ui.hint}>Type part of a name or a SKU, then add the products you want.</p>}
      </>}
    </div>
  </div>;

  const pageTop = <div className={`${ui.card} ${ui.cardPad}`}>
    <h2 className={ui.cardHeading}>Top of the collection page</h2>
    <label htmlFor={ids.eyebrow} className={`${ui.label} mt-3`}>Small line above the title</label>
    <input id={ids.eyebrow} value={form.eyebrow} maxLength={COLLECTION_LIMITS.eyebrow} onChange={event => set("eyebrow", event.target.value)} placeholder={builtIn?.eyebrow ?? "A GEMOIRE collection"} aria-describedby={ids.eyebrowCount} className={`${ui.field} mt-1.5`}/>
    <p id={ids.eyebrowCount} className={ui.hint}>{form.eyebrow.length} of {COLLECTION_LIMITS.eyebrow}. The short line in small capitals over the title. Left empty, the page shows &ldquo;{builtIn?.eyebrow ?? "A GEMOIRE collection"}&rdquo;.</p>
    <label htmlFor={ids.intro} className={`${ui.label} mt-4`}>Intro line</label>
    <textarea id={ids.intro} value={form.description} maxLength={COLLECTION_LIMITS.intro} rows={3} onChange={event => set("description", event.target.value.replace(/[\r\n]+/g, " "))} placeholder="One sentence about the collection" aria-describedby={ids.introCount} className={`${ui.field} mt-1.5 resize-none`}/>
    <p id={ids.introCount} className={ui.hint}>{form.description.length} of {COLLECTION_LIMITS.intro}. One plain sentence under the title at the top of the collection page. Left empty, the page shows no line there.</p>
  </div>;

  // ── Search engine listing ──
  const seo = <section aria-labelledby={`${ids.seoFields}-heading`} className="grid gap-3">
    <div className="flex items-center justify-between gap-3">
      <h2 id={`${ids.seoFields}-heading`} className={ui.sectionHeading}>Search engine listing</h2>
      <button type="button" onClick={() => setSeoOpen(open => !open)} aria-expanded={seoOpen} aria-controls={ids.seoFields} className={`${ui.pill} ${seoOpen ? ui.quiet : ui.outlined}`}>{seoOpen ? <><Icon name="check" className="h-4 w-4"/>Done</> : <><Icon name="pencil" className="h-4 w-4"/>Edit</>}</button>
    </div>
    <div className="flex min-w-0 gap-4 rounded-2xl bg-[#f3efe9] p-4 sm:p-5" role="group" aria-label="Preview of the search result" data-seo-preview>
      <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-[#b8b2aa] sm:h-[100px] sm:w-[100px]" aria-hidden="true">{form.coverImage ? <img src={form.coverImage} alt="" className="h-full w-full object-cover"/> : <Icon name="image" className="h-5 w-5"/>}</span>
      <div className="min-w-0 flex-1 sm:pt-1">
        <p className="break-all text-[13px] text-[#5e5a56]">{siteHost}/collections/{cleanHandle || "…"}</p>
        <p className="mt-1 break-words text-base font-semibold leading-6 text-[#232323] sm:text-[17px]">{titleText(pageTitle || "Collection title")}</p>
        {pageDescription ? <p className="mt-1 line-clamp-3 break-words text-sm leading-5 text-[#5e5a56]">{pageDescription}</p> : <p className="mt-1 text-sm leading-5 text-[#8a857f]">Add an intro line or a meta description to say what the collection holds.</p>}
      </div>
    </div>
    {seoOpen ? <div id={ids.seoFields} className={`${ui.card} ${ui.cardPad} grid gap-4`}>
      <div>
        <label htmlFor={ids.seoTitle} className={ui.label}>Page title</label>
        <input id={ids.seoTitle} value={form.seoTitle} maxLength={COLLECTION_LIMITS.seoTitleStored} onChange={event => set("seoTitle", event.target.value)} placeholder={form.name.trim() || "The collection's title"} aria-describedby={`${ids.seoTitle}-count`} className={`${ui.field} mt-1.5`}/>
        <Counter id={`${ids.seoTitle}-count`} length={form.seoTitle.length} limit={COLLECTION_LIMITS.seoTitle}/>
      </div>
      <div>
        <label htmlFor={ids.seoDescription} className={ui.label}>Meta description</label>
        <textarea id={ids.seoDescription} value={form.seoDescription} rows={3} maxLength={COLLECTION_LIMITS.seoDescriptionStored} onChange={event => set("seoDescription", event.target.value)} placeholder={form.description.trim() || "Add a description for search results"} aria-describedby={`${ids.seoDescription}-count`} className={`${ui.field} mt-1.5 resize-y`}/>
        <Counter id={`${ids.seoDescription}-count`} length={form.seoDescription.length} limit={COLLECTION_LIMITS.seoDescription}/>
      </div>
      <div>
        <label htmlFor={ids.handle} className={ui.label}>URL handle</label>
        <div className={`mt-1.5 flex min-w-0 flex-col overflow-hidden rounded-[10px] border bg-white sm:flex-row sm:items-stretch ${isBuiltIn ? "border-[#e3e0dc]" : "border-[#d4d0cc] focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20"} ${handleProblem && (showProblems || handleEdited) && form.slug ? "!border-red-300" : ""}`}>
          <span className="break-all bg-[#f6f3ee] px-3 py-2 text-sm text-[#6b6661] sm:flex sm:items-center sm:py-0">{siteHost}/collections/</span>
          <input id={ids.handle} value={form.slug} onChange={event => changeHandle(event.currentTarget)} onBlur={() => { if (!isBuiltIn && form.slug !== cleanHandle) set("slug", cleanHandle); }} maxLength={COLLECTION_LIMITS.handle} readOnly={isBuiltIn} aria-invalid={Boolean(handleProblem) && (showProblems || handleEdited)} aria-describedby={`${ids.handle}-hint`} spellCheck={false} autoCapitalize="none" autoCorrect="off" placeholder="radiant-cut-engagement-rings"
            className={`min-h-11 min-w-0 flex-1 px-3 py-2 text-base text-[#232323] outline-none placeholder:text-[#a09c97] lg:min-h-10 lg:text-sm ${isBuiltIn ? "cursor-not-allowed bg-[#faf8f5] text-[#6b6661]" : "bg-white"}`}/>
        </div>
        <p id={`${ids.handle}-hint`} className={ui.hint}>{isBuiltIn ? "The address of one of the site's own pages cannot be changed." : "The last part of the collection's address: lower-case letters, digits and hyphens. Left empty, the listing uses the collection's title for the page title and the intro line for the description."}</p>
        {handleProblem && (showProblems || handleEdited) && form.slug ? <p className="mt-1 text-xs text-red-700">{handleProblem}</p> : null}
        {handleChanged ? <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl border border-[#ecd9a6] bg-[#fdf7e6] p-3 text-sm text-[#253e2b]">
          <input type="checkbox" checked={redirectOld} onChange={event => setRedirectOld(event.target.checked)} className="mt-0.5 h-4 min-h-0 w-4 shrink-0 accent-[#236339]"/>
          <span><strong className="block font-medium">Redirect the old address to the new one</strong><span className="break-all text-xs leading-5 text-[#5f5a55]">/collections/{record.slug} → /collections/{cleanHandle || "…"}. Links and search results that still point at the old address keep working.</span></span>
        </label> : null}
      </div>
    </div> : null}
  </section>;

  const items = <section aria-labelledby={ids.items} className="grid gap-3">
    <h2 id={ids.items} className={ui.sectionHeading}>Collection items <span className="ml-1 font-normal text-[#8a857f]" data-member-count={members.length}>{members.length}</span></h2>
    <CollectionItems
      members={members}
      removable={!isBuiltIn && !form.automatic}
      featured={isBuiltIn ? "given" : "site-order"}
      onRemove={id => set("productIds", form.productIds.filter(productId => productId !== id))}
      emptyText={isBuiltIn ? "The rule selects no product at the moment." : form.automatic ? conditionsProblem ? "Complete the conditions to see the products they select." : "No product matches these conditions yet." : "No products yet. Search for products to add them."}
      hint={`${isBuiltIn ? "Chosen by the page's own rule." : form.automatic ? "Chosen by the conditions, and they follow them as you change them." : "Chosen by hand."} Draft and archived products are not shown on the site.`}
    />
  </section>;

  return <section className="mx-auto w-full max-w-[1360px] pb-16 font-sans" aria-label={`Collection: ${titleShown}`}>
    <div className={showSaveBar ? "sticky top-16 z-20" : ""}>{showSaveBar ? saveBar : topBar}</div>

    <form id="collection-form" onSubmit={event => { event.preventDefault(); void save(); }} noValidate
      className="mt-5 grid grid-cols-1 gap-6 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[auto_auto_auto_auto_1fr] lg:gap-x-8 xl:grid-cols-[minmax(0,1fr)_340px] 2xl:gap-x-12">
      <div className="min-w-0 lg:col-start-1 lg:row-start-1">{header}</div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-2">
        <DescriptionEditor key={resets} value={form.about} onChange={value => set("about", value)} label="Description" placeholder="Add a collection description" limit={COLLECTION_LIMITS.about}
          hint={<>Shown in the &ldquo;About {form.name.trim() || "this collection"}&rdquo; section at the bottom of the collection page, under the products. Left empty, the page shows no About section.</>}/>
      </div>
      {/* The right column. On a phone it follows the description, in reading order. */}
      <div className="grid min-w-0 content-start gap-6 lg:col-start-2 lg:[grid-row:1/-1]">
        {productsChooser}
        {pageTop}
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-3">{items}</div>
      <div className="min-w-0 lg:col-start-1 lg:row-start-4">{seo}</div>
    </form>
  </section>;
}

