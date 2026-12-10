"use client";

import type { ReactNode } from "react";

// Admin → Menus is drawn like Shopify's own screens, as the client asked ("same to same"): white cards with 12px
// corners and a hairline border, #303030 text, black primary buttons, a white outlined secondary button, a grey
// table header, Shopify's blue for the ⊕ of "Add menu item", and the dark pill with Discard and Save at the top of a
// page with changes. The storefront CSS gives every admin button, input and select a 48px minimum height and a 15px
// font (globals.css), so each control sets its own height and font size: 16px under 1024px, so Safari on an iPhone
// does not zoom into a field, and at least 44px tall on a touch screen.

export const touch = "[@media(pointer:coarse)]:min-h-[44px]";
const ring = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#005bd3]";
export const sp = {
  text: "text-[#303030]",
  muted: "text-[#616161]",
  card: "min-w-0 rounded-xl border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.05)]",
  label: "block min-w-0 text-[13px] leading-5 text-[#303030] lg:text-sm",
  hint: "mt-1 block text-[13px] leading-5 text-[#616161]",
  error: "mt-1 block text-[13px] leading-5 text-[#8e1f0b]",
  field: `mt-1 block min-h-9 w-full min-w-0 rounded-lg border border-[#d4d4d4] bg-white px-3 py-1.5 text-base text-[#303030] outline-none placeholder:text-[#8a8a8a] focus:border-[#303030] focus:ring-2 focus:ring-[#005bd3]/25 disabled:bg-[#f7f7f7] disabled:text-[#8a8a8a] aria-[invalid=true]:border-[#e51c00] aria-[invalid=true]:bg-[#fff4f4] lg:text-sm ${touch}`,
  primary: `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#303030] px-3.5 text-sm font-semibold text-white shadow-[inset_0_-1px_0_rgba(255,255,255,0.15),0_1px_0_rgba(0,0,0,0.3)] hover:bg-[#1a1a1a] disabled:cursor-not-allowed disabled:opacity-50 ${ring} ${touch}`,
  secondary: `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#e3e3e3] bg-white px-3.5 text-sm font-semibold text-[#303030] shadow-[0_1px_0_rgba(0,0,0,0.08)] hover:bg-[#f7f7f7] disabled:cursor-not-allowed disabled:opacity-50 ${ring} ${touch}`,
  danger: `inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#c70a24] px-3.5 text-sm font-semibold text-white hover:bg-[#a30d21] disabled:cursor-not-allowed disabled:opacity-45 ${ring} ${touch}`,
  icon: `inline-flex h-8 min-h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#4a4a4a] hover:bg-[#f1f1f1] disabled:cursor-not-allowed disabled:opacity-40 ${ring} [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`,
  link: `inline-flex min-h-8 items-center justify-center rounded px-0.5 text-sm text-[#005bd3] underline-offset-2 hover:underline ${ring} ${touch} [@media(pointer:coarse)]:min-w-[44px]`,
  ring,
};

type MenuIconName = "menu" | "drag" | "check" | "trash" | "edit" | "more" | "sort" | "link" | "auto" | "redirect" | "plus-circle" | "back" | "search" | "close" | "chevron-down" | "warning";
const paths: Record<MenuIconName, ReactNode> = {
  // Shopify's Content icon: a framed picture, as beside "Menus" in the screenshots.
  menu: <><rect x="3" y="3.5" width="14" height="13" rx="2.5"/><path d="m3.5 13.5 3.8-3.8 2.7 2.7 2.2-2.2 4.3 4.3"/><circle cx="12.6" cy="7.4" r="1.2"/></>,
  drag: <><circle cx="8" cy="5.5" r="1"/><circle cx="12" cy="5.5" r="1"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="8" cy="14.5" r="1"/><circle cx="12" cy="14.5" r="1"/></>,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8"/>,
  trash: <><path d="M4.5 6h11M8 6V4.5h4V6"/><path d="M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6"/></>,
  edit: <><path d="m4 16 3-.7 8.3-8.3-2.3-2.3L4.7 13z"/><path d="m11.8 5.9 2.3 2.3"/></>,
  more: <><circle cx="5" cy="10" r="1"/><circle cx="10" cy="10" r="1"/><circle cx="15" cy="10" r="1"/></>,
  sort: <path d="M6.5 15.5v-11m0 0L4 7m2.5-2.5L9 7m4.5-2.5v11m0 0L11 13m2.5 2.5L16 13"/>,
  link: <><path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1"/></>,
  auto: <><path d="M10 3v2.5M10 14.5V17M3 10h2.5M14.5 10H17"/><circle cx="10" cy="10" r="4"/><path d="m8.5 10 1 1 2-2"/></>,
  redirect: <><path d="M4 6.5h9.5l-2.5-2.5m2.5 2.5L11 9"/><path d="M16 13.5H6.5L9 11m-2.5 2.5L9 16"/></>,
  "plus-circle": <><circle cx="10" cy="10" r="7"/><path d="M10 6.8v6.4M6.8 10h6.4"/></>,
  back: <path d="M12 5 7 10l5 5"/>,
  search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
  close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
  "chevron-down": <path d="m5 7.5 5 5 5-5"/>,
  warning: <><path d="M10 3.5 17 16H3z"/><path d="M10 8.5v3.5M10 14h.01"/></>,
};
export function MenuIcon({ name, className = "h-5 w-5" }: { name: MenuIconName; className?: string }) {
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

// Shopify draws these pages on white. The admin shell is cream (#faf6ef); a page that holds this marker turns it
// white while it is open, and only then.
export function WhitePage() {
  return <style>{"body:has([data-shopify-page]),.admin-root:has([data-shopify-page]){background:#fff}"}</style>;
}

export function PlacePill({ children }: { children: ReactNode }) {
  return <span className="inline-flex whitespace-nowrap rounded-lg bg-[#e3e3e3] px-2 py-0.5 text-xs font-medium text-[#303030]">{children}</span>;
}

// Shopify's contextual save bar: a dark pill at the top centre of the page, "Unsaved changes" with Discard and Save.
// It sticks under the admin's fixed top bar (top = that bar's measured height) and is centred over the page.
export function SaveBar({ top, text, onDiscard, onSave, saving, canSave = true }: { top: number; text: string; onDiscard: () => void; onSave: () => void; saving: boolean; canSave?: boolean }) {
  return <div role="region" aria-label="Save" style={{ top: top + 8 }} className="pointer-events-none sticky z-30 -mt-1 mb-3 flex justify-center">
    <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-[#1a1a1a] py-1.5 pl-4 pr-1.5 text-white shadow-[0_8px_24px_rgba(0,0,0,0.25)] sm:flex-nowrap">
      <p role="status" aria-live="polite" className="m-0 mr-2 min-w-0 text-sm font-semibold">{text}</p>
      <button type="button" onClick={onDiscard} disabled={saving} className={`inline-flex min-h-8 items-center rounded-xl bg-[#3d3d3d] px-3 text-sm font-semibold text-white hover:bg-[#4a4a4a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-50 ${touch}`}>Discard</button>
      <button type="button" onClick={onSave} disabled={saving || !canSave} className={`inline-flex min-h-8 items-center rounded-xl px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${canSave ? "bg-white text-[#303030] hover:bg-[#f1f1f1]" : "cursor-not-allowed bg-[#4a4a4a] text-[#a8a8a8]"} disabled:opacity-80 ${touch}`}>{saving ? "Saving…" : "Save"}</button>
    </div>
  </div>;
}
