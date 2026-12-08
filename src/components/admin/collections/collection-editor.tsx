"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import type { Collection, CollectionCondition, CollectionRule } from "@/shared/admin-types";
import type { CollectionEditorData, EditorProduct } from "@/lib/collection-admin";
import { COLLECTION_LIMITS, collectionHandleError, defaultCondition, defaultConditionValue, handleFromTitle, matchesRule, ruleError, ruleField, ruleFields } from "@/lib/collection-rules";
import { COLLECTION_IMAGE_SIZE, sizeLabel } from "@/lib/site-images";
import { AdminButton, AdminCard, StatusPill } from "../catalog/admin-ui";
import { RichTextField } from "../connected-product-editor";
import { IMAGE_ACCEPT, previewSrc, uploadImage } from "../image-upload";
import { useAdminToast } from "../toast";

// Admin → Collections → one collection, laid out like the Shopify page the client knows: a main column, and beside
// it from 1280px a narrower column for how the products are chosen. One Save button saves everything.
// The server checks every field again (the collection rules in src/lib/admin-repository.ts); the checks here only
// save a round trip.

type Form = {
  name: string; eyebrow: string; coverImage: string; description: string; about: string;
  automatic: boolean; productIds: string[]; match: CollectionRule["match"]; conditions: CollectionCondition[];
  homepage: boolean; megaProductId: string;
  seoTitle: string; seoDescription: string; slug: string; hidden: boolean;
};

const field = "mt-1 w-full rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm text-[#232323] outline-none placeholder:text-[#a09c97] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20";
const label = "block text-xs font-medium text-[#253e2b]";
const hint = "mt-1 text-[11px] leading-4 text-[#737373]";
const heading = "font-serif text-2xl text-[#253e2b]";
const card = "min-w-0 p-4 sm:p-5";
// Written out, because the shared AdminButton's "forest" utilities are not in the Tailwind theme.
const primaryButton = "inline-flex min-h-10 items-center justify-center rounded-full bg-[#236339] px-6 text-xs font-medium text-white transition hover:bg-[#1b5730] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-40";
const UNSAVED = "You have unsaved changes. Leave this page without saving them?";

function formFrom(collection: Collection, about: string, seo: { title: string; description: string }): Form {
  return {
    name: collection.name, eyebrow: collection.eyebrow ?? "", coverImage: collection.coverImage, description: collection.description, about,
    automatic: Boolean(collection.rule), productIds: collection.rule ? [] : collection.productIds, match: collection.rule?.match ?? "all", conditions: collection.rule?.conditions ?? [defaultCondition()],
    homepage: collection.homepage, megaProductId: collection.megaProductId ?? "",
    seoTitle: seo.title, seoDescription: seo.description, slug: collection.slug, hidden: collection.hidden === true,
  };
}

// Long copy as it is sent: tabs and other characters the page cannot show are taken out, and line breaks are written one way.
const cleanCopy = (text: string) => text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "");

