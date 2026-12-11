"use client";
// The pieces the older admin screens share: a status badge, the side drawer, an empty state and a page heading.
// Admin → Orders itself is in src/components/admin/orders/.
import { useEffect, useRef, type ReactNode } from "react";
import type { OrderStatus } from "@/shared/admin-types";
export function StatusBadge({ status }: {
    status: OrderStatus | "Paid" | "Refunded" | "Pending" | "due" | "paid" | "refunded" | "credit-note";
}) {
    const normalized = status.toLowerCase();
    const styles = normalized === "processing" || normalized === "paid" ? "bg-[#eaf5ee] text-[#236339]" : normalized === "shipped" || normalized === "delivered" || normalized === "crafting" ? "bg-[#f8f1df] text-[#80631c]" : normalized === "cancelled" || normalized === "refunded" ? "bg-red-50 text-[#b42318]" : normalized === "pending" || normalized === "due" ? "bg-[#eef2f6] text-[#526677]" : "bg-[#f3f1ee] text-[#5e5a56]";
    return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-medium ${styles}`}>{status}</span>;
}
export function AdminDrawer({ title, children, onClose, footer }: {
    title: string;
    children: ReactNode;
    onClose: () => void;
    footer?: ReactNode;
}) {
    const drawerRef = useRef<HTMLElement>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    useEffect(() => {
        const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        drawerRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
        const keyboard = (event: KeyboardEvent) => {
            // A dialog opened inside the drawer (Cancel order) has already handled this key.
            if (event.defaultPrevented)
                return;
            if (event.key === "Escape") {
                event.preventDefault();
                onCloseRef.current();
                return;
            }
            if (event.key !== "Tab" || !drawerRef.current)
                return;
            const focusable = [...drawerRef.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(element => !element.hasAttribute("hidden"));
            if (!focusable.length)
                return;
            const first = focusable[0];
            const last = focusable.at(-1)!;
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            }
            else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        window.addEventListener("keydown", keyboard);
        return () => { window.removeEventListener("keydown", keyboard); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
    }, []);
    return <div className="fixed inset-0 z-[70] bg-black/25" role="presentation" onMouseDown={onClose}><style>{`@keyframes admin-drawer-in{from{transform:translateX(100%)}to{transform:translateX(0)}}`}</style><aside ref={drawerRef} role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()} style={{ animation: "admin-drawer-in 300ms ease-out" }} className="absolute bottom-0 right-0 top-0 flex w-full max-w-[560px] flex-col border-l border-[#d4d0cc] bg-white shadow-2xl"><div className="flex min-h-14 items-center justify-between border-b border-[#e3e0dc] px-5"><h2 className="font-[family-name:var(--font-cormorant)] text-2xl text-[#253e2b]">{title}</h2><button data-autofocus type="button" onClick={onClose} className="rounded p-2 text-[#737373] hover:bg-[#faf6ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#236339]" aria-label="Close drawer">×</button></div><div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>{footer ? <div className="border-t border-[#e3e0dc] p-4">{footer}</div> : null}</aside></div>;
}
export function EmptyAdminState({ title, body, action }: {
    title: string;
    body: string;
    action?: ReactNode;
}) {
    return <div className="px-6 py-16 text-center"><h3 className="font-[family-name:var(--font-cormorant)] text-3xl text-[#253e2b]">{title}</h3><p className="mx-auto mt-2 max-w-sm text-sm text-[#737373]">{body}</p>{action ? <div className="mt-5">{action}</div> : null}</div>;
}
export function PageHeading({ eyebrow, title, description, action }: {
    eyebrow?: string;
    title: string;
    description?: string;
    action?: ReactNode;
}) {
    return <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div>{eyebrow ? <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#c09e55]">{eyebrow}</p> : null}<h1 className="font-[family-name:var(--font-cormorant)] text-4xl leading-none text-[#253e2b]">{title}</h1>{description ? <p className="mt-2 text-sm text-[#737373]">{description}</p> : null}</div>{action ? <div className="shrink-0">{action}</div> : null}</div>;
}
