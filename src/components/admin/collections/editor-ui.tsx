"use client";

import { useRef, type ReactNode } from "react";
import { useDialogFocus } from "../use-dialog-focus";

// Small pieces of the collection editor's look (collection-editor.tsx): Shopify's shapes in the admin's colours.
// The admin's global rule gives every button and field a 48px minimum height and a 15px font (globals.css), so each
// control here sets its own. Fields are 16px under 1024px, or Safari on an iPhone zooms the page when one is focused.
// On a touch screen every control is at least 44px.

const touch = "[@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11";
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]";

export const ui = {
  card: "min-w-0 rounded-xl border border-[#ebe6df] bg-white shadow-[0_1px_2px_rgba(35,35,35,0.04)] sm:rounded-2xl",
  cardPad: "p-4 sm:p-5",
  field: `block w-full min-w-0 min-h-11 rounded-[10px] border border-[#d4d0cc] bg-white px-3 py-2 text-base text-[#232323] outline-none placeholder:text-[#a09c97] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20 lg:min-h-10 lg:text-sm`,
  label: "block text-[13px] font-medium text-[#253e2b]",
  hint: "mt-1.5 text-xs leading-5 text-[#737373]",
  // font-sans and tracking-normal: globals.css sets h1, h2 and h3 in the serif display face.
  sectionHeading: "font-sans text-[17px] font-medium leading-6 tracking-normal text-[#253e2b]",
  cardHeading: "block font-sans text-[15px] font-medium leading-6 tracking-normal text-[#253e2b]",
  focusRing,
  touch,
  // A pill-shaped button: quiet (light fill) or outlined.
  pill: `inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium leading-none transition disabled:cursor-not-allowed disabled:opacity-40 ${focusRing} ${touch}`,
  quiet: "bg-[#f3efe9] text-[#253e2b] hover:bg-[#ebe5dc]",
  outlined: "border border-[#d4d0cc] bg-white text-[#253e2b] hover:border-[#236339]",
  primary: "bg-[#236339] text-white hover:bg-[#1b5730]",
  // A round or square icon button.
  icon: `inline-flex h-9 min-h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#4a4744] transition hover:bg-[#f3efe9] hover:text-[#253e2b] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent ${focusRing} ${touch}`,
};

const paths: Record<string, ReactNode> = {
  back: <path d="M15 5l-7 7 7 7"/>,
  up: <path d="M6 15l6-6 6 6"/>,
  down: <path d="M6 9l6 6 6-6"/>,
  left: <path d="M15 6l-6 6 6 6"/>,
  right: <path d="M9 6l6 6-6 6"/>,
  updown: <><path d="M8 10l4-4 4 4"/><path d="M8 14l4 4 4-4"/></>,
  duplicate: <><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></>,
  eyeOff: <><path d="M4 4l16 16"/><path d="M9.9 5.8A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 3.9M6.3 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 4-.9"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/></>,
  trash: <><path d="M4.5 7h15"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10 11v5M14 11v5"/></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M20.5 15.5l-4.5-4.5-8.5 8.5"/></>,
  grid: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></>,
  list: <><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.75" cy="6.5" r=".9"/><circle cx="4.75" cy="12" r=".9"/><circle cx="4.75" cy="17.5" r=".9"/></>,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4"/>,
  columns: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 4.5v15"/></>,
  sort: <><path d="M8 4v16M4.5 7.5L8 4l3.5 3.5"/><path d="M16 20V4M12.5 16.5L16 20l3.5-3.5"/></>,
  pencil: <><path d="M15.5 5.5l3 3L9 18l-4 1 1-4z"/><path d="M13.5 7.5l3 3"/></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5"/>,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></>,
  clear: <><circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/></>,
  code: <path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/>,
  sync: <><path d="M19 8a7.5 7.5 0 0 0-13.4-1.6M5 16a7.5 7.5 0 0 0 13.4 1.6"/><path d="M19 3.5V8h-4.5M5 20.5V16h4.5"/></>,
  tag: <><path d="M3.5 12.4V4.5a1 1 0 0 1 1-1h7.9l8.1 8.1a1.5 1.5 0 0 1 0 2.1l-6.8 6.8a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.4"/></>,
  menu: <><path d="M4 6.5h16M4 12h16M4 17.5h16"/></>,
  collection: <><path d="M4 9.5L12 5l8 4.5-8 4.5z"/><path d="M4 14l8 4.5 8-4.5"/></>,
};

