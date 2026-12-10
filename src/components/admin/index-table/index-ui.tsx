"use client";

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Popover, ui } from "../collections/editor-ui";
import { useDialogFocus } from "../use-dialog-focus";

// The parts of Shopify's list pages (Products, Collections) in the admin's colours: the title row, the bar with the
// view menu, the search and the sort and column menus, the check boxes, the bulk action bar, the pager and the
// confirmation dialog. The admin's global rule gives every button and field a 48px minimum height and a 15px font
// (globals.css), so each control here sets its own. Fields are 16px under 1024px, or Safari on an iPhone zooms the
// page when one is focused. On a touch screen every control is at least 44px.

const paths: Record<string, ReactNode> = {
  tag: <><path d="M3.5 12.4V4.5a1 1 0 0 1 1-1h7.9l8.1 8.1a1.5 1.5 0 0 1 0 2.1l-6.8 6.8a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.4"/></>,
  collection: <><path d="M4 9.5L12 5l8 4.5-8 4.5z"/><path d="M4 14l8 4.5 8-4.5"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></>,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4"/>,
  sort: <><path d="M8 4v16M4.5 7.5L8 4l3.5 3.5"/><path d="M16 20V4M12.5 16.5L16 20l3.5-3.5"/></>,
  columns: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 4.5v15"/></>,
  updown: <><path d="M8 10l4-4 4 4"/><path d="M8 14l4 4 4-4"/></>,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></>,
  export: <><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M5 14.5v3A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-3"/></>,
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16"/>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.7"/><path d="M20.5 15.5l-4.5-4.5-8.5 8.5"/></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5"/>,
  minus: <path d="M6 12h12"/>,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>,
  left: <path d="M15 6l-6 6 6 6"/>,
  right: <path d="M9 6l6 6-6 6"/>,
  up: <path d="M6 15l6-6 6 6"/>,
  down: <path d="M6 9l6 6 6-6"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
};

