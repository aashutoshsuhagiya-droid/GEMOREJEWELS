"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import type { EntriesData, EntryEditorData } from "@/lib/metaobject-admin";
import { checkEntry, entryHandleFrom, entryLabel, type EntryErrors, type MetaEntry, type MetaField, type MetaValue } from "@/lib/metaobjects";
import { FILE_UPLOAD_SIZE } from "@/lib/files";
import { useAdminToast } from "../toast";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import { FieldError, Sheet, useMounted } from "../discounts/discount-ui";
import { IMAGE_ACCEPT, previewSrc, uploadImage } from "../image-upload";
import { SaveBar, WhitePage, sp, touch } from "../menus/menu-ui";
import { Breadcrumb, MetaIcon, StatusBadge, postJson, useBarTop, useSaveShortcut } from "./meta-ui";

// A definition's entries (Admin → Metaobjects → Ring design), and one entry's page: its fields by type, its status
// (a draft is not shown on the storefront) and handle, and where it is used. A used entry can't be deleted.

export function EntriesList({ data }: { data: EntriesData }) {
  const router = useRouter();
  const mounted = useMounted();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => { const words = query.trim().toLowerCase(); return data.entries.filter(entry => !words || `${entry.label} ${entry.handle}`.toLowerCase().includes(words)).sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base", numeric: true })); }, [data.entries, query]);
  const { definition } = data;
  return <div data-shopify-page className="mx-auto max-w-[1600px] pb-10 text-[#303030]">
    <WhitePage/>
    <Breadcrumb href="/admin/metaobjects" label="Metaobjects"/>
    <div className="mb-4 mt-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="m-0 font-[family-name:inherit] text-[22px] font-semibold tracking-normal">{definition.name}</h1>
        <p className="m-0 mt-0.5 text-[13px] text-[#616161]">{definition.description || definition.type} · {definition.storefront ? "Shown on product pages" : "Admin only"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/metaobjects/definitions/${definition.id}`} className={sp.secondary}>Edit definition</Link>
        <Link href={`/admin/metaobjects/${definition.id}/new`} className={sp.primary}>Add entry</Link>
      </div>
    </div>
    <label className="mb-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#e3e3e3] bg-white pl-3 pr-1.5 shadow-[0_1px_0_rgba(0,0,0,0.05)] focus-within:border-[#303030]">
      <span className="text-[#616161]"><MetaIcon name="search" className="h-4 w-4"/></span><span className="sr-only">Search entries</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${definition.name.toLowerCase()} entries`} className={`block min-h-10 w-full min-w-0 border-0 bg-transparent px-1 text-base outline-none placeholder:text-[#616161] lg:text-sm ${touch}`}/>
    </label>
    {shown.length ? <>
      <table className="hidden w-full table-fixed border-separate border-spacing-0 text-left text-sm md:table" aria-label={`${definition.name} entries`}>
        <thead><tr className="text-[13px] text-[#616161]">
          <th scope="col" className="rounded-l-lg bg-[#f7f7f7] px-4 py-2 font-medium">{definition.fields.find(field => field.key === definition.displayKey)?.name ?? "Name"}</th>
          <th scope="col" className="w-[120px] bg-[#f7f7f7] px-3 py-2 font-medium">Status</th>
          <th scope="col" className="w-[220px] bg-[#f7f7f7] px-3 py-2 font-medium">Used on</th>
          <th scope="col" className="w-[160px] rounded-r-lg bg-[#f7f7f7] px-4 py-2 font-medium">Updated</th>
        </tr></thead>
        <tbody>{shown.map(entry => <tr key={entry.id} className="cursor-pointer hover:bg-[#f7f7f7]" onClick={event => { if (!(event.target as Element).closest("a")) router.push(`/admin/metaobjects/${definition.id}/${entry.id}`); }}>
          <td className="border-b border-[#ebebeb] px-4 py-2.5"><Link href={`/admin/metaobjects/${definition.id}/${entry.id}`} className={`font-medium hover:underline ${sp.ring}`}>{entry.label}</Link><span className="block text-xs text-[#616161]">{entry.handle}</span></td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5"><StatusBadge status={entry.status}/></td>
          <td className="border-b border-[#ebebeb] px-3 py-2.5 text-[#616161]">{[entry.products ? `${entry.products} ${entry.products === 1 ? "product" : "products"}` : "", entry.collections ? `${entry.collections} ${entry.collections === 1 ? "collection" : "collections"}` : ""].filter(Boolean).join(", ") || "—"}</td>
          <td className="border-b border-[#ebebeb] px-4 py-2.5 text-[#616161]">{mounted ? new Date(entry.editedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""}</td>
        </tr>)}</tbody>
      </table>
      <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e3e3e3] bg-white p-0 md:hidden" aria-label={`${definition.name} entries`}>{shown.map(entry => <li key={entry.id} className="border-b border-[#ebebeb] last:border-b-0">
        <Link href={`/admin/metaobjects/${definition.id}/${entry.id}`} className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-[#f7f7f7] ${sp.ring} focus-visible:-outline-offset-2`}>
          <span className="min-w-0"><span className="block truncate font-medium">{entry.label}</span><span className="block text-xs text-[#616161]">{entry.products} {entry.products === 1 ? "product" : "products"}</span></span><StatusBadge status={entry.status}/>
        </Link>
      </li>)}</ul>
    </> : <div className="py-16 text-center"><p className="m-0 text-xl font-semibold">{data.entries.length ? "No entries found" : `No ${definition.name.toLowerCase()} entries yet`}</p><p className="m-0 mt-2 text-sm text-[#616161]">{data.entries.length ? "Try another search." : "Add an entry, then choose it on a product."}</p></div>}
  </div>;
}

type Draft = { values: Record<string, string | boolean>; status: "active" | "draft"; handle: string; handleEdited: boolean };
const draftFrom = (entry: MetaEntry | null, fields: MetaField[]): Draft => ({
  values: Object.fromEntries(fields.map(field => [field.key, field.type === "boolean" ? entry?.values[field.key] === true : entry?.values[field.key] === undefined ? "" : String(entry.values[field.key])])),
  status: entry?.status ?? "active", handle: entry?.handle ?? "", handleEdited: Boolean(entry),
});

export function EntryEditor({ data }: { data: EntryEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const ids = useId();
  const barTop = useBarTop();
  const { definition } = data;
  const [stored, setStored] = useState(data.entry);
  const [saved, setSaved] = useState(() => draftFrom(data.entry, definition.fields));
  const [draft, setDraft] = useState(saved);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<EntryErrors>({});
  const [state, setState] = useState<"idle" | "saving" | string>("idle");
  const [confirming, setConfirming] = useState<null | "discard" | "delete">(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const leaving = useRef(false);

  const label = typeof draft.values[definition.displayKey] === "string" ? String(draft.values[definition.displayKey]) : "";
  const handle = draft.handleEdited ? draft.handle : entryHandleFrom(label);
  const input = useMemo(() => ({ values: draft.values as Record<string, MetaValue>, status: draft.status, handle }), [draft, handle]);
  const check = useMemo(() => checkEntry(input, definition, { id: stored?.id ?? "new", stored: stored ?? undefined, now: new Date().toISOString(), takenHandles: new Set(data.takenHandles) }), [input, definition, stored, data.takenHandles]);
  const errors: EntryErrors = attempted ? { ...(check.errors ?? {}), ...serverErrors } : serverErrors;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useLeaveGuard(dirty && !leaving.current, "Leave this entry? Your changes have not been saved.");
  const setValue = (key: string, value: string | boolean) => { setDraft(current => ({ ...current, values: { ...current.values, [key]: value } })); setServerErrors({}); };
  const used = data.use.products.length + data.use.collections.length;

  const save = useCallback(async () => {
    if (state === "saving") return;
    setAttempted(true);
    if (check.errors) { setState(`${Object.keys(check.errors).length === 1 ? "1 field needs" : `${Object.keys(check.errors).length} fields need`} attention.`); return; }
    setState("saving");
    const { ok, data: answer } = await postJson<{ entry: MetaEntry }>(stored ? `/api/admin/metaobjects/entries/${stored.id}` : `/api/admin/metaobjects/definitions/${definition.id}/entries`, stored ? { action: "save", value: input, seenEditedAt: stored.editedAt } : { value: input });
    if (!ok || !answer?.entry) { const message = answer?.error ?? "The entry could not be saved."; if (answer?.errors) setServerErrors(answer.errors); setState(message); notify(message, "error"); return; }
    notify(`${entryLabel(answer.entry, definition)} saved.`);
    setState("idle"); setAttempted(false);
    if (!stored) { leaving.current = true; setSaved(draft); router.replace(`/admin/metaobjects/${definition.id}/${answer.entry.id}`); router.refresh(); return; }
    const next = draftFrom(answer.entry, definition.fields);
    setStored(answer.entry); setSaved(next); setDraft(next);
    router.refresh();
  }, [state, check.errors, stored, input, definition, draft, notify, router]);
  useSaveShortcut(useCallback(() => { void save(); }, [save]));

  async function remove() {
    if (!stored) return;
    setConfirming(null);
    const { ok, data: answer } = await postJson<{ deleted: boolean }>(`/api/admin/metaobjects/entries/${stored.id}`, { action: "delete" });
    if (!ok) { notify(answer?.error ?? "The entry could not be deleted.", "error"); return; }
    leaving.current = true; setSaved(draft);
    notify(`${entryLabel(stored, definition)} deleted.`);
    router.push(`/admin/metaobjects/${definition.id}`); router.refresh();
  }

  async function upload(key: string, file: File | undefined) {
    if (!file) return;
    setUploading(key);
    try { setValue(key, (await uploadImage(file, FILE_UPLOAD_SIZE, { folderId: null })).src); }
    catch (error) { notify(error instanceof Error ? error.message : "That image could not be uploaded.", "error"); }
    finally { setUploading(null); }
  }

  const control = (field: MetaField) => {
    const id = `${ids}-${field.key}`;
    const value = draft.values[field.key];
    const invalid = errors[field.key] ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};
    const fieldLabel = <label htmlFor={id} className={sp.label}>{field.name}{field.required ? <span className="text-[#8e1f0b]"> *</span> : null}</label>;
    let input;
    if (field.type === "boolean") return <label key={field.key} className={`flex items-center gap-2.5 text-sm ${touch}`}><input id={id} type="checkbox" checked={value === true} onChange={event => setValue(field.key, event.target.checked)} className="h-4 min-h-0 w-4 accent-[#303030]"/>{field.name}</label>;
    if (field.type === "multi_line_text") input = <textarea id={id} value={String(value ?? "")} onChange={event => setValue(field.key, event.target.value)} rows={4} className={`${sp.field} resize-y`} {...invalid}/>;
    else if (field.type === "color") input = <div className="mt-1 flex items-center gap-2"><input type="color" value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : "#c5a880"} onChange={event => setValue(field.key, event.target.value)} aria-label={`${field.name} swatch`} className={`h-9 w-12 shrink-0 cursor-pointer rounded-lg border border-[#d4d4d4] bg-white p-1 ${touch}`}/><input id={id} value={String(value ?? "")} onChange={event => setValue(field.key, event.target.value)} placeholder="#c5a880" spellCheck={false} className={`${sp.field} mt-0 font-mono`} {...invalid}/></div>;
    else if (field.type === "image") input = <div className="mt-1 flex flex-wrap items-center gap-3">
      {value ? <img src={previewSrc(String(value), 160)} alt="" className="h-16 w-16 rounded-lg border border-[#e3e3e3] object-cover"/> : null}
      <label className={`${sp.secondary} cursor-pointer ${uploading === field.key ? "opacity-50" : ""}`}>{uploading === field.key ? "Uploading…" : value ? "Change image" : "Upload image"}<input id={id} type="file" accept={IMAGE_ACCEPT} className="sr-only" onChange={event => { void upload(field.key, event.target.files?.[0]); event.target.value = ""; }}/></label>
      {value ? <button type="button" onClick={() => setValue(field.key, "")} className={sp.link}>Remove</button> : null}
    </div>;
    else input = <input id={id} value={String(value ?? "")} onChange={event => setValue(field.key, event.target.value)} inputMode={field.type === "number" ? "decimal" : field.type === "url" ? "url" : undefined} placeholder={field.type === "url" ? "https://… or /collections/…" : undefined} className={sp.field} {...invalid}/>;
    return <div key={field.key} className="min-w-0">{fieldLabel}{input}<FieldError id={`${id}-error`} message={errors[field.key]}/></div>;
  };

  return <div data-shopify-page className="pb-16 text-[#303030]">
    <WhitePage/>
    {dirty || state !== "idle" ? <SaveBar top={barTop} text={state === "saving" ? "Saving…" : state !== "idle" ? state : "Unsaved changes"} saving={state === "saving"} onSave={() => void save()} onDiscard={() => setConfirming("discard")}/> : null}
    <Breadcrumb href={`/admin/metaobjects/${definition.id}`} label={definition.name}/>
    <div className="mx-auto mt-4 max-w-[1360px]">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="m-0 min-w-0 break-words font-[family-name:inherit] text-[26px] font-semibold leading-tight tracking-normal sm:text-[30px]">{stored ? entryLabel(stored, definition) : `Add ${definition.name.toLowerCase()}`}</h1>
        {stored ? <StatusBadge status={stored.status}/> : null}
      </div>
      <div className="mt-5 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(280px,350px)] lg:gap-x-[60px]">
        <div className="grid min-w-0 content-start gap-6">
          <div className={`${sp.card} grid gap-4 p-4 sm:p-5`}>{definition.fields.map(control)}</div>
          {stored ? <div className="flex flex-wrap items-center gap-3 border-t border-[#e3e3e3] pt-5">
            <button type="button" className={sp.danger} disabled={used > 0} title={used ? "Remove it from the products and collections that use it first." : undefined} onClick={() => setConfirming("delete")}>Delete entry</button>
            {used ? <span className="text-[13px] text-[#616161]">An entry in use can&apos;t be deleted. Set it to Draft to hide it from the storefront.</span> : null}
          </div> : null}
        </div>
        <aside className="grid min-w-0 content-start" aria-label="Entry settings">
          <section className="border-b border-[#ebebeb] pb-5">
            <label htmlFor={`${ids}-status`} className="m-0 text-sm font-semibold">Status</label>
            <select id={`${ids}-status`} value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value as Draft["status"] }))} className={sp.field}>
              <option value="active">Active</option><option value="draft">Draft</option>
            </select>
            <span className={sp.hint}>A draft entry stays on its products but isn&apos;t shown on the storefront.</span>
          </section>
          <section className="border-b border-[#ebebeb] py-5">
            <label htmlFor={`${ids}-handle`} className="m-0 text-sm font-semibold">Handle</label>
            <input id={`${ids}-handle`} value={handle} onChange={event => setDraft(current => ({ ...current, handle: event.target.value.toLowerCase(), handleEdited: true }))} spellCheck={false} className={`${sp.field} font-mono`} aria-invalid={errors.handle ? true : undefined}/>
            <FieldError id={`${ids}-handle-error`} message={errors.handle}/>
          </section>
          <section className="py-5">
            <h2 className="m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal">Used on</h2>
            {used ? <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-sm">
              {data.use.products.map(product => <li key={product.id}><Link href={`/admin/products/${product.slug}`} className={`text-[#005bd3] hover:underline ${sp.ring}`}>{product.name}</Link></li>)}
              {data.use.collections.map(collection => <li key={collection.id}>Collection condition: <Link href={`/admin/collections/${collection.id}`} className={`text-[#005bd3] hover:underline ${sp.ring}`}>{collection.name}</Link></li>)}
            </ul> : <p className="m-0 mt-2 text-sm text-[#616161]">No product or collection uses it yet. Choose it in a product&apos;s Product details.</p>}
          </section>
        </aside>
      </div>
    </div>
    {confirming === "discard" ? <Sheet title="Discard all unsaved changes?" onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Keep editing</button>
      <button type="button" className={sp.danger} onClick={() => { setConfirming(null); if (!stored) { leaving.current = true; setSaved(draft); router.push(`/admin/metaobjects/${definition.id}`); return; } setDraft(saved); setAttempted(false); setServerErrors({}); setState("idle"); }}>Discard changes</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">{stored ? "The entry goes back to how it was last saved." : "This entry will not be created."}</p></Sheet> : null}
    {confirming === "delete" && stored ? <Sheet title={`Delete ${entryLabel(stored, definition)}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => void remove()}>Delete entry</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">This can&apos;t be undone.</p></Sheet> : null}
  </div>;
}
