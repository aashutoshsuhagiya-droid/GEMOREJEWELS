"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { META_LIMITS, entryLabel, type MetaDefinition, type MetaEntry, type ProductMetaobjects } from "@/lib/metaobjects";
import { Card, chipClass, hintText, inputClass, labelText } from "../product-editor-ui";

// The product editor's "Product details" card: for each list of Admin → Metaobjects, the entries this product has
// (chips), and a choice to add another. What is chosen is saved with the product; the server keeps only entries that
// exist. Lists shown on product pages appear under the product's specifications.

export function ProductMetaobjectsCard({ value, onChange }: { value: ProductMetaobjects; onChange: (next: ProductMetaobjects) => void }) {
  const ids = useId();
  const [lists, setLists] = useState<{ definitions: MetaDefinition[]; entries: MetaEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/admin/metaobjects", { credentials: "same-origin" }).then(response => response.ok ? response.json() : Promise.reject(new Error()))
      .then((data: { definitions: MetaDefinition[]; entries: MetaEntry[] }) => { if (live) setLists(data); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  const set = (definitionId: string, ids: string[]) => {
    const next = { ...value };
    if (ids.length) next[definitionId] = ids; else delete next[definitionId];
    onChange(next);
  };

  return <Card id="product-details" title="Product details" action={<Link href="/admin/metaobjects" className="text-xs font-medium text-[#236339] underline-offset-2 hover:underline">Manage lists</Link>}>
    {failed ? <p role="alert" className="m-0 text-sm text-red-700">The lists could not load. Reload the page to choose product details.</p>
      : !lists ? <p className="m-0 text-sm text-[#6d6a66]">Loading the lists…</p>
      : !lists.definitions.length ? <p className="m-0 text-sm text-[#6d6a66]">No lists yet. <Link href="/admin/metaobjects/definitions/new" className="text-[#236339] underline">Add one in Metaobjects</Link>, such as Ring design.</p>
      : <div className="grid gap-4 sm:grid-cols-2">{lists.definitions.map(definition => {
        const own = lists.entries.filter(entry => entry.definitionId === definition.id);
        const chosen = (value[definition.id] ?? []).map(id => own.find(entry => entry.id === id)).filter((entry): entry is MetaEntry => Boolean(entry));
        const left = own.filter(entry => !chosen.some(item => item.id === entry.id)).sort((a, b) => entryLabel(a, definition).localeCompare(entryLabel(b, definition), "en", { sensitivity: "base" }));
        const selectId = `${ids}-${definition.id}`;
        return <div key={definition.id} className="min-w-0">
          <label htmlFor={selectId} className={labelText}>{definition.name}</label>
          <select id={selectId} value="" disabled={!left.length || chosen.length >= META_LIMITS.perProduct} onChange={event => { if (event.target.value) set(definition.id, [...chosen.map(entry => entry.id), event.target.value]); }} className={`${inputClass} text-base lg:text-sm [@media(pointer:coarse)]:min-h-[44px]`}>
            <option value="">{left.length ? `Add ${definition.name.toLowerCase()}…` : own.length ? "All are chosen" : "No entries yet"}</option>
            {left.map(entry => <option key={entry.id} value={entry.id}>{entryLabel(entry, definition)}{entry.status === "draft" ? " (draft)" : ""}</option>)}
          </select>
          {chosen.length ? <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0" aria-label={`${definition.name} chosen`}>{chosen.map(entry => <li key={entry.id} className={`${chipClass} pr-0.5`}>
            {entryLabel(entry, definition)}{entry.status === "draft" ? <span className="text-[11px] text-[#8a857f]">draft</span> : null}
            <button type="button" onClick={() => set(definition.id, chosen.filter(item => item.id !== entry.id).map(item => item.id))} aria-label={`Remove ${entryLabel(entry, definition)}`} className="inline-flex h-6 min-h-6 w-6 items-center justify-center rounded-md text-[#4a4a4a] hover:bg-[#e3e0dc] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11">×</button>
          </li>)}</ul> : null}
          <span className={hintText}>{definition.storefront ? "Shown on the product page." : "Admin only."}</span>
        </div>;
      })}</div>}
  </Card>;
}