export function IndexIcon({ name, className = "h-[18px] w-[18px]" }: { name: keyof typeof paths | string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>{paths[name]}</svg>;
}

// The page's own title row: the section's icon and name at the left, the page's buttons at the right.
export function IndexTitle({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2">
    {/* font-sans and tracking-normal: globals.css sets h1 in the serif display face. */}
    <h1 className="flex min-w-0 items-center gap-2 font-sans text-[20px] font-semibold leading-7 tracking-normal text-[#232323]"><span className="text-[#4a4744]"><IndexIcon name={icon} className="h-5 w-5"/></span>{title}</h1>
    {children ? <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div> : null}
  </div>;
}

// A button in the list's bar that opens a popover under it (a sheet from the bottom on a phone).
export function MenuButton({ label, icon, text, children, align = "start", widthClass, badge, className = "" }: { label: string; icon?: string; text?: ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; widthClass?: string; badge?: number; className?: string }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <div className={`relative ${className}`}>
    <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-haspopup="dialog" aria-label={text ? undefined : label} title={text ? undefined : label}
      className={text ? `${ui.pill} ${ui.outlined} min-h-9 gap-1.5 px-3` : `${ui.icon} relative border border-[#e3e0dc] bg-white`}>
      {icon ? <IndexIcon name={icon} className="h-4 w-4"/> : null}
      {text}
      {badge ? <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#236339] px-1 text-[10px] font-semibold leading-none text-white" aria-hidden="true">{badge}</span> : null}
    </button>
    <Popover open={open} onClose={close} label={label} align={align} widthClass={widthClass}>{children(close)}</Popover>
  </div>;
}

// One choice in a popover menu: a tick when chosen, its name, and a number at the right (a view's count).
export function ChoiceRow({ selected, onSelect, label, count, text }: { selected: boolean; onSelect: () => void; label: string; count?: number; text?: string }) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-[#f6f3ee] lg:min-h-10 ${selected ? "bg-[#eef5ef]" : ""} ${ui.focusRing}`}>
    <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[#236339]">{selected ? <IndexIcon name="check" className="h-4 w-4"/> : null}</span>
    <span className="min-w-0 flex-1"><span className="block text-sm text-[#253e2b]">{label}</span>{text ? <span className="block text-xs leading-5 text-[#737373]">{text}</span> : null}</span>
    {count !== undefined ? <span className="text-xs tabular-nums text-[#737373]">{count.toLocaleString("en-US")}</span> : null}
  </button>;
}

// "All ⌃": which part of the list is shown, with how many rows each part holds.
export function ViewMenu<V extends string>({ views, value, counts, onChange, label }: { views: ReadonlyArray<{ id: V; label: string }>; value: V; counts: Record<V, number>; onChange: (view: V) => void; label: string }) {
  const current = views.find(view => view.id === value) ?? views[0];
  return <MenuButton label={label} text={<><span className="font-medium">{current.label}</span><IndexIcon name="updown" className="h-3.5 w-3.5 text-[#737373]"/></>} widthClass="sm:w-[240px]">
    {close => <div className="grid gap-0.5">{views.map(view => <ChoiceRow key={view.id} selected={view.id === value} label={view.label} count={counts[view.id]} onSelect={() => { onChange(view.id); close(); }}/>)}</div>}
  </MenuButton>;
}

export function SortMenu<S extends string>({ sorts, value, onChange }: { sorts: ReadonlyArray<{ id: S; label: string }>; value: S; onChange: (sort: S) => void }) {
  const current = sorts.find(sort => sort.id === value);
  return <MenuButton label={`Sort: ${current?.label ?? ""}`} icon="sort" align="end" widthClass="sm:w-[250px]">
    {close => <div className="grid gap-0.5"><p className="px-3 pb-1 pt-1 text-xs font-medium text-[#737373]">Sort by</p>{sorts.map(sort => <ChoiceRow key={sort.id} selected={sort.id === value} label={sort.label} onSelect={() => { onChange(sort.id); close(); }}/>)}</div>}
  </MenuButton>;
}

// Which columns the table shows. The first column (the title) is always shown.
export function ColumnsMenu({ columns, shown, onChange }: { columns: ReadonlyArray<{ id: string; label: string; shown: boolean }>; shown: readonly string[]; onChange: (shown: string[]) => void }) {
  const toggle = (id: string) => onChange(columns.filter(column => column.id === id ? !shown.includes(id) : shown.includes(column.id)).map(column => column.id));
  return <MenuButton label="Edit columns" icon="columns" align="end" widthClass="sm:w-[260px]" className="hidden md:block">
    {() => <div>
      <p className="px-1 pb-2 pt-1 text-xs font-medium text-[#737373]">Columns shown in the table</p>
      <div className="grid gap-0.5">{columns.map(column => <label key={column.id} className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-[#f6f3ee] ${ui.touch}`}>
        <CheckboxInput checked={shown.includes(column.id)} onChange={() => toggle(column.id)}/>
        <span className="text-sm text-[#253e2b]">{column.label}</span>
      </label>)}</div>
      <div className="mt-2 border-t border-[#efebe5] pt-2"><button type="button" onClick={() => onChange(columns.filter(column => column.shown).map(column => column.id))} className={`${ui.pill} ${ui.quiet} w-full`}>Reset to default</button></div>
    </div>}
  </MenuButton>;
}

// The list's search field. It searches as the admin types.
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return <label className="relative flex min-w-0 flex-1 items-center">
    <span className="sr-only">{label}</span>
    <span className="pointer-events-none absolute left-3 text-[#737373]"><IndexIcon name="search" className="h-4 w-4"/></span>
    <input type="search" value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false}
      className="block min-h-11 w-full min-w-0 rounded-[10px] border border-transparent bg-transparent py-1.5 pl-9 pr-3 text-base text-[#232323] outline-none transition placeholder:text-[#8a857f] hover:border-[#e3e0dc] focus:border-[#236339] focus:bg-white focus:ring-2 focus:ring-[#236339]/15 lg:min-h-9 lg:text-sm"/>
  </label>;
}

// A check box: 16px to see, the whole 44px cell to tap on a touch screen when it is wrapped in CheckboxCell.
export function CheckboxInput({ checked, indeterminate = false, onChange, label, disabled = false }: { checked: boolean; indeterminate?: boolean; onChange: () => void; label?: string; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (input.current) input.current.indeterminate = indeterminate; }, [indeterminate]);
  return <input ref={input} type="checkbox" checked={checked} onChange={onChange} disabled={disabled} aria-label={label}
    className="m-0 h-4 min-h-0 w-4 shrink-0 cursor-pointer rounded border-[#b8b2aa] accent-[#236339] disabled:cursor-not-allowed disabled:opacity-35"/>;
}

export function CheckboxCell({ children, className = "" }: { children: ReactNode; className?: string }) {
  // The label makes the whole cell a target for the check box inside it.
  return <label className={`relative z-[1] flex min-h-10 min-w-10 cursor-pointer items-center justify-center has-[:disabled]:cursor-not-allowed ${ui.touch} ${className}`} onClick={event => event.stopPropagation()}>{children}</label>;
}

// A picture in the list, or a quiet image icon when there is none.
export function Thumb({ src, size = 40 }: { src: string; size?: number }) {
  return <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#ebe6df] bg-[#f6f3ee] text-[#a09c97]" style={{ width: size, height: size }} aria-hidden="true">
    {src ? <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover"/> : <IndexIcon name="image" className="h-4 w-4"/>}
  </span>;
}

// Shown in place of the table's bar while rows are chosen: how many, and what can be done with them.
export function BulkBar({ count, total, pageAllChosen, onChooseAll, onClear, children }: { count: number; total: number; pageAllChosen: boolean; onChooseAll: () => void; onClear: () => void; children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 px-2 py-2 sm:px-3" role="region" aria-label="Bulk actions">
    <span className="flex items-center gap-2 pr-1 text-[13px] font-medium text-[#253e2b]" role="status">{count.toLocaleString("en-US")} selected</span>
    {pageAllChosen && count < total ? <button type="button" onClick={onChooseAll} className={`${ui.pill} min-h-8 px-2 text-[#236339] underline-offset-2 hover:underline`}>Select all {total.toLocaleString("en-US")}</button> : null}
    <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{children}<button type="button" onClick={onClear} className={`${ui.pill} ${ui.quiet} min-h-8`}>Cancel</button></div>
  </div>;
}

export const bulkButton = `${ui.pill} ${ui.outlined} min-h-8`;
export const dangerButton = `${ui.pill} min-h-8 border border-red-200 bg-white text-red-700 hover:border-red-400 hover:bg-red-50`;

// "‹ 1–50 of 120 ›" at the foot of the list.
export function Pager({ page, pages, from, to, total, onPage, noun }: { page: number; pages: number; from: number; to: number; total: number; onPage: (page: number) => void; noun: string }) {
  return <nav aria-label={`Pages of ${noun}`} className="flex flex-wrap items-center gap-2 pt-3">
    <div className="inline-flex items-center rounded-full border border-[#e3e0dc] bg-white p-0.5 shadow-sm">
      <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Previous page" className={ui.icon}><IndexIcon name="left" className="h-4 w-4"/></button>
      <span className="min-w-[4.5rem] px-1 text-center text-xs tabular-nums text-[#4a4744]">{total ? `${from}–${to}` : "0"}</span>
      <button type="button" onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Next page" className={ui.icon}><IndexIcon name="right" className="h-4 w-4"/></button>
    </div>
    <span className="text-xs text-[#737373]">{total.toLocaleString("en-US")} {noun}{pages > 1 ? ` · page ${page} of ${pages}` : ""}</span>
  </nav>;
}

// A dialog in the middle of the screen, or a sheet from the bottom under 640px. Tab stays inside it, Esc and a click
// or tap outside close it, and focus goes back to the button that opened it.
export function IndexDialog({ title, onClose, children, footer, closable = true }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; closable?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(panel, onClose, true, closable);
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/35 sm:items-start sm:p-6 sm:pt-[10vh]" onMouseDown={() => { if (closable) onClose(); }}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={event => event.stopPropagation()}
      className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white font-sans shadow-2xl sm:max-w-[520px] sm:rounded-2xl">
      <div className="flex items-center justify-between gap-3 border-b border-[#efebe5] px-4 py-3 sm:px-5">
        <h2 id={titleId} className="font-sans text-[16px] font-semibold leading-6 tracking-normal text-[#232323]">{title}</h2>
        <button type="button" onClick={onClose} disabled={!closable} aria-label="Close" className={ui.icon}><IndexIcon name="close"/></button>
      </div>
      <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
      {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-[#efebe5] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">{footer}</div> : null}
    </div>
  </div>;
}

// Remembers a list's chosen columns in this browser. The first render uses the defaults, as the server did.
export function useSavedColumns(key: string, read: (saved: string | null) => string[], defaults: string[]): [string[], (next: string[]) => void] {
  const [shown, setShown] = useState(defaults);
  useEffect(() => {
    try { setShown(read(window.localStorage.getItem(key))); } catch { /* storage refused: keep the defaults */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const change = (next: string[]) => {
    setShown(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage refused: the choice lasts until the page closes */ }
  };
  return [shown, change];
}

// A row of the table opens its record when it is clicked anywhere but on a control inside it. The link in the
// title cell is what a keyboard reaches.
export function rowClick(open: () => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("a, button, input, label, select, textarea")) return;
    if (window.getSelection()?.toString()) return;
    open();
  };
}

export const tableHead = "h-9 whitespace-nowrap px-3 text-left text-xs font-medium text-[#5f5a55]";
export const tableCell = "px-3 py-2 align-middle text-[13px] text-[#232323]";
