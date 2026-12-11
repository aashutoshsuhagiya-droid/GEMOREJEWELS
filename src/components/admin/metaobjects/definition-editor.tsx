"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import type { DefinitionEditorData } from "@/lib/metaobject-admin";
import { FIELD_TYPES, META_LIMITS, blankDefinitionFields, checkDefinition, typeFromName, type DefinitionErrors, type MetaDefinition, type MetaField, type MetaFieldType } from "@/lib/metaobjects";
import { useAdminToast } from "../toast";
import { useLeaveGuard } from "../purchase-orders/purchase-ui";
import { FieldError, Sheet } from "../discounts/discount-ui";
import { SaveBar, WhitePage, sp, touch } from "../menus/menu-ui";
import { Breadcrumb, MetaIcon, postJson, useBarTop, useSaveShortcut } from "./meta-ui";

// Admin → Metaobjects → Add definition / Edit definition: the list's name, its type (its handle, fixed once saved),
// a description, its fields (name, type, required), the field that names an entry, and whether the product page shows
// it. A field holding values keeps its type.

type Draft = { name: string; type: string; typeEdited: boolean; description: string; fields: Array<MetaField & { keyEdited: boolean; saved: boolean }>; displayKey: string; storefront: boolean };
const draftFrom = (definition: MetaDefinition | null): Draft => definition
  ? { name: definition.name, type: definition.type, typeEdited: true, description: definition.description, fields: definition.fields.map(field => ({ ...field, keyEdited: true, saved: true })), displayKey: definition.displayKey, storefront: definition.storefront }
  : { name: "", type: "", typeEdited: false, description: "", fields: blankDefinitionFields().map(field => ({ ...field, keyEdited: true, saved: false })), displayKey: "name", storefront: true };

