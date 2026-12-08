"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { PurchaseOrderStatus } from "@/lib/purchase-orders";
import { useDialogFocus } from "../use-dialog-focus";

// Small pieces shared by the purchase order screens. The storefront CSS gives every admin button, input and select a
// 48px minimum height (globals.css), so each control here sets its own size with min-h-*.

export const smallButton = "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-full border border-[#d4d0cc] bg-white px-4 text-xs font-medium text-[#253e2b] hover:border-[#236339] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-40";
export const primaryButton = "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-full bg-[#236339] px-4 text-xs font-medium text-white hover:bg-[#1b4f2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339] disabled:cursor-not-allowed disabled:opacity-50";
export const dangerButton = "inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-full border border-red-200 bg-red-50 px-4 text-xs font-medium text-[#b42318] hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318] disabled:cursor-not-allowed disabled:opacity-50";
export const fieldClass = "mt-1 block min-h-10 w-full min-w-0 rounded-md border border-[#d4d0cc] bg-white px-3 py-2 text-sm text-[#232323] outline-none placeholder:text-[#a09c97] focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/20 disabled:bg-[#f6f4f1] disabled:text-[#737373] aria-[invalid=true]:border-[#b42318]";
export const labelClass = "block min-w-0 text-xs font-medium text-[#253e2b]";
export const cardClass = "min-w-0 rounded-md border border-[#e3e0dc] bg-white p-4 sm:p-5";
// The storefront styles every h2 in its serif. A card title here is a small label in the admin's own font.
export const cardTitle = "mb-3 font-[family-name:inherit] text-sm font-semibold tracking-normal text-[#253e2b]";

const statusStyles: Record<PurchaseOrderStatus, string> = {
  Draft: "bg-[#f1eee9] text-[#5f5a55]",
  Ordered: "bg-[#e8f0fb] text-[#1d4f91]",
  "Partially received": "bg-[#fdf3dc] text-[#8a5a00]",
  Received: "bg-[#edf7ef] text-[#236339]",
  Closed: "bg-[#f4f4f4] text-[#5f5a55]",
};
export function PurchaseStatus({ status }: { status: PurchaseOrderStatus }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium ${statusStyles[status]}`}>{status}</span>;
}

// A date written YYYY-MM-DD, shown in words without moving it to another day.
export function shownDate(day: string | null | undefined): string {
  if (!day) return "";
  const [year, month, date] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, date)));
}
export const shownTime = (at: string) => new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));

export function Counter({ value, limit }: { value: string; limit: number }) {
  const used = [...value].length;
  return <span className={`text-[11px] font-normal tabular-nums ${used > limit ? "text-[#b42318]" : "text-[#737373]"}`} aria-hidden="true">{used}/{limit.toLocaleString("en-US")}</span>;
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} role="alert" className="mt-1 block text-[11px] font-normal leading-4 text-[#b42318]">{message}</span> : null;
}

// A dialog that keeps focus inside, closes on Escape and gives focus back to where it was.
export function PurchaseDialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(panelRef, onClose);
  return <div className="fixed inset-0 z-[80] overflow-y-auto bg-black/30 p-3 sm:p-6" role="presentation" onMouseDown={onClose}>
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onMouseDown={(event) => event.stopPropagation()} className={`mx-auto mt-[5vh] w-full ${wide ? "max-w-xl" : "max-w-md"} rounded-md bg-white shadow-2xl`}>
      <div className="flex items-start justify-between gap-3 border-b border-[#e3e0dc] px-5 py-4">
        <h2 id={titleId} className="font-[family-name:var(--font-cormorant)] text-2xl leading-tight text-[#253e2b]">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-9 min-h-0 w-9 shrink-0 items-center justify-center rounded text-lg text-[#737373] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#236339]">×</button>
      </div>
      {children}
    </div>
  </div>;
}

export function ConfirmDialog({ title, children, confirmLabel, tone = "primary", busy, onConfirm, onClose }: { title: string; children: ReactNode; confirmLabel: string; tone?: "primary" | "danger"; busy?: boolean; onConfirm: () => void; onClose: () => void }) {
  return <PurchaseDialog title={title} onClose={onClose}>
    <div className="p-5">
      <div className="space-y-2 text-sm leading-6 text-[#5f5a55]">{children}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={smallButton}>Cancel</button>
        <button type="button" data-autofocus disabled={busy} onClick={onConfirm} className={tone === "danger" ? dangerButton : primaryButton}>{busy ? "Working…" : confirmLabel}</button>
      </div>
    </div>
  </PurchaseDialog>;
}

// Asks before leaving with unsaved changes: by a link in the admin, a reload, or closing the tab. The product page
// uses it too, with its own question.
export function useLeaveGuard(dirty: boolean, question = "Leave this purchase order? Your changes have not been saved.") {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const questionRef = useRef(question);
  questionRef.current = question;
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!dirtyRef.current) return; event.preventDefault(); event.returnValue = ""; };
    const click = (event: MouseEvent) => {
      if (!dirtyRef.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download") || anchor.origin !== window.location.origin) return;
      if (anchor.pathname === window.location.pathname && anchor.search === window.location.search) return;
      if (!window.confirm(questionRef.current)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", beforeUnload); document.removeEventListener("click", click, true); };
  }, []);
}

export async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string; field?: string } }> {
  try {
    const response = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({})) as T & { error?: string; field?: string };
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: "The server could not be reached. Check your connection and try again." } as T & { error?: string } };
  }
}