export function Icon({ name, className = "h-[18px] w-[18px]" }: { name: keyof typeof paths | string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>{paths[name]}</svg>;
}

// The editor's on/off switch, as today: a button with role="switch".
export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (next: boolean) => void; children: ReactNode }) {
  return <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-lg text-left text-sm text-[#253e2b] lg:min-h-10 ${focusRing}`}>
    <span>{children}</span>
    <span aria-hidden="true" className={`relative h-[26px] w-[44px] shrink-0 rounded-full transition ${checked ? "bg-[#236339]" : "bg-[#d4d0cc]"}`}><span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[21px]" : "left-[3px]"}`}/></span>
  </button>;
}

// "N of 60 characters used". Amber past the number, and it never blocks saving.
export function Counter({ length, limit, id }: { length: number; limit: number; id?: string }) {
  return <p id={id} className={`mt-1.5 text-xs ${length > limit ? "text-[#a15c07]" : "text-[#737373]"}`} data-over={length > limit ? "true" : "false"}>{length} of {limit} characters used</p>;
}

// A popover: under its button on a wide screen, a sheet from the bottom of the screen under 640px. It is a dialog:
// Tab stays inside it, Esc and a click or tap outside close it, and focus goes back to the button that opened it.
// The wrapper around the button and the popover must be `relative`.
export function Popover({ open, onClose, label, children, align = "start", widthClass = "sm:w-[300px]" }: { open: boolean; onClose: () => void; label: string; children: ReactNode; align?: "start" | "end"; widthClass?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel, onClose, open);
  if (!open) return null;
  return <>
    <div className="fixed inset-0 z-[60] bg-black/30 sm:bg-transparent" aria-hidden="true" onClick={onClose}/>
    <div ref={panel} role="dialog" aria-modal="true" aria-label={label} data-popover
      className={`fixed inset-x-0 bottom-0 z-[61] flex max-h-[85dvh] flex-col overflow-y-auto rounded-t-2xl border-t border-[#e3e0dc] bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-[calc(100%+6px)] sm:max-h-[70vh] sm:rounded-xl sm:border sm:p-3 sm:pb-3 ${align === "end" ? "sm:right-0" : "sm:left-0"} ${widthClass}`}>
      <div className="min-w-0">{children}</div>
      {/* The phone sheet's title and Close come after the content in the page, and are shown first. The focus goes
          to the first control in the page's order, and this Close button is hidden from 640px. */}
      <div className="order-first mb-2 flex items-center justify-between gap-3 sm:hidden">
        <p className="text-[15px] font-medium text-[#253e2b]">{label}</p>
        <button type="button" onClick={onClose} className={ui.icon} aria-label="Close"><Icon name="close"/></button>
      </div>
    </div>
  </>;
}

// One row of a popover menu: a title, an optional line under it, and a tick when it is the current choice.
export function MenuRow({ selected, onSelect, title, text }: { selected: boolean; onSelect: () => void; title: string; text?: string }) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} className={`flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[#f6f3ee] ${selected ? "bg-[#eef5ef]" : ""} ${focusRing}`}>
    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center text-[#236339]">{selected ? <Icon name="check" className="h-4 w-4"/> : null}</span>
    <span className="min-w-0"><span className="block text-sm font-medium text-[#253e2b]">{title}</span>{text ? <span className="mt-0.5 block text-xs leading-5 text-[#5f5a55]">{text}</span> : null}</span>
  </button>;
}