export function DefinitionEditor({ data }: { data: DefinitionEditorData }) {
  const router = useRouter();
  const { notify } = useAdminToast();
  const ids = useId();
  const barTop = useBarTop();
  const [stored, setStored] = useState(data.definition);
  const [saved, setSaved] = useState(() => draftFrom(data.definition));
  const [draft, setDraft] = useState(saved);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<DefinitionErrors>({});
  const [state, setState] = useState<"idle" | "saving" | string>("idle");
  const [confirming, setConfirming] = useState<null | "discard" | "delete">(null);
  const leaving = useRef(false);

  const type = stored ? stored.type : draft.typeEdited ? draft.type : typeFromName(draft.name);
  const input = useMemo(() => ({ name: draft.name, type, description: draft.description, displayKey: draft.displayKey, storefront: draft.storefront, fields: draft.fields.map(field => ({ name: field.name, key: field.keyEdited ? field.key : typeFromName(field.name), type: field.type, required: field.required })) }), [draft, type]);
  const check = useMemo(() => checkDefinition(input, { id: stored?.id ?? "new", stored: stored ?? undefined, now: new Date().toISOString(), takenTypes: new Set(data.takenTypes), hasEntries: data.entries > 0 }), [input, stored, data.takenTypes, data.entries]);
  const errors: DefinitionErrors = attempted ? { ...(check.errors ?? {}), ...serverErrors } : serverErrors;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useLeaveGuard(dirty && !leaving.current, "Leave this definition? Your changes have not been saved.");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft(current => ({ ...current, [key]: value })); setServerErrors({}); };
  const setField = (index: number, patch: Partial<Draft["fields"][number]>) => setDraft(current => ({ ...current, fields: current.fields.map((field, at) => at === index ? { ...field, ...patch } : field) }));

  const save = useCallback(async () => {
    if (state === "saving") return;
    setAttempted(true);
    if (check.errors) { setState(`${Object.keys(check.errors).length === 1 ? "1 field needs" : `${Object.keys(check.errors).length} fields need`} attention.`); return; }
    setState("saving");
    const { ok, data: answer } = await postJson<{ definition: MetaDefinition }>(stored ? `/api/admin/metaobjects/definitions/${stored.id}` : "/api/admin/metaobjects/definitions", stored ? { action: "save", value: input, seenEditedAt: stored.editedAt } : { value: input });
    if (!ok || !answer?.definition) { const message = answer?.error ?? "The definition could not be saved."; if (answer?.errors) setServerErrors(answer.errors); setState(message); notify(message, "error"); return; }
    notify(`${answer.definition.name} saved.`);
    setState("idle"); setAttempted(false);
    if (!stored) { leaving.current = true; setSaved(draft); router.replace(`/admin/metaobjects/${answer.definition.id}`); router.refresh(); return; }
    const next = draftFrom(answer.definition);
    setStored(answer.definition); setSaved(next); setDraft(next);
    router.refresh();
  }, [state, check.errors, stored, input, draft, notify, router]);
  useSaveShortcut(useCallback(() => { void save(); }, [save]));

  async function remove() {
    if (!stored) return;
    setConfirming(null);
    const { ok, data: answer } = await postJson<{ deleted: number }>(`/api/admin/metaobjects/definitions/${stored.id}`, { action: "delete" });
    if (!ok) { notify(answer?.error ?? "The definition could not be deleted.", "error"); return; }
    leaving.current = true; setSaved(draft);
    notify(`${stored.name} deleted.`);
    router.push("/admin/metaobjects"); router.refresh();
  }

  const showBar = !stored ? dirty : dirty || state !== "idle";
  const singleLine = draft.fields.filter(field => field.type === "single_line_text");
  const back = stored ? `/admin/metaobjects/${stored.id}` : "/admin/metaobjects";

  return <div data-shopify-page className="pb-16 text-[#303030]">
    <WhitePage/>
    {showBar ? <SaveBar top={barTop} text={state === "saving" ? "Saving…" : state !== "idle" ? state : "Unsaved changes"} saving={state === "saving"} onSave={() => void save()} onDiscard={() => { if (!stored && !dirty) { router.push("/admin/metaobjects"); return; } setConfirming("discard"); }}/> : null}
    <Breadcrumb href={back} label={stored ? stored.name : "Metaobjects"}/>
    <div className="mx-auto mt-4 max-w-[980px]">
      <h1 className="m-0 font-[family-name:inherit] text-[26px] font-semibold leading-tight tracking-normal sm:text-[30px]">{stored ? `Edit ${stored.name}` : "Add definition"}</h1>
      <div className="mt-5 grid gap-6">
        <div className={`${sp.card} grid gap-4 p-4 sm:p-5`}>
          <div>
            <label htmlFor={`${ids}-name`} className={sp.label}>Name</label>
            <input id={`${ids}-name`} value={draft.name} onChange={event => set("name", event.target.value)} placeholder="e.g., Ring design" autoComplete="off" className={sp.field} aria-invalid={errors.name ? true : undefined}/>
            <FieldError id={`${ids}-name-error`} message={errors.name}/>
          </div>
          <div>
            <label htmlFor={`${ids}-type`} className={sp.label}>Type</label>
            <input id={`${ids}-type`} value={type} disabled={Boolean(stored)} onChange={event => setDraft(current => ({ ...current, type: event.target.value.toLowerCase(), typeEdited: true }))} spellCheck={false} className={`${sp.field} font-mono`} aria-invalid={errors.type ? true : undefined}/>
            <span className={sp.hint}>{stored ? "The type can't change after the definition is saved." : "Made from the name. Lowercase letters, numbers and underscores."}</span>
            <FieldError id={`${ids}-type-error`} message={errors.type}/>
          </div>
          <div>
            <label htmlFor={`${ids}-description`} className={sp.label}>Description</label>
            <input id={`${ids}-description`} value={draft.description} onChange={event => set("description", event.target.value)} placeholder="What the list is for" className={sp.field}/>
            <FieldError id={`${ids}-description-error`} message={errors.description}/>
          </div>
        </div>

        <section aria-labelledby={`${ids}-fields`}>
          <h2 id={`${ids}-fields`} className="m-0 mb-3 px-1 font-[family-name:inherit] text-[17px] font-semibold tracking-normal">Fields</h2>
          <div className={`${sp.card} p-4 sm:p-5`}>
            <ol className="m-0 grid list-none gap-3 p-0">{draft.fields.map((field, index) => {
              const fieldKey = field.keyEdited ? field.key : typeFromName(field.name);
              return <li key={index} className="grid min-w-0 gap-3 rounded-xl border border-[#e3e3e3] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
                <div className="min-w-0">
                  <label htmlFor={`${ids}-field-${index}-name`} className={sp.label}>Field name</label>
                  <input id={`${ids}-field-${index}-name`} value={field.name} onChange={event => setField(index, { name: event.target.value })} placeholder="e.g., Name" className={sp.field} aria-invalid={errors[`field.${index}.name`] ? true : undefined}/>
                  <span className={`${sp.hint} font-mono`}>{fieldKey || "key"}</span>
                  <FieldError id={`${ids}-field-${index}-name-error`} message={errors[`field.${index}.name`] ?? errors[`field.${index}.key`]}/>
                </div>
                <div className="min-w-0">
                  <label htmlFor={`${ids}-field-${index}-type`} className={sp.label}>Type</label>
                  <select id={`${ids}-field-${index}-type`} value={field.type} onChange={event => setField(index, { type: event.target.value as MetaFieldType })} className={sp.field} aria-invalid={errors[`field.${index}.type`] ? true : undefined}>
                    {FIELD_TYPES.map(entry => <option key={entry.type} value={entry.type}>{entry.label}</option>)}
                  </select>
                  <label className={`mt-2 flex items-center gap-2 text-sm ${touch}`}><input type="checkbox" checked={field.required} onChange={event => setField(index, { required: event.target.checked })} className="h-4 min-h-0 w-4 accent-[#303030]"/>Required</label>
                  <FieldError id={`${ids}-field-${index}-type-error`} message={errors[`field.${index}.type`]}/>
                </div>
                <div className="flex gap-1 sm:pt-6">
                  <button type="button" onClick={() => setDraft(current => { const fields = [...current.fields]; [fields[index - 1], fields[index]] = [fields[index], fields[index - 1]]; return { ...current, fields }; })} disabled={index === 0} aria-label={`Move ${field.name || "field"} up`} className={sp.icon}><MetaIcon name="up" className="h-4 w-4"/></button>
                  <button type="button" onClick={() => setDraft(current => { const fields = [...current.fields]; [fields[index + 1], fields[index]] = [fields[index], fields[index + 1]]; return { ...current, fields }; })} disabled={index === draft.fields.length - 1} aria-label={`Move ${field.name || "field"} down`} className={sp.icon}><MetaIcon name="down" className="h-4 w-4"/></button>
                  <button type="button" onClick={() => setDraft(current => ({ ...current, fields: current.fields.filter((_, at) => at !== index) }))} disabled={draft.fields.length === 1} aria-label={`Remove ${field.name || "field"}`} className={sp.icon}><MetaIcon name="trash" className="h-4 w-4"/></button>
                </div>
              </li>;
            })}</ol>
            <button type="button" onClick={() => setDraft(current => ({ ...current, fields: [...current.fields, { key: "", name: "", type: "single_line_text", required: false, keyEdited: false, saved: false }] }))} disabled={draft.fields.length >= META_LIMITS.fields}
              className={`mt-3 flex min-h-12 w-full items-center gap-2.5 rounded-xl border border-[#e3e3e3] px-4 text-left text-sm font-semibold hover:bg-[#f7f7f7] disabled:opacity-50 ${sp.ring} ${touch}`}><span className="text-[#005bd3]"><MetaIcon name="plus" className="h-5 w-5"/></span>Add field</button>
            <FieldError id={`${ids}-fields-error`} message={errors.fields}/>
            {stored && data.entries ? <p className={sp.hint}>Removing a field removes its values from the {data.entries} {data.entries === 1 ? "entry" : "entries"} when you save.</p> : null}
          </div>
        </section>

        <div className={`${sp.card} grid gap-4 p-4 sm:p-5`}>
          <div>
            <label htmlFor={`${ids}-display`} className={sp.label}>Display name</label>
            <select id={`${ids}-display`} value={draft.displayKey} onChange={event => set("displayKey", event.target.value)} className={`${sp.field} sm:max-w-sm`}>
              {singleLine.map(field => { const key = field.keyEdited ? field.key : typeFromName(field.name); return <option key={key || field.name} value={key}>{field.name || "Untitled field"}</option>; })}
            </select>
            <span className={sp.hint}>The single line text field that names each entry, as in &quot;Ring design: Halo&quot;.</span>
            <FieldError id={`${ids}-display-error`} message={errors.displayKey}/>
          </div>
          <label className={`flex items-start gap-2.5 text-sm ${touch}`}>
            <input type="checkbox" checked={draft.storefront} onChange={event => set("storefront", event.target.checked)} className="mt-0.5 h-4 min-h-0 w-4 accent-[#303030]"/>
            <span><span className="font-medium">Show on product pages</span><span className="block text-[13px] text-[#616161]">A product&apos;s active entries are listed under its specifications.</span></span>
          </label>
        </div>

        {stored ? <div className="flex flex-wrap items-center gap-3 border-t border-[#e3e3e3] pt-5">
          <button type="button" className={sp.danger} onClick={() => setConfirming("delete")}>Delete definition</button>
          <Link href={`/admin/metaobjects/${stored.id}`} className={sp.link}>View its {data.entries} {data.entries === 1 ? "entry" : "entries"}</Link>
        </div> : null}
      </div>
    </div>
    {confirming === "discard" ? <Sheet title="Discard all unsaved changes?" onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Keep editing</button>
      <button type="button" className={sp.danger} onClick={() => { setConfirming(null); if (!stored) { leaving.current = true; setSaved(draft); router.push("/admin/metaobjects"); return; } setDraft(saved); setAttempted(false); setServerErrors({}); setState("idle"); }}>Discard changes</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">{stored ? "The definition goes back to how it was last saved." : "This definition will not be created."}</p></Sheet> : null}
    {confirming === "delete" && stored ? <Sheet title={`Delete ${stored.name}?`} onClose={() => setConfirming(null)} footer={<>
      <button type="button" className={sp.secondary} onClick={() => setConfirming(null)}>Cancel</button>
      <button type="button" className={sp.danger} onClick={() => void remove()}>Delete definition</button>
    </>}><p className="m-0 px-5 pb-4 text-sm text-[#4a4a4a]">The definition and its {data.entries} {data.entries === 1 ? "entry are" : "entries are"} deleted. A definition whose entries are used on products or in collections can&apos;t be deleted.</p></Sheet> : null}
  </div>;
}
