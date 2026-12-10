"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { sp, touch } from "../menus/menu-ui";

// Pieces the Metaobjects screens share, in the Shopify look of ../menus/menu-ui.

export function MetaIcon({ name, className = "h-5 w-5" }: { name: "metaobjects" | "back" | "plus" | "search" | "trash" | "updown" | "check" | "close" | "up" | "down"; className?: string }) {
  const paths: Record<typeof name, ReactNode> = {
    // Shopify's metaobjects icon: a box with a corner tab.
    metaobjects: <><path d="M3.5 8.5h13v7a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M3.5 8.5 5 4h3.5l1 2.5h5.5l1.5 2"/></>,
    back: <path d="M12 5 7 10l5 5"/>,
    plus: <path d="M10 4.5v11M4.5 10h11"/>,
    search: <><circle cx="8.8" cy="8.8" r="5.3"/><path d="m12.8 12.8 4 4"/></>,
    trash: <><path d="M4.5 6h11M8 6V4.5h4V6"/><path d="M6 6l.7 9.5a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L14 6"/></>,
    updown: <path d="m7 8 3-3 3 3M7 12l3 3 3-3"/>,
    check: <path d="m4.5 10.5 3.5 3.5 7.5-8"/>,
    close: <path d="m5.5 5.5 9 9m0-9-9 9"/>,
    up: <path d="m6 12 4-4 4 4"/>,
    down: <path d="m6 8 4 4 4-4"/>,
  };
  return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

export function StatusBadge({ status }: { status: "active" | "draft" }) {
  return <span className={`inline-flex whitespace-nowrap rounded-lg px-2 py-0.5 text-xs font-medium ${status === "active" ? "bg-[#cdfee1] text-[#0c5132]" : "bg-[#e3e3e3] text-[#303030]"}`}>{status === "active" ? "Active" : "Draft"}</span>;
}

export function Breadcrumb({ href, label, trail }: { href: string; label: string; trail?: ReactNode }) {
  return <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm text-[#616161]">
    <Link href={href} aria-label={`Back to ${label}`} className={`${sp.icon} rounded-full border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(0,0,0,0.05)]`}><MetaIcon name="back" className="h-4 w-4 text-[#303030]"/></Link>
    <MetaIcon name="metaobjects" className="h-4 w-4"/>
    <Link href={href} className={`inline-flex min-h-8 items-center rounded px-0.5 hover:text-[#303030] hover:underline ${sp.ring} ${touch}`}>{label}</Link>
    {trail}
  </nav>;
}

// The pill's top: under the admin's fixed top bar, whatever its height.
export function useBarTop() {
  const [top, setTop] = useState(56);
  useEffect(() => {
    const measure = () => setTop(document.querySelector<HTMLElement>(".admin-root header")?.getBoundingClientRect().height ?? 56);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return top;
}

// Ctrl/⌘+S calls the latest save.
export function useSaveShortcut(save: () => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); save(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);
}

export async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: (T & { error?: string; errors?: Record<string, string> }) | null }> {
  const response = await fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const data = await response?.json().catch(() => null) as (T & { error?: string; errors?: Record<string, string> }) | null;
  return { ok: Boolean(response?.ok), status: response?.status ?? 0, data };
}
