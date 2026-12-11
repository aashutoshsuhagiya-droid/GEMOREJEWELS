// Admin → Orders → Abandoned checkouts: a shopper who typed their contact and delivery details at checkout and left
// without placing the order. This module reads what the checkout page sends, says what state a checkout is in, and
// writes the recovery email the admin can send from their own mail app (the site sends no email itself).
//
// The checkout page (src/app/checkout/page.tsx), the server side (src/lib/abandoned-checkout-store.ts and the routes
// under src/app/api/checkout) and tests/orders.test.mjs use it. It needs neither the server nor the browser.

export type CheckoutLineSnapshot = {
  productId: string; slug: string; name: string; image: string; variant: string;
  metal: string; carat: string; ringSize?: string; engraving?: string; quantity: number; unit: number;
};
export type AbandonedCheckout = {
  id: string;
  // In the recovery link. Different from the id, which only the shopper's own browser holds (in a cookie).
  token: string;
  email: string; name: string; address: string;
  lines: CheckoutLineSnapshot[]; codes: string[]; subtotal: number;
  createdAt: string; updatedAt: string;
  // The recovery link was opened.
  recoveryOpenedAt?: string;
  // The order this checkout became.
  orderId?: string; orderCode?: string; completedAt?: string;
};

// A checkout counts as abandoned an hour after the shopper's last step. Before that they may still be paying.
export const ABANDONED_AFTER_MS = 60 * 60 * 1000;
// Kept for 90 days, then deleted.
export const CHECKOUT_KEEP_DAYS = 90;
export const CHECKOUT_LINES_MAX = 20;
export const CHECKOUTS_MAX = 5000;

export type CheckoutState = "in-progress" | "abandoned" | "recovered" | "completed";
export function checkoutState(record: Pick<AbandonedCheckout, "updatedAt" | "orderId" | "recoveryOpenedAt">, now: number): CheckoutState {
  if (record.orderId) return record.recoveryOpenedAt ? "recovered" : "completed";
  return now - Date.parse(record.updatedAt) >= ABANDONED_AFTER_MS ? "abandoned" : "in-progress";
}
export const CHECKOUT_STATE_LABELS: Record<CheckoutState, string> = { "in-progress": "In progress", abandoned: "Not recovered", recovered: "Recovered", completed: "Completed" };

export const CHECKOUT_VIEWS = [
  { id: "abandoned", label: "Abandoned" },
  { id: "recovered", label: "Recovered" },
  { id: "all", label: "All" },
] as const;
export type CheckoutView = typeof CHECKOUT_VIEWS[number]["id"];

// Abandoned: not recovered yet. Recovered: placed after the recovery link was opened. All: every checkout kept,
// in progress and completed ones too.
export function inCheckoutView(state: CheckoutState, view: CheckoutView) {
  if (view === "all") return true;
  return view === "abandoned" ? state === "abandoned" : state === "recovered";
}

export type CheckoutRow = Pick<AbandonedCheckout, "id" | "email" | "name" | "subtotal" | "updatedAt" | "orderId" | "orderCode"> & { items: number; state: CheckoutState };
export function filterCheckouts(rows: readonly CheckoutRow[], view: CheckoutView, q: string): CheckoutRow[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows
    .filter(row => inCheckoutView(row.state, view))
    .filter(row => words.every(word => `${row.name} ${row.email} ${row.orderCode ?? ""}`.toLowerCase().includes(word)))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id));
}
export function checkoutViewCounts(rows: readonly CheckoutRow[]): Record<CheckoutView, number> {
  return { abandoned: rows.filter(row => row.state === "abandoned").length, recovered: rows.filter(row => row.state === "recovered").length, all: rows.length };
}

type Read<T> = { values: T } | { error: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const tidy = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
const isEmail = (value: string) => value.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;.]{2,}$/.test(value);

export type ProgressInput = { name: string; email: string; address: string; items: Array<Record<string, unknown>>; codes: string[] };

// What the checkout page sends after its first step. Nothing is kept without a real email address and a piece.
export function readProgress(value: unknown): Read<ProgressInput> {
  if (!isRecord(value)) return { error: "The checkout could not be read." };
  const customer = isRecord(value.customer) ? value.customer : {};
  const email = tidy(customer.email, 254).toLowerCase();
  if (!isEmail(email)) return { error: "An email address is needed." };
  if (!Array.isArray(value.items) || !value.items.length) return { error: "The bag is empty." };
  const items = (value.items as unknown[]).filter(isRecord).slice(0, CHECKOUT_LINES_MAX);
  if (!items.length) return { error: "The bag is empty." };
  const codes = Array.isArray(value.codes) ? [...new Set((value.codes as unknown[]).map(code => tidy(code, 40)).filter(Boolean))].slice(0, 5) : [];
  return { values: { name: tidy(customer.name, 120).replace(/[<>]/g, ""), email, address: tidy(customer.address, 500), items, codes } };
}

// The email the admin sends from their own mail app, with the link that puts the pieces back in the bag.
export function recoveryEmail(record: Pick<AbandonedCheckout, "name" | "lines">, link: string, storeName: string): { subject: string; body: string } {
  const first = record.name.split(" ")[0] || "there";
  const pieces = record.lines.map(line => `- ${line.name}${line.quantity > 1 ? ` × ${line.quantity}` : ""}`).join("\n");
  return {
    subject: `Your ${storeName} bag is waiting`,
    body: `Hi ${first},\n\nYou left these pieces in your bag:\n${pieces}\n\nThis link puts them back in your bag and takes you to checkout:\n${link}\n\nIf you have any question about sizing or delivery, reply to this email and we will help.\n\n${storeName}`,
  };
}
export const mailtoLink = (email: string, mail: { subject: string; body: string }) => `mailto:${encodeURIComponent(email).replace(/%40/g, "@")}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
