// Admin → Orders → Drafts: an order the admin puts together for a customer (a phone or showroom sale), kept as a
// draft until "Create order" turns it into a real order. This module checks what the admin typed and says what a
// draft still needs. The order itself is priced, checked against the stock and written by the same code as a
// checkout order (adminRepository.createStorefrontOrder), so a draft can never sell at a price or in a metal the
// product page would not.
//
// The screens (src/components/admin/orders/draft-*.tsx), the server side (src/lib/draft-order-store.ts,
// src/lib/draft-order-admin.ts) and tests/orders.test.mjs use it. Its imports carry their .ts ending and need
// neither the server nor the browser, so the tests can load it with Node.

import { readNote, readTags } from "./order-index.ts";

export type DraftLine = { productId: string; metal: string; carat: string; ringSize: string; engraving: string; quantity: number };
export type DraftCustomer = { name: string; email: string; phone: string; address: string };
export type DraftInput = { lines: DraftLine[]; customer: DraftCustomer; codes: string[]; note: string; tags: string[] };
export type DraftOrder = DraftInput & {
  id: string; code: string; createdAt: string; editedAt: string; createdBy: string;
  // completed: "Create order" made the order named here. A completed draft is kept as a record and cannot change.
  status: "open" | "completed"; orderId?: string; orderCode?: string; completedAt?: string;
};

export const DRAFT_LINES_MAX = 20;
export const DRAFT_QUANTITY_MAX = 9; // what one line of a bag can hold at checkout
export const DRAFT_NAME_MAX = 120;
export const DRAFT_EMAIL_MAX = 254;
export const DRAFT_PHONE_MAX = 30;
export const DRAFT_ADDRESS_MAX = 500;
export const DRAFT_CODES_MAX = 5;
export const DRAFT_CODE_MAX = 40;
const OPTION_MAX = 80;

type Read<T> = { values: T } | { error: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => typeof value === "string" ? value : "";
const tidy = (value: unknown) => text(value).replace(/\s+/g, " ").trim();

export const isEmail = (value: string) => value.length <= DRAFT_EMAIL_MAX && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;.]{2,}$/.test(value);
// Digits with the usual spaces, brackets, hyphens and a leading +. At least 6 digits.
export const isPhone = (value: string) => value.length <= DRAFT_PHONE_MAX && /^\+?[0-9 ()-]+$/.test(value) && value.replace(/\D/g, "").length >= 6;

// "D1", "D2", … after the highest number in use.
export function nextDraftCode(codes: readonly string[]): string {
  const highest = Math.max(0, ...codes.map(code => Number(/^D(\d+)$/.exec(code)?.[1]) || 0));
  return `D${highest + 1}`;
}

// What the editor sent, tidied. A draft may be saved half-finished: no lines, no customer. What is there must be
// well-formed, because it ends up on an order.
export function readDraft(value: unknown): Read<DraftInput> {
  if (!isRecord(value)) return { error: "The draft could not be read." };
  if (!Array.isArray(value.lines)) return { error: "The draft's products could not be read." };
  if (value.lines.length > DRAFT_LINES_MAX) return { error: `A draft can have up to ${DRAFT_LINES_MAX} lines.` };
  const lines: DraftLine[] = [];
  for (const raw of value.lines as unknown[]) {
    if (!isRecord(raw) || typeof raw.productId !== "string" || !raw.productId) return { error: "Choose a product for every line." };
    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > DRAFT_QUANTITY_MAX) return { error: `A line's quantity is a whole number from 1 to ${DRAFT_QUANTITY_MAX}.` };
    const options = { metal: tidy(raw.metal), carat: tidy(raw.carat), ringSize: tidy(raw.ringSize), engraving: text(raw.engraving).trim() };
    if (Object.values(options).some(option => option.length > OPTION_MAX)) return { error: "One of the line's options is too long." };
    lines.push({ productId: raw.productId.slice(0, 200), ...options, quantity });
  }

  const from = isRecord(value.customer) ? value.customer : {};
  const customer: DraftCustomer = { name: tidy(from.name), email: tidy(from.email).toLowerCase(), phone: tidy(from.phone), address: text(from.address).replace(/\r\n?/g, "\n").trim() };
  if (customer.name.length > DRAFT_NAME_MAX) return { error: `The customer's name can be up to ${DRAFT_NAME_MAX} characters.` };
  if (/[<>]/.test(customer.name)) return { error: "The customer's name cannot contain < or >." };
  if (customer.email && !isEmail(customer.email)) return { error: "Enter the customer's email address like name@example.com." };
  if (customer.phone && !isPhone(customer.phone)) return { error: "Enter the phone number with digits, like +1 512 555 0142." };
  if (customer.address.length > DRAFT_ADDRESS_MAX) return { error: `The shipping address can be up to ${DRAFT_ADDRESS_MAX} characters.` };

  const rawCodes = value.codes === undefined ? [] : value.codes;
  if (!Array.isArray(rawCodes) || rawCodes.some(code => typeof code !== "string")) return { error: "The discount codes could not be read." };
  const seen = new Map<string, string>();
  for (const raw of rawCodes as string[]) {
    const code = raw.trim();
    if (!code) continue;
    if (code.length > DRAFT_CODE_MAX) return { error: `A discount code can be up to ${DRAFT_CODE_MAX} characters.` };
    if (!seen.has(code.toLowerCase())) seen.set(code.toLowerCase(), code);
  }
  if (seen.size > DRAFT_CODES_MAX) return { error: `A draft can use up to ${DRAFT_CODES_MAX} discount codes.` };

  const note = readNote(value.note ?? "");
  if ("error" in note) return note;
  const tags = readTags(value.tags ?? []);
  if ("error" in tags) return tags;
  return { values: { lines, customer, codes: [...seen.values()], note: note.values, tags: tags.values } };
}

// Why "Create order" cannot run yet, or null when the draft has what an order needs. The email is needed because a
// customer's record is found by it.
export function draftProblem(draft: Pick<DraftInput, "lines" | "customer">): string | null {
  if (!draft.lines.length) return "Add at least one product.";
  if (!draft.customer.email) return "Add the customer's email address.";
  if (!isEmail(draft.customer.email)) return "Enter the customer's email address like name@example.com.";
  return null;
}

// ── The list ──

export const DRAFT_VIEWS = [
  { id: "open", label: "Open" },
  { id: "completed", label: "Completed" },
  { id: "all", label: "All" },
] as const;
export type DraftView = typeof DRAFT_VIEWS[number]["id"];
export type DraftListRow = { id: string; code: string; status: DraftOrder["status"]; customerName: string; customerEmail: string; items: number; editedAt: string; orderId: string; orderCode: string; totalUsd: number | null };

export const draftPieces = (draft: Pick<DraftInput, "lines">) => draft.lines.reduce((sum, line) => sum + line.quantity, 0);

// The drafts a view and a search leave, the one changed last first.
export function filterDrafts(rows: readonly DraftListRow[], view: DraftView, q: string): DraftListRow[] {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return rows
    .filter(row => view === "all" || row.status === view)
    .filter(row => { const hay = `${row.code} ${row.customerName} ${row.customerEmail} ${row.orderCode}`.toLowerCase(); return words.every(word => hay.includes(word)); })
    .sort((a, b) => Date.parse(b.editedAt) - Date.parse(a.editedAt) || b.code.localeCompare(a.code, "en", { numeric: true }));
}
export function draftViewCounts(rows: readonly DraftListRow[]): Record<DraftView, number> {
  return { open: rows.filter(row => row.status === "open").length, completed: rows.filter(row => row.status === "completed").length, all: rows.length };
}
