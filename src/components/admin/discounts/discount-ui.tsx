"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { DiscountType } from "@/lib/discounts";
import { useDialogFocus } from "../use-dialog-focus";

// The pieces of Admin → Discounts, shaped like Shopify's: white cards with large rounded corners, headings outside
// the cards, pill buttons and 10px fields, in the admin's own cream and green. The storefront CSS gives every admin
// button, input and select a 48px minimum height and a 15px font (globals.css), so each control sets its own height
// and font size: 16px under 1024px, so Safari on an iPhone does not zoom into a field, and 44px tall on a touch
// screen.

export const touch = "[@media(pointer:coarse)]:min-h-[44px]";
export const cardClass = "min-w-0 rounded-xl border border-[#e6e1db] bg-white p-4 shadow-[0_1px_0_rgba(26,26,26,0.06)] sm:rounded-2xl sm:p-5";
export const sectionTitle = "m-0 font-[family-name:inherit] text-[17px] font-medium leading-6 tracking-normal text-[#1f2b22]";
export const labelClass = "block min-w-0 text-[13px] font-medium text-[#303030] lg:text-sm";
export const hintClass = "mt-1 block text-xs leading-5 text-[#6d6a66]";
export const errorClass = "mt-1 block text-xs leading-5 text-[#b42318]";
export const fieldClass = `mt-1 block min-h-10 w-full min-w-0 rounded-[10px] border border-[#cfcac4] bg-white px-3 py-2 text-base text-[#232323] outline-none placeholder:text-[#9a958f] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20 disabled:bg-[#f6f4f1] disabled:text-[#737373] aria-[invalid=true]:border-[#b42318] lg:text-sm ${touch}`;
export const primaryButton = `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#236339] px-4 text-sm font-medium text-white hover:bg-[#1b4f2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-45 ${touch}`;
export const quietButton = `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#d4d0cc] bg-white px-4 text-sm font-medium text-[#303030] hover:bg-[#f7f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-45 ${touch}`;
export const dangerButton = `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-red-200 bg-white px-4 text-sm font-medium text-[#b42318] hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318] disabled:cursor-not-allowed disabled:opacity-45 ${touch}`;
export const linkButton = `inline-flex min-h-8 items-center rounded px-1 text-sm font-medium text-[#236339] underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339] ${touch}`;
export const iconButton = `inline-flex h-9 min-h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#4a4a4a] hover:bg-[#f1f0ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-40 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`;

// True once the page runs in the browser. Dates are shown in the browser's time zone and language, which the server
// does not know (on Vercel it runs in UTC), so what shows them renders after this, or React finds two different texts.
export function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

// ── Icons ──

