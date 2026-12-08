"use client";

import type { ReactNode } from "react";

// The pieces of the product page that make it look like Shopify's "Add product": white cards with a small bold
// title, chip rows and switches. The storefront CSS gives every admin button, input and select a 48px minimum height
// and styles every h2 in its serif (globals.css), so each control sets its own size and each title its own font.

export const pageCard = "min-w-0 rounded-xl border border-[#e3e0dc] bg-white p-4 shadow-[0_1px_0_rgba(26,26,26,0.07)] sm:p-5";
export const cardTitleClass = "m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#1f2b22]";
export const inputClass = "mt-1 block min-h-10 w-full min-w-0 rounded-lg border border-[#cfcac4] bg-white px-3 py-2 text-sm text-[#232323] outline-none placeholder:text-[#9a958f] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20 disabled:bg-[#f6f4f1] disabled:text-[#737373] aria-[invalid=true]:border-[#b42318]";
export const labelText = "block min-w-0 text-[13px] font-medium text-[#303030]";
export const hintText = "mt-1 block text-xs font-normal leading-5 text-[#6d6a66]";
export const quietButton = "inline-flex min-h-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#d4d0cc] bg-white px-3 text-xs font-medium text-[#303030] shadow-[0_1px_0_rgba(0,0,0,0.05)] hover:bg-[#f7f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-40";
export const chipClass = "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#f1f0ee] px-2.5 text-[13px] text-[#4a4a4a]";

export function Card({ id, title, action, children, className = "" }: { id?: string; title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section aria-labelledby={id && title ? `${id}-title` : undefined} className={`${pageCard} ${className}`} data-card={id}>
    {title ? <div className="mb-3 flex min-h-7 items-center justify-between gap-3"><h2 id={id ? `${id}-title` : undefined} className={cardTitleClass}>{title}</h2>{action}</div> : null}
    {children}
  </section>;
}

// A checkbox drawn as Shopify's on/off switch. It stays a real checkbox (role="switch"), so a keyboard and a screen
// reader treat it as one.
export function Switch({ checked, onChange, label, hint, disabled = false }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return <label className={`flex items-start justify-between gap-4 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
    <span className="min-w-0"><span className="block text-[13px] font-medium text-[#303030]">{label}</span>{hint ? <span className={hintText}>{hint}</span> : null}</span>
    <span className="relative mt-0.5 inline-flex shrink-0">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="peer absolute inset-0 h-5 min-h-0 w-9 cursor-pointer opacity-0"/>
      <span aria-hidden="true" className="h-5 w-9 rounded-full bg-[#cfcac4] transition peer-checked:bg-[#1f2b22] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#236339]"/>
      <span aria-hidden="true" className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4"/>
    </span>
  </label>;
}

// A count under a field, worded like Shopify's: "12 of 60 characters used".
export function CharactersUsed({ value, limit }: { value: string; limit: number }) {
  const used = [...value].length;
  return <span className={`mt-1 block text-xs ${used > limit ? "text-[#b42318]" : "text-[#6d6a66]"}`}>{used} of {limit} characters used</span>;
}