function Switch({ checked, onChange, children }: { checked: boolean; onChange: (next: boolean) => void; children: ReactNode }) {
  return <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-10 items-center gap-3 rounded-md text-left text-sm text-[#253e2b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]">
    <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-[#236339]" : "bg-[#d4d0cc]"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`}/></span>
    <span>{children}</span>
  </button>;
}

// "N of 60 characters used". Amber past the number, and it never blocks saving.
function Counter({ length, limit }: { length: number; limit: number }) {
  return <span className={`font-normal ${length > limit ? "text-[#a15c07]" : "text-[#737373]"}`} data-over={length > limit ? "true" : "false"}>{length} of {limit} characters used</span>;
}

function ProductRow({ product, action }: { product: EditorProduct; action?: ReactNode }) {
  return <li className="flex items-center gap-3 px-3 py-2">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded bg-[#f4efe9]" aria-hidden="true">{product.image ? <img src={previewSrc(product.image, 96)} alt="" loading="lazy" className="h-full w-full object-cover"/> : null}</span>
    <span className="min-w-0 flex-1">
      <strong className="block truncate text-xs font-medium text-[#253e2b]">{product.name}</strong>
      <span className="block truncate font-mono text-[10px] text-[#737373]">{product.sku}</span>
    </span>
    {product.status === "draft" ? <StatusPill tone="gold">Draft</StatusPill> : product.status === "archived" ? <StatusPill tone="neutral">Archived</StatusPill> : null}
    {action}
  </li>;
}

export function CollectionEditor({ data, siteHost }: { data: CollectionEditorData; siteHost: string }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const { products, builtIn } = data;
  const isBuiltIn = Boolean(builtIn);

  // `record` is what is saved now. `baseline` is the form as it was last saved, so "has something changed" is one comparison.
  const [record, setRecord] = useState(data.collection);
  const [saved, setSaved] = useState(data.saved);
  const [aboutSaved, setAboutSaved] = useState(data.aboutSaved);
  const [baseline, setBaseline] = useState(() => formFrom(data.collection, data.about, data.seo));
  const [form, setForm] = useState(baseline);
  const [handleEdited, setHandleEdited] = useState(false);
  const [redirectOld, setRedirectOld] = useState(true);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const leaving = useRef(false);
  const ids = { title: useId(), eyebrow: useId(), intro: useId(), handle: useId(), seoTitle: useId(), seoDescription: useId(), search: useId(), mega: useId(), match: useId(), settings: useId() };

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(current => ({ ...current, [key]: value }));
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const byId = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);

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
  const handleProblem = isBuiltIn ? null : collectionHandleError(form.slug);
  const problem = titleProblem ?? handleProblem ?? conditionsProblem;
  const handleChanged = saved && !isBuiltIn && form.slug !== record.slug;
  const pageTitle = form.seoTitle.trim() || form.name.trim();
  const pageDescription = form.seoDescription.trim() || form.description.trim();

  // Leaving with unsaved changes asks first: closing or reloading the tab, and any link in the admin.
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!leaving.current) { event.preventDefault(); event.returnValue = ""; } };
    const onClick = (event: MouseEvent) => {
      if (leaving.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor || anchor.getAttribute("target") === "_blank" || anchor.hasAttribute("download")) return;
      if (!window.confirm(UNSAVED)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", onClick, true); };
  }, [dirty]);

  function changeTitle(name: string) {
    // On a new collection the handle follows the title until the admin types a handle. A saved one never changes by itself.
    setForm(current => ({ ...current, name, slug: !saved && !isBuiltIn && !handleEdited ? handleFromTitle(name) : current.slug }));
  }

  function changeHandle(value: string) {
    setHandleEdited(true);
    set("slug", value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, COLLECTION_LIMITS.handle));
  }

  function chooseMode(automatic: boolean) {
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

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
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

  async function save() {
    if (saving || !dirty) return;
    if (problem) { setShowProblems(true); notify(problem, "error"); return; }
    setSaving(true);
    try {
      const about = cleanCopy(form.about);
      // A new collection takes its handle as its id. A built-in page's record takes the page's slug.
      const taken = (candidate: string) => !candidate || candidate === "new" || data.takenIds.includes(candidate);
      const id = saved ? record.id : isBuiltIn ? (taken(record.slug) ? `builtin-${record.slug}` : record.slug) : taken(form.slug) ? `${form.slug.slice(0, 70)}-${Math.random().toString(36).slice(2, 6)}` : form.slug;
      const value = {
        id,
        name: form.name.trim(),
        slug: isBuiltIn ? record.slug : form.slug,
        description: form.description.trim(),
        coverImage: form.coverImage,
        productIds: isBuiltIn || form.automatic ? [] : form.productIds,
        homepage: form.homepage,
        homepageOrder: record.homepageOrder,
        megaProductId: form.megaProductId && memberIds.has(form.megaProductId) ? form.megaProductId : undefined,
        revenue30d: record.revenue30d,
        eyebrow: form.eyebrow.trim(),
        // The Description is saved once it has been written here. Until then the page keeps the paragraphs it has in code.
        ...(aboutSaved || form.about !== baseline.about ? { about } : {}),
        hidden: !isBuiltIn && form.hidden,
        ...(form.automatic && !isBuiltIn ? { rule } : {}),
      };
      const seo = { title: form.seoTitle.trim(), description: form.seoDescription.trim() };
      const response = await fetch("/api/admin/collections", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value, seo, redirect: handleChanged && redirectOld, builtIn: isBuiltIn && !saved, create: !saved }),
      });
      const result = await response.json().catch(() => ({})) as Partial<Collection> & { error?: string };
      if (!response.ok || typeof result.id !== "string") throw new Error(result.error || "The collection could not be saved.");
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
  const kindPill = isBuiltIn ? <StatusPill tone="gold">Built-in page</StatusPill> : form.automatic ? <StatusPill tone="blue">Automatic</StatusPill> : <StatusPill>Manual</StatusPill>;
  const megaOptions = members.filter(product => product.status === "active" || product.id === form.megaProductId);

  return <section className="mx-auto max-w-[1180px] pb-4">
    <Link href="/admin/collections" className="inline-flex min-h-9 items-center text-xs text-[#236339] underline underline-offset-2">← All collections</Link>
    <div className="mb-5 mt-1 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#8a6a2b]">Catalog · Collection</p>
        <h1 className="break-words font-serif text-[2rem] leading-[1.1] text-[#253e2b] sm:text-4xl">{titleShown}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2">{kindPill}{!isBuiltIn && record.hidden && saved ? <StatusPill tone="red">Hidden</StatusPill> : null}{!saved ? <span className="text-xs text-[#737373]">{isBuiltIn ? "Shown as the site has it today. Nothing is saved until you save." : "Not saved yet."}</span> : null}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {(saved || isBuiltIn) && !(record.hidden && !isBuiltIn) ? <a href={`/collections/${record.slug}`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center justify-center rounded-full border border-[#d4d0cc] bg-white px-4 text-xs font-medium text-[#253e2b] transition hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]">View on site<span className="sr-only"> (opens in a new tab)</span></a> : null}
        {saved && !isBuiltIn ? <AdminButton tone="danger" disabled={deleting || saving} onClick={() => void remove()}>{deleting ? "Deleting…" : "Delete"}</AdminButton> : null}
      </div>
    </div>

    <form onSubmit={event => { event.preventDefault(); void save(); }} noValidate className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      {/* ── Title and image ── */}
      <AdminCard className={`${card} xl:col-start-1`}>
        <h2 className={heading}>Title and image</h2>
        <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="min-w-0">
            <label htmlFor={ids.title} className={label}>Title <span className="text-red-600" aria-hidden="true">*</span></label>
            <input id={ids.title} value={form.name} onChange={event => changeTitle(event.target.value)} required aria-invalid={showProblems && Boolean(titleProblem)} placeholder="Radiant Cut Diamond Engagement Rings" className={field}/>
            {showProblems && titleProblem ? <p className="mt-1 text-xs text-red-700">{titleProblem}</p> : null}
            <label htmlFor={ids.eyebrow} className={`${label} mt-4`}>Small line above the title <span className="font-normal text-[#737373]">(optional)</span></label>
            <input id={ids.eyebrow} value={form.eyebrow} maxLength={COLLECTION_LIMITS.eyebrow} onChange={event => set("eyebrow", event.target.value)} placeholder={builtIn?.eyebrow ?? "A GEMOIRE collection"} className={field}/>
            <p className={hint}>The short line in small capitals over the title on the collection page. Left empty, the page shows &ldquo;{builtIn?.eyebrow ?? "A GEMOIRE collection"}&rdquo;.</p>
          </div>
          <div className="min-w-0">
            <p className={label} id={`${ids.title}-image`}>Image</p>
            <div className="mt-1 flex aspect-[1200/630] w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-[#d4d0cc] bg-[#faf6ef] text-xs text-[#a09c97]">
              {form.coverImage ? <img src={form.coverImage} alt="The collection's image" className="h-full w-full object-cover"/> : "No image"}
            </div>
            <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} onChange={event => void upload(event)} className="sr-only" tabIndex={-1} aria-hidden="true"/>
            <div className="mt-2 flex flex-wrap gap-2">
              <AdminButton tone="secondary" disabled={uploading} onClick={() => fileInput.current?.click()}>{uploading ? "Uploading…" : form.coverImage ? "Replace image" : "Add image"}</AdminButton>
              {form.coverImage ? <AdminButton tone="quiet" disabled={uploading} onClick={() => set("coverImage", "")}>Remove image</AdminButton> : null}
            </div>
            <p className={hint}><strong className="font-semibold text-[#253e2b]">Upload {sizeLabel(COLLECTION_IMAGE_SIZE.width, COLLECTION_IMAGE_SIZE.height)}</strong>, JPG, PNG or WebP. It is the picture shown when the collection&rsquo;s link is shared, and in this admin. The collection page itself shows no banner.</p>
          </div>
        </div>
      </AdminCard>

      {/* ── Description ── */}
      <AdminCard className={`${card} xl:col-start-1`}>
        <h2 className={heading}>Description</h2>
        <label htmlFor={ids.intro} className={`${label} mt-4 flex items-baseline justify-between gap-3`}><span>Intro line</span><span className="font-normal text-[#737373]">{form.description.length} / {COLLECTION_LIMITS.intro}</span></label>
        <input id={ids.intro} value={form.description} maxLength={COLLECTION_LIMITS.intro} onChange={event => set("description", event.target.value)} placeholder="One sentence about the collection" className={field}/>
        <p className={hint}>One plain sentence, shown under the title at the top of the collection page. Left empty, the page shows no line there.</p>
        <div className="mt-5">
          <RichTextField id="collection-about" label="Description" value={form.about} onChange={value => set("about", value)} rows={10}/>
          <p className={hint}>Shown in the &ldquo;About {form.name.trim() || "this collection"}&rdquo; section at the bottom of the collection page, under the products. A blank line starts a new paragraph. Left empty, the page shows no About section.</p>
        </div>
      </AdminCard>

      {/* ── Products: how they are chosen. Beside the main column from 1280px. ── */}
      <AdminCard className={`${card} h-fit xl:sticky xl:top-20 xl:col-start-2 ${isBuiltIn ? "xl:[grid-row:1_/_span_5]" : "xl:[grid-row:1_/_span_6]"}`}>
        <div data-products-chooser>
          <h2 className={heading}>Products</h2>
          {builtIn ? <>
            <p className="mt-3 text-sm leading-6 text-[#253e2b]">This is one of the site&rsquo;s own pages. It chooses its products by itself:</p>
            <p className="mt-2 rounded-md bg-[#faf6ef] p-3 text-sm leading-6 text-[#253e2b]" data-built-in-rule>{builtIn.sentence}</p>
            <p className={`${hint} mt-3`}>The rule is part of the site and is not changed here. The list shows what it selects now.</p>
          </> : <>
            <fieldset className="mt-3">
              <legend className="sr-only">How products are chosen</legend>
              <div className="grid gap-2">
                {([[false, "Manual", "You pick the products one by one."], [true, "Automatic", "Products that match your conditions join by themselves, including ones added later."]] as const).map(([automatic, name, text]) => <label key={name} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${form.automatic === automatic ? "border-[#236339] bg-[#eef5ef]" : "border-[#d4d0cc]"}`}>
                  <input type="radio" name="collection-mode" checked={form.automatic === automatic} onChange={() => chooseMode(automatic)} className="mt-0.5 h-4 min-h-0 w-4 shrink-0 accent-[#236339]"/>
                  <span><strong className="block text-sm font-medium text-[#253e2b]">{name}</strong><span className="text-xs leading-5 text-[#5f5a55]">{text}</span></span>
                </label>)}
              </div>
            </fieldset>

            {form.automatic ? <div className="mt-4">
              <label htmlFor={ids.match} className={label}>Products must match</label>
              <select id={ids.match} value={form.match} onChange={event => set("match", event.target.value === "any" ? "any" : "all")} className={field}><option value="all">all conditions</option><option value="any">any condition</option></select>
              <ol className="mt-3 grid gap-3" aria-label="Conditions">
                {form.conditions.map((condition, index) => {
                  const definition = ruleField(condition.field) ?? ruleFields[0];
                  const number = index + 1;
                  return <li key={index} className="rounded-md border border-[#e3e0dc] bg-[#fcfbf9] p-3">
                    <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#737373]">Condition {number}</span>
                      <button type="button" onClick={() => set("conditions", form.conditions.filter((_, position) => position !== index))} disabled={form.conditions.length === 1} className="min-h-8 rounded-full px-3 text-xs text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-35">Remove<span className="sr-only"> condition {number}</span></button>
                    </div>
                    <div className="mt-1 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
                      <select aria-label={`Condition ${number}: field`} value={definition.id} onChange={event => changeCondition(index, { field: event.target.value })} className={field}>{ruleFields.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select>
                      <select aria-label={`Condition ${number}: relation`} value={condition.relation} onChange={event => changeCondition(index, { relation: event.target.value })} className={field}>{definition.relations.map(relation => <option key={relation.id} value={relation.id}>{relation.label}</option>)}</select>
                      {definition.input === "choice"
                        ? <select aria-label={`Condition ${number}: value`} value={condition.value} onChange={event => changeCondition(index, { value: event.target.value })} className={`${field} sm:col-span-2 xl:col-span-1`}>{definition.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
                        : <input aria-label={`Condition ${number}: value`} value={condition.value} onChange={event => changeCondition(index, { value: event.target.value })} {...(definition.input === "number" ? { type: "number", min: 0, step: "any", inputMode: "decimal" as const, placeholder: "0" } : { type: "text", maxLength: COLLECTION_LIMITS.conditionText, placeholder: definition.id === "setting" ? "Solitaire" : "Text to look for", list: definition.id === "setting" ? ids.settings : undefined })} className={`${field} sm:col-span-2 xl:col-span-1`}/>}
                    </div>
                  </li>;
                })}
              </ol>
              <datalist id={ids.settings}>{data.settings.map(setting => <option key={setting} value={setting}/>)}</datalist>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <AdminButton tone="secondary" disabled={form.conditions.length >= COLLECTION_LIMITS.conditions} onClick={() => set("conditions", [...form.conditions, defaultCondition()])}>Add condition</AdminButton>
                <span className="text-[11px] text-[#737373]">{form.conditions.length} of {COLLECTION_LIMITS.conditions}</span>
              </div>
              {conditionsProblem ? <p className="mt-3 text-xs text-red-700" role="alert">{conditionsProblem}</p> : null}
              {!baseline.automatic && baseline.productIds.length ? <p className="mt-3 rounded-md border border-[#ecd9a6] bg-[#fdf7e6] p-3 text-xs leading-5 text-[#6b5210]" role="note">The hand-picked list of {baseline.productIds.length} {baseline.productIds.length === 1 ? "product" : "products"} will be replaced by the products these conditions select when the collection is saved.</p> : null}
              <p className={`${hint} mt-3`}>Capital letters and spaces at the ends make no difference. Draft products that match are members too, and join the page when they are published.</p>
            </div> : <div className="mt-4">
              <label htmlFor={ids.search} className={label}>Add products</label>
              <input id={ids.search} type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name or SKU" autoComplete="off" className={field}/>
              {search.trim() ? found.length ? <ul className="mt-2 divide-y divide-[#eeeae5] rounded-md border border-[#e3e0dc]" aria-label="Products found">
                {found.map(product => <ProductRow key={product.id} product={product} action={<button type="button" onClick={() => set("productIds", [...form.productIds, product.id])} className="min-h-8 shrink-0 rounded-full border border-[#d4d0cc] bg-white px-3 text-xs font-medium text-[#253e2b] hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">Add<span className="sr-only"> {product.name}</span></button>}/>)}
              </ul> : <p className="mt-2 text-xs text-[#737373]">No other product has &ldquo;{search.trim()}&rdquo; in its name or SKU.</p> : <p className={hint}>Type part of a name or a SKU, then add the products you want.</p>}
            </div>}
          </>}
        </div>
      </AdminCard>

      {/* ── Products: the list ── */}
      <AdminCard className="min-w-0 overflow-hidden xl:col-start-1">
        <div className="p-4 pb-3 sm:p-5 sm:pb-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className={heading}>{isBuiltIn ? "Products on this page now" : "Products in this collection"}</h2><span className="text-xs text-[#5e5a56]" role="status" data-member-count={members.length}>{members.length} {members.length === 1 ? "product" : "products"}</span></div>
          <p className={hint}>{isBuiltIn ? "Chosen by the page's own rule." : form.automatic ? "Chosen by the conditions. The list follows them as you change them." : "Chosen by hand."} Draft and archived products are not shown on the site.</p>
        </div>
        {members.length ? <ul className="max-h-[520px] divide-y divide-[#eeeae5] overflow-y-auto border-t border-[#eeeae5]" aria-label="Products in this collection" tabIndex={members.length > 9 ? 0 : undefined}>
          {members.map(product => <ProductRow key={product.id} product={product} action={!isBuiltIn && !form.automatic ? <button type="button" onClick={() => set("productIds", form.productIds.filter(id => id !== product.id))} className="min-h-8 shrink-0 rounded-full px-3 text-xs text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700">Remove<span className="sr-only"> {product.name}</span></button> : undefined}/>)}
        </ul> : <p className="border-t border-[#eeeae5] px-5 py-10 text-center text-sm text-[#737373]">{isBuiltIn ? "The rule selects no product at the moment." : form.automatic ? conditionsProblem ? "Complete the conditions to see the products they select." : "No product matches these conditions yet." : "No products yet. Search for products to add them."}</p>}
      </AdminCard>

      {/* ── Header menu ── */}
      <AdminCard className={`${card} xl:col-start-1`}>
        <h2 className={heading}>Header menu</h2>
        <div className="mt-3"><Switch checked={form.homepage} onChange={next => set("homepage", next)}>Show in the header menu</Switch></div>
        <p className={hint}>Lists the collection under &ldquo;Collections&rdquo; in the menu that opens from the site header. Its place among the others is set on the Collections list.</p>
        {form.homepage ? <div className="mt-4">
          <label htmlFor={ids.mega} className={label}>Featured mega-menu tile</label>
          <select id={ids.mega} value={memberIds.has(form.megaProductId) ? form.megaProductId : ""} onChange={event => set("megaProductId", event.target.value)} className={field}>
            <option value="">No featured tile</option>
            {megaOptions.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
          <p className={hint}>One of this collection&rsquo;s products, shown with its photo at the side of the menu. The menu shows one tile: that of the first collection in the menu order that has one.</p>
        </div> : null}
      </AdminCard>

      {/* ── Search engine listing ── */}
      <AdminCard className={`${card} xl:col-start-1`}>
        <h2 className={heading}>Search engine listing</h2>
        <div className="mt-3 rounded-md border border-[#e3e0dc] bg-[#fcfbf9] p-4" aria-label="Preview of the search result" role="group" data-seo-preview>
          <p className="break-all text-xs text-[#5e5a56]">{siteHost}/collections/{form.slug || "…"}</p>
          <p className="mt-1 break-words text-lg leading-6 text-[#1a0dab]">{data.titleTemplate.includes("{page}") ? data.titleTemplate.replaceAll("{page}", pageTitle || "Collection title") : pageTitle || "Collection title"}</p>
          <p className="mt-1 break-words text-sm leading-5 text-[#4d5156]">{pageDescription || "Add an intro line or a meta description to say what the collection holds."}</p>
        </div>
        <label htmlFor={ids.seoTitle} className={`${label} mt-4 flex flex-wrap items-baseline justify-between gap-x-3`}><span>Page title</span><Counter length={form.seoTitle.length} limit={COLLECTION_LIMITS.seoTitle}/></label>
        <input id={ids.seoTitle} value={form.seoTitle} maxLength={COLLECTION_LIMITS.seoTitleStored} onChange={event => set("seoTitle", event.target.value)} placeholder={form.name.trim() || "The collection's title"} className={field}/>
        <p className={hint}>Left empty, the listing uses the collection&rsquo;s title.</p>
        <label htmlFor={ids.seoDescription} className={`${label} mt-4 flex flex-wrap items-baseline justify-between gap-x-3`}><span>Meta description</span><Counter length={form.seoDescription.length} limit={COLLECTION_LIMITS.seoDescription}/></label>
        <textarea id={ids.seoDescription} value={form.seoDescription} rows={3} maxLength={COLLECTION_LIMITS.seoDescriptionStored} onChange={event => set("seoDescription", event.target.value)} placeholder={form.description.trim() || "The collection's intro line"} className={`${field} resize-y`}/>
        <p className={hint}>Left empty, the listing uses the intro line.</p>
        <label htmlFor={ids.handle} className={`${label} mt-4`}>URL handle</label>
        <div className={`mt-1 flex min-w-0 flex-col rounded-md border bg-white sm:flex-row sm:items-stretch ${isBuiltIn ? "border-[#e3e0dc]" : "border-[#d4d0cc] focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20"}`}>
          <span className="break-all rounded-t-md bg-[#f4efe9] px-3 py-2 text-sm text-[#5e5a56] sm:flex sm:items-center sm:rounded-l-md sm:rounded-tr-none">{siteHost}/collections/</span>
          <input id={ids.handle} value={form.slug} onChange={event => changeHandle(event.target.value)} readOnly={isBuiltIn} aria-invalid={Boolean(handleProblem) && (showProblems || handleEdited)} aria-describedby={`${ids.handle}-hint`} spellCheck={false} autoCapitalize="none" placeholder="radiant-cut-engagement-rings" className={`min-w-0 flex-1 rounded-b-md px-3 py-2 text-sm text-[#232323] outline-none placeholder:text-[#a09c97] sm:rounded-r-md sm:rounded-bl-none ${isBuiltIn ? "cursor-not-allowed bg-[#faf6ef] text-[#5e5a56]" : "bg-white"}`}/>
        </div>
        <p id={`${ids.handle}-hint`} className={hint}>{isBuiltIn ? "The address of one of the site's own pages cannot be changed." : "The last part of the collection's address: lower-case letters, digits and hyphens."}</p>
        {handleProblem && (showProblems || handleEdited) && form.slug ? <p className="mt-1 text-xs text-red-700">{handleProblem}</p> : null}
        {handleChanged ? <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-md border border-[#ecd9a6] bg-[#fdf7e6] p-3 text-sm text-[#253e2b]">
          <input type="checkbox" checked={redirectOld} onChange={event => setRedirectOld(event.target.checked)} className="mt-0.5 h-4 min-h-0 w-4 shrink-0 accent-[#236339]"/>
          <span><strong className="block font-medium">Redirect the old address to the new one</strong><span className="break-all text-xs leading-5 text-[#5f5a55]">/collections/{record.slug} → /collections/{form.slug || "…"}. Links and search results that still point at the old address keep working.</span></span>
        </label> : null}
      </AdminCard>

      {/* ── Visibility ── */}
      {isBuiltIn ? null : <AdminCard className={`${card} xl:col-start-1`}>
        <h2 className={heading}>Visibility</h2>
        <div className="mt-3"><Switch checked={!form.hidden} onChange={next => set("hidden", !next)}>Visible on the storefront</Switch></div>
        <p className={hint}>{form.hidden ? "Hidden: the collection's address answers “Page not found”, search engines are told to leave it out, and it is not in the header menu. Its products stay in it." : "Shoppers can open the collection's page, and search engines can list it."}</p>
      </AdminCard>}

      {/* ── Save ── */}
      <div className="sticky bottom-[calc(var(--admin-bottom-bar,0px)+0.75rem)] z-10 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#d4d0cc] bg-white/95 p-3 shadow-lg backdrop-blur xl:col-span-2">
        <span role="status" aria-live="polite" className={`min-w-0 text-xs ${dirty && problem && showProblems ? "text-red-700" : "text-[#737373]"}`}>{saving ? "Saving…" : !dirty ? saved ? "All changes are saved." : isBuiltIn ? "Change something to save this page's own texts." : "Give the collection a title to begin." : showProblems && problem ? problem : "Unsaved changes."}</span>
        <button type="submit" disabled={!dirty || saving} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
      </div>
    </form>
  </section>;
}