type IconName = "tag" | "order" | "truck" | "back" | "close" | "chevron" | "plus" | "plus-circle" | "search" | "export" | "discount" | "trash" | "minus";
const paths: Record<IconName, ReactNode> = {
  tag: <><path d="M10.6 2.5H16a1.5 1.5 0 0 1 1.5 1.5v5.4a1.5 1.5 0 0 1-.44 1.06l-6.6 6.6a1.5 1.5 0 0 1-2.12 0L3.4 11.6a1.5 1.5 0 0 1 0-2.12l6.6-6.6A1.5 1.5 0 0 1 10.6 2.5Z"/><circle cx="13.6" cy="6.4" r="1.2"/></>,
  order: <><path d="M3 6.5h14l-1.2 9.2a1.5 1.5 0 0 1-1.5 1.3H5.7a1.5 1.5 0 0 1-1.5-1.3L3 6.5Z"/><path d="M3 10.5h4.2a2.8 2.8 0 0 0 5.6 0H17"/><path d="M6 6.5 7.5 3h5L14 6.5"/></>,
  truck: <><path d="M2.5 5.5h9v8h-9z"/><path d="M11.5 8.5h3.2l2.8 2.8v2.2h-6"/><circle cx="5.5" cy="14.5" r="1.6"/><circle cx="14" cy="14.5" r="1.6"/></>,
  back: <path d="M12.5 4.5 7 10l5.5 5.5"/>,
  close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
  chevron: <path d="m7.5 4.5 5.5 5.5-5.5 5.5"/>,
  plus: <path d="M10 4.5v11M4.5 10h11"/>,
  "plus-circle": <><circle cx="10" cy="10" r="7"/><path d="M10 6.8v6.4M6.8 10h6.4"/></>,
  search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
  export: <><path d="M10 12.5V3.5m0 0L6.8 6.7M10 3.5l3.2 3.2"/><path d="M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11"/></>,
  discount: <><path d="m10 2.3 1.9 1.4 2.3-.2.7 2.2 2 1.2-.6 2.3.9 2.1-1.8 1.5-.3 2.3-2.3.4-1.4 1.9-2.1-1-2.2.7-1.2-2-2.2-.7.2-2.3-1.2-2 1.6-1.7.1-2.4 2.3-.5L8 3.2Z"/><path d="m7.6 12.4 4.8-4.8"/><circle cx="8" cy="8" r=".9"/><circle cx="12" cy="12" r=".9"/></>,
  trash: <><path d="M4.5 6h11M8 6V4.5h4V6m-6 0 .7 10h6.6L14 6"/></>,
  minus: <path d="M4.5 10h11"/>,
};
export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
}
export const TYPE_ICONS: Record<DiscountType, IconName> = { "amount-off-products": "tag", "buy-x-get-y": "tag", "amount-off-order": "order", "free-shipping": "truck" };

// ── A section: its heading outside the card, as Shopify's ──

export function Section({ id, title, action, children }: { id: string; title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return <section aria-labelledby={`${id}-title`} className="min-w-0" data-section={id}>
    <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1"><h2 id={`${id}-title`} className={sectionTitle}>{title}</h2>{action}</div>
    <div className={cardClass}>{children}</div>
  </section>;
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} role="alert" className={errorClass}>{message}</span> : null;
}

// ── Choices ──

