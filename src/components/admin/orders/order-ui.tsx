"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { OrderStatus, PaymentStatus } from "@/shared/admin-types";
import { fulfilmentLabel, fulfilmentOf, paymentLabel, type Fulfilment } from "@/lib/order-index";
import { Popover } from "../collections/editor-ui";
import { sp, touch } from "../menus/menu-ui";
import { useDialogFocus } from "../use-dialog-focus";

// The pieces the Orders screens share, drawn like Shopify's own (the look of src/components/admin/menus/menu-ui.tsx):
// icons, the two status badges, the links between Orders, Drafts and Abandoned checkouts, a menu button, a check
// box, a dialog and the pager.

const paths = {
  orders: <><path d="M3.5 11.5 5 5a1.5 1.5 0 0 1 1.5-1.2h7A1.5 1.5 0 0 1 15 5l1.5 6.5"/><path d="M3.5 11.5v3A1.5 1.5 0 0 0 5 16h10a1.5 1.5 0 0 0 1.5-1.5v-3h-3.3a1 1 0 0 0-.9.6 2.5 2.5 0 0 1-4.6 0 1 1 0 0 0-.9-.6z"/></>,
  search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
  filter: <path d="M3.5 6h13M6 10h8M8.5 14h3"/>,
  sort: <path d="M6.5 15.5v-11m0 0L4 7m2.5-2.5L9 7m4.5-2.5v11m0 0L11 13m2.5 2.5L16 13"/>,
  columns: <><rect x="3" y="4" width="14" height="12" rx="2"/><path d="M10 4v12"/></>,
  export: <><path d="M10 12.5v-9m0 0L6.8 6.7M10 3.5l3.2 3.2"/><path d="M4 11.5v3A1.5 1.5 0 0 0 5.5 16h9a1.5 1.5 0 0 0 1.5-1.5v-3"/></>,
  calendar: <><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M3 8.5h14M7 3v3M13 3v3"/></>,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8"/>,
  close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
  left: <path d="M12 5 7 10l5 5"/>,
  right: <path d="m8 5 5 5-5 5"/>,
  down: <path d="m5 7.5 5 5 5-5"/>,
  more: <><circle cx="5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="15" cy="10" r="1"/></>,
  truck: <><path d="M2.5 5.5h9v8h-9zM11.5 8.5h3.2l2.8 2.8v2.2h-6"/><circle cx="6" cy="14.5" r="1.5"/><circle cx="14" cy="14.5" r="1.5"/></>,
  receipt: <><path d="M5 3.5h10v13l-2-1.3-1.5 1.3-1.5-1.3-1.5 1.3L7 15.2l-2 1.3z"/><path d="M7.5 7.5h5M7.5 10.5h5"/></>,
  archive: <><rect x="3" y="4" width="14" height="3.5" rx="1"/><path d="M4.5 7.5v7A1.5 1.5 0 0 0 6 16h8a1.5 1.5 0 0 0 1.5-1.5v-7M8 11h4"/></>,
  edit: <><path d="m4 16 3-.7 8.3-8.3-2.3-2.3L4.7 13z"/><path d="m11.8 5.9 2.3 2.3"/></>,
  person: <><circle cx="10" cy="7" r="3"/><path d="M4 16.5a6 6 0 0 1 12 0"/></>,
  copy: <><rect x="7" y="7" width="9.5" height="9.5" rx="2"/><path d="M13 7V5.5A2 2 0 0 0 11 3.5H5.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7"/></>,
  plus: <path d="M10 4.5v11M4.5 10h11"/>,
  trash: <><path d="M4.5 6h11M8 6V4.5h4V6"/><path d="M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6"/></>,
  cart: <><path d="M3 4h2l1.6 8h8.2l1.4-5.5H6"/><circle cx="8" cy="15.5" r="1.2"/><circle cx="14" cy="15.5" r="1.2"/></>,
  draft: <><path d="M5.5 3.5h6l3.5 3.5v9a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1v-11.5a1 1 0 0 1 1-1z"/><path d="M11.5 3.5V7H15"/></>,
  image: <><rect x="3" y="4" width="14" height="12" rx="2"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="m17 13-3.5-3.5L6.5 16"/></>,
  external: <><path d="M8 5H5.5A1.5 1.5 0 0 0 4 6.5v8A1.5 1.5 0 0 0 5.5 16h8a1.5 1.5 0 0 0 1.5-1.5V12"/><path d="M11 4h5v5M16 4l-6.5 6.5"/></>,
} as const;
export type OrderIconName = keyof typeof paths;
export function OrderIcon({ name, className = "h-5 w-5" }: { name: OrderIconName; className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

// ── Badges ──

type Tone = "neutral" | "warning" | "attention" | "info" | "success" | "critical";
const tones: Record<Tone, string> = {
  neutral: "bg-[#e3e3e3] text-[#4a4a4a]",
  warning: "bg-[#ffd6a4] text-[#5e4200]",
  attention: "bg-[#ffeb78] text-[#4f4700]",
  info: "bg-[#d5ebff] text-[#003a5a]",
  success: "bg-[#cdfee1] text-[#0c5132]",
  critical: "bg-[#fedad9] text-[#8e1f0b]",
};
// dot: "full" for something finished, "empty" for something still to do, as on Shopify's badges.
export function Badge({ tone = "neutral", dot, children }: { tone?: Tone; dot?: "full" | "empty"; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>
    {dot ? <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full border-[1.5px] border-current ${dot === "full" ? "bg-current" : ""}`}/> : null}
    {children}
  </span>;
}
export function PaymentBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={status === "Pending" ? "warning" : "neutral"} dot={status === "Pending" ? "empty" : "full"}>{paymentLabel(status)}</Badge>;
}
const fulfilmentTone: Record<Fulfilment, Tone> = { unfulfilled: "attention", crafting: "info", fulfilled: "neutral", delivered: "success", cancelled: "critical" };
export function FulfilmentBadge({ status }: { status: OrderStatus }) {
  const state = fulfilmentOf(status);
  return <Badge tone={fulfilmentTone[state]} dot={state === "unfulfilled" || state === "crafting" ? "empty" : state === "cancelled" ? undefined : "full"}>{fulfilmentLabel(status)}</Badge>;
}

// ── Orders | Drafts | Abandoned checkouts ──

const SECTIONS = [
  { id: "orders", label: "Orders", href: "/admin/orders" },
  { id: "drafts", label: "Drafts", href: "/admin/orders/drafts" },
  { id: "abandoned", label: "Abandoned checkouts", href: "/admin/orders/abandoned" },
] as const;
export type OrderSection = typeof SECTIONS[number]["id"];
// Shopify lists these three under Orders in its side menu. Here they are links at the top of each of the three pages.
export function OrderSections({ current }: { current: OrderSection }) {
  return <nav aria-label="Orders sections" className="-mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1">
    {SECTIONS.map(section => <Link key={section.id} href={section.href} aria-current={section.id === current ? "page" : undefined}
      className={`inline-flex min-h-8 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium ${sp.ring} ${touch} ${section.id === current ? "bg-[#e3e3e3] text-[#303030]" : "text-[#616161] hover:bg-[#f1f1f1]"}`}>{section.label}</Link>)}
  </nav>;
}

// The title row of an Orders page: icon, name and the page's buttons.
export function OrdersTitle({ icon, title, children }: { icon: OrderIconName; title: string; children?: ReactNode }) {
  return <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
    <h1 className="m-0 flex items-center gap-2 font-[family-name:inherit] text-base font-semibold tracking-normal text-[#303030]"><OrderIcon name={icon}/>{title}</h1>
    {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
  </div>;
}

// ── Controls ──

// A button that opens a menu under it (a sheet from the bottom on a phone). With `text` it is a labelled button,
// without it an icon button named by `label`.
export function SpMenu({ label, icon, text, children, align = "start", widthClass = "sm:w-[240px]", badge }: { label: string; icon?: OrderIconName; text?: ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; widthClass?: string; badge?: number }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <div className="relative">
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="dialog" aria-label={text ? undefined : label} title={text ? undefined : label}
      className={text ? `${sp.secondary} min-h-8 rounded-lg px-2.5 text-[13px] font-medium` : `${sp.icon} relative border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.08)]`}>
      {icon ? <OrderIcon name={icon} className="h-4 w-4"/> : null}
      {text}
      {badge ? <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#303030] px-1 text-[10px] font-semibold leading-none text-white" aria-hidden="true">{badge}</span> : null}
    </button>
    <Popover open={open} onClose={close} label={label} align={align} widthClass={widthClass}>{children(close)}</Popover>
  </div>;
}

// One choice in a menu: a tick when chosen, its name, and an optional number at the right.
export function SpChoice({ selected, onSelect, label, count }: { selected: boolean; onSelect: () => void; label: string; count?: number }) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-[#303030] hover:bg-[#f1f1f1] ${selected ? "bg-[#f1f1f1] font-medium" : ""} ${sp.ring} ${touch}`}>
    <span className="flex h-4 w-4 shrink-0 items-center justify-center">{selected ? <OrderIcon name="check" className="h-4 w-4"/> : null}</span>
    <span className="min-w-0 flex-1">{label}</span>
    {count !== undefined ? <span className="text-xs tabular-nums text-[#616161]">{count.toLocaleString("en-US")}</span> : null}
  </button>;
}

// An action in a menu (More actions).
export function SpAction({ onSelect, children, danger = false, disabled = false }: { onSelect: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return <button type="button" onClick={onSelect} disabled={disabled} className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-[#f1f1f1] disabled:cursor-not-allowed disabled:opacity-45 ${danger ? "text-[#8e1f0b]" : "text-[#303030]"} ${sp.ring} ${touch}`}>{children}</button>;
}

// A check box: 16px to see; wrapped in CheckCell the whole cell is the target (44px on a touch screen).
export function SpCheckbox({ checked, indeterminate = false, onChange, label }: { checked: boolean; indeterminate?: boolean; onChange: () => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (input.current) input.current.indeterminate = indeterminate; }, [indeterminate]);
  return <input ref={input} type="checkbox" checked={checked} onChange={onChange} aria-label={label} className="m-0 h-4 min-h-0 w-4 shrink-0 cursor-pointer rounded accent-[#303030]"/>;
}
export function CheckCell({ children }: { children: ReactNode }) {
  return <label className={`relative z-[1] flex min-h-9 min-w-9 cursor-pointer items-center justify-center ${touch} [@media(pointer:coarse)]:min-w-[44px]`} onClick={event => event.stopPropagation()}>{children}</label>;
}

// A dialog in the middle of the screen, or a sheet from the bottom under 640px. Tab stays inside it, Esc and a click
// or tap outside close it (not while it is busy), and focus goes back to the button that opened it.
export function SpDialog({ title, onClose, children, footer, busy = false }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; busy?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(panel, onClose, true, !busy);
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 sm:items-start sm:p-6 sm:pt-[10vh]" onMouseDown={() => { if (!busy) onClose(); }}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={event => event.stopPropagation()}
      className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white font-sans text-[#303030] shadow-2xl sm:max-w-[560px] sm:rounded-2xl">
      <div className="flex items-center justify-between gap-3 border-b border-[#e3e3e3] bg-[#f7f7f7] px-4 py-2.5">
        <h2 id={titleId} className="m-0 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#303030]">{title}</h2>
        <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className={sp.icon}><OrderIcon name="close" className="h-4 w-4"/></button>
      </div>
      <div className="min-h-0 overflow-y-auto px-4 py-4">{children}</div>
      {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-[#e3e3e3] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
    </div>
  </div>;
}

// "‹ ›" with "1–50 of 120" at the foot of a list.
export function SpPager({ page, pages, from, to, total, onPage, noun }: { page: number; pages: number; from: number; to: number; total: number; onPage: (page: number) => void; noun: string }) {
  return <nav aria-label={`Pages of ${noun}`} className="flex flex-wrap items-center justify-center gap-3 pt-4">
    <div className="inline-flex overflow-hidden rounded-lg border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page" className={`${sp.icon} rounded-none border-r border-[#e3e3e3]`}><OrderIcon name="left" className="h-4 w-4"/></button>
      <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page" className={`${sp.icon} rounded-none`}><OrderIcon name="right" className="h-4 w-4"/></button>
    </div>
    <span className="text-[13px] tabular-nums text-[#616161]">{total ? `${from}–${to} of ${total.toLocaleString("en-US")} ${noun}` : `0 ${noun}`}{pages > 1 ? ` · page ${page} of ${pages}` : ""}</span>
  </nav>;
}

// ── Text ──

export const usd = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;
// Dates are written in the admin's own time zone, so they are only written once the page runs in the browser.
export function orderDate(value: string, mounted: boolean, withYear = false): string {
  if (!mounted) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear || date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
  return `${day} at ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).toLowerCase()}`;
}

// A product picture, or a quiet image icon when there is none.
export function LineThumb({ src, size = 40 }: { src: string; size?: number }) {
  return <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#e3e3e3] bg-[#f7f7f7] text-[#8a8a8a]" style={{ width: size, height: size }} aria-hidden="true">
    {src ? <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover"/> : <OrderIcon name="image" className="h-4 w-4"/>}
  </span>;
}

// POST to /api/admin/order-actions and read the answer. A refusal is thrown with the server's own words.
export async function orderAction<T>(body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch("/api/admin/order-actions", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("The change was not saved. Check your connection and try again.");
  }
  const answer = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !answer) throw new Error(answer?.error || (response.status === 401 ? "You are signed out. Sign in again and retry." : "The change was not saved. Try again."));
  return answer;
}
