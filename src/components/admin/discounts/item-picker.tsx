"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Icon, Sheet, fieldClass, iconButton, primaryButton, quietButton, touch } from "./discount-ui";

// Shopify's "Search collections" field and Browse button. Both open a dialog with a search and a list of check boxes;
// typing in the field opens it with what was typed. The chosen items are listed under the field, each with a remove
// button. Items are named by a key: a product's id, a collection's ref key, a customer's id.

export type PickerItem = { key: string; title: string; sub: string; image?: string; badge?: string };

export function ItemPicker({ id, noun, items, chosen, onChange, error, errorId, withImages = true }: {
  id: string; noun: { one: string; many: string }; items: PickerItem[]; chosen: string[]; onChange: (keys: string[]) => void;
  error?: string; errorId?: string; withImages?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);
  const byKey = useMemo(() => new Map(items.map(item => [item.key, item])), [items]);
  const rows = chosen.map(key => byKey.get(key)).filter((item): item is PickerItem => Boolean(item));
  const openWith = (query: string) => { setTyped(query); setOpen(true); };
  return <div className="min-w-0">
    <div className="mt-2 flex min-w-0 gap-2">
      <label htmlFor={id} className="sr-only">Search {noun.many}</label>
      <div className="relative min-w-0 flex-1">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#6d6a66]"><Icon name="search" className="h-4 w-4"/></span>
        <input ref={fieldRef} id={id} type="text" autoComplete="off" value="" placeholder={`Search ${noun.many}`} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined}
          onChange={event => openWith(event.target.value)} onKeyDown={event => { if (event.key === "Enter" || event.key === "ArrowDown") { event.preventDefault(); openWith(""); } }}
          className={`${fieldClass} mt-0 pl-9`}/>
      </div>
      <button type="button" className={quietButton} onClick={() => openWith("")}>Browse</button>
    </div>
    {rows.length ? <ul className="mt-2 divide-y divide-[#f1eee9] rounded-[10px] border border-[#eeeae5]" aria-label={`Chosen ${noun.many}`}>
      {rows.map(item => <li key={item.key} className="flex min-w-0 items-center gap-3 px-3 py-2">
        {withImages ? <Thumb src={item.image}/> : null}
        <span className="min-w-0 flex-1"><span className="block break-words text-sm text-[#1f2b22]">{item.title}</span><span className="block text-xs text-[#6d6a66]">{item.sub}</span></span>
        {item.badge ? <span className="rounded-full bg-[#f8eed6] px-2 py-0.5 text-[11px] text-[#7a5a12]">{item.badge}</span> : null}
        <button type="button" className={iconButton} aria-label={`Remove ${item.title}`} onClick={() => onChange(chosen.filter(key => key !== item.key))}><Icon name="close" className="h-4 w-4"/></button>
      </li>)}
    </ul> : null}
    {open ? <PickerDialog noun={noun} items={items} chosen={chosen} initialQuery={typed} withImages={withImages} onClose={() => setOpen(false)} onAdd={keys => { onChange(keys); setOpen(false); }}/> : null}
  </div>;
}

function Thumb({ src }: { src?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="h-10 w-10 shrink-0 rounded-md border border-[#eeeae5] object-cover"/> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#eeeae5] bg-[#f7f6f4] text-[#9a958f]"><Icon name="tag" className="h-4 w-4"/></span>;
}

function PickerDialog({ noun, items, chosen, initialQuery, withImages, onClose, onAdd }: { noun: { one: string; many: string }; items: PickerItem[]; chosen: string[]; initialQuery: string; withImages: boolean; onClose: () => void; onAdd: (keys: string[]) => void }) {
  const [query, setQuery] = useState(initialQuery);
  const [picked, setPicked] = useState<string[]>(chosen);
  const searchId = useId();
  const words = query.trim().toLowerCase();
  const shown = words ? items.filter(item => `${item.title} ${item.sub}`.toLowerCase().includes(words)) : items;
  const toggle = (key: string) => setPicked(current => current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
  return <Sheet title={`Add ${noun.many}`} onClose={onClose} wide footer={<>
    <button type="button" className={quietButton} onClick={onClose}>Cancel</button>
    <button type="button" className={primaryButton} onClick={() => onAdd(picked)}>Add{picked.length ? ` (${picked.length})` : ""}</button>
  </>}>
    <div className="px-5 pb-2">
      <label htmlFor={searchId} className="sr-only">Search {noun.many}</label>
      <input id={searchId} type="search" data-autofocus autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${noun.many}`} className={`${fieldClass} mt-0`}/>
    </div>
    {shown.length ? <ul className="m-0 list-none px-2 pb-2" aria-label={noun.many}>
      {shown.map(item => <li key={item.key}>
        <label className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-1.5 hover:bg-[#f7f6f4] ${touch}`}>
          <input type="checkbox" checked={picked.includes(item.key)} onChange={() => toggle(item.key)} className="h-4 min-h-0 w-4 shrink-0 accent-[#236339]"/>
          {withImages ? <Thumb src={item.image}/> : null}
          <span className="min-w-0 flex-1"><span className="block break-words text-sm text-[#1f2b22]">{item.title}</span><span className="block text-xs text-[#6d6a66]">{item.sub}</span></span>
          {item.badge ? <span className="rounded-full bg-[#f8eed6] px-2 py-0.5 text-[11px] text-[#7a5a12]">{item.badge}</span> : null}
        </label>
      </li>)}
    </ul> : <p className="px-5 py-8 text-center text-sm text-[#6d6a66]">No {noun.many} match “{query.trim()}”.</p>}
  </Sheet>;
}