// Shopify's grey segmented switch. A pair of buttons that say which one is chosen.
export function Segmented<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onChange: (value: T) => void; disabled?: boolean }) {
  return <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap rounded-[10px] bg-[#efedea] p-0.5">
    {options.map(option => <button type="button" key={option.value} aria-pressed={value === option.value} disabled={disabled && value !== option.value} onClick={() => onChange(option.value)}
      className={`min-h-8 rounded-lg px-3 text-[13px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-50 lg:text-sm ${touch} ${value === option.value ? "bg-white text-[#1f2b22] shadow-[0_1px_2px_rgba(0,0,0,0.12)]" : "text-[#4a4a4a] hover:text-[#1f2b22]"}`}>{option.label}</button>)}
  </div>;
}

export function RadioRow({ name, checked, onChange, label, hint, children }: { name: string; checked: boolean; onChange: () => void; label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return <div className="min-w-0">
    <label className={`flex min-h-8 cursor-pointer items-center gap-3 text-sm text-[#303030] ${touch}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="h-4 min-h-0 w-4 shrink-0 accent-[#236339]"/>
      <span>{label}</span>
    </label>
    {hint && checked ? <span className={`${hintClass} ml-7`}>{hint}</span> : null}
    {children && checked ? <div className="ml-7 mt-1 max-w-sm">{children}</div> : null}
  </div>;
}

export function CheckRow({ checked, onChange, label, hint, children }: { checked: boolean; onChange: (checked: boolean) => void; label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return <div className="min-w-0">
    <label className={`flex min-h-8 cursor-pointer items-center gap-3 text-sm text-[#303030] ${touch}`}>
      <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} className="h-4 min-h-0 w-4 shrink-0 rounded accent-[#236339]"/>
      <span>{label}</span>
    </label>
    {hint ? <span className={`${hintClass} ml-7 mt-0`}>{hint}</span> : null}
    {children && checked ? <div className="ml-7 mt-1 max-w-sm">{children}</div> : null}
  </div>;
}

// A number field with − and + buttons and its "%" or "$". It is a text field with a numeric keyboard: a scroll wheel
// cannot change it, and what is typed stays as typed until the save checks it.
export function StepperField({ id, label, value, onChange, prefix, suffix, step = 1, decimal = false, invalid, describedBy, srLabel = false }: { id: string; label: string; value: string; onChange: (value: string) => void; prefix?: string; suffix?: string; step?: number; decimal?: boolean; invalid?: boolean; describedBy?: string; srLabel?: boolean }) {
  const bump = (by: number) => {
    const current = Number(value);
    const next = Math.max(0, (Number.isFinite(current) && value.trim() !== "" ? current : 0) + by);
    onChange(decimal ? String(Math.round(next * 100) / 100) : String(Math.round(next)));
  };
  return <div className="min-w-0">
    <label htmlFor={id} className={srLabel ? "sr-only" : labelClass}>{label}</label>
    <div className={`mt-1 flex min-h-10 min-w-0 items-center rounded-[10px] border bg-white pl-3 pr-1 focus-within:border-[#236339] focus-within:ring-2 focus-within:ring-[#236339]/20 ${invalid ? "border-[#b42318]" : "border-[#cfcac4]"} ${touch}`}>
      {prefix ? <span className="mr-1 text-sm text-[#6d6a66]" aria-hidden="true">{prefix}</span> : null}
      <input id={id} type="text" inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" value={value} onChange={event => onChange(event.target.value)} aria-invalid={invalid || undefined} aria-describedby={describedBy}
        className="min-h-9 w-full min-w-0 flex-1 bg-transparent py-1 text-base text-[#232323] outline-none lg:text-sm"/>
      {suffix ? <span className="mx-1 text-sm text-[#6d6a66]" aria-hidden="true">{suffix}</span> : null}
      <button type="button" className={`${iconButton} h-7 min-h-7 w-7`} aria-label={`Decrease ${label.toLowerCase()}`} onClick={() => bump(-step)}><Icon name="minus" className="h-4 w-4"/></button>
      <button type="button" className={`${iconButton} h-7 min-h-7 w-7`} aria-label={`Increase ${label.toLowerCase()}`} onClick={() => bump(step)}><Icon name="plus" className="h-4 w-4"/></button>
    </div>
  </div>;
}

// ── Dialogs ──

// Centred on a wide screen, a sheet from the bottom under 640px, with a visible close button. Esc and a tap outside
// close it, focus stays inside and goes back to the button that opened it (useDialogFocus).
export function Sheet({ title, onClose, children, footer, wide = false, label }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; label?: string }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(panelRef, onClose);
  return <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/35 sm:items-center sm:p-6" role="presentation" onMouseDown={onClose}>
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={label ? undefined : titleId} aria-label={label} onMouseDown={event => event.stopPropagation()}
      className={`flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[85vh] sm:rounded-2xl ${wide ? "sm:max-w-[680px]" : "sm:max-w-[480px]"} [padding-bottom:env(safe-area-inset-bottom)]`}>
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
        <h2 id={titleId} className="m-0 font-[family-name:inherit] text-[17px] font-medium tracking-normal text-[#1f2b22]">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className={`${iconButton} border border-[#e3e0dc] bg-white`}><Icon name="close" className="h-4 w-4"/></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-[#eeeae5] px-5 py-3">{footer}</div> : null}
    </div>
  </div>;
}

export function StatusPill({ status }: { status: "active" | "scheduled" | "expired" }) {
  const styles = { active: "bg-[#e3f1e7] text-[#1d5c33]", scheduled: "bg-[#f8eed6] text-[#7a5a12]", expired: "bg-[#eeece9] text-[#5f5a55]" };
  const names = { active: "Active", scheduled: "Scheduled", expired: "Expired" };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>{names[status]}</span>;
}
