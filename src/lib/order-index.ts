// Admin → Orders, laid out like Shopify's: what each order's two badges say, which rows a view, a search and the
// filters leave, the numbers in the strip above the table, and the checks on what the admin types into an order
// (tracking, tags, notes, comments).
//
// The screens (src/components/admin/orders/*), the server side (src/lib/order-store.ts, src/lib/order-admin.ts) and
// tests/orders.test.mjs use this module. Its imports carry their .ts ending and need neither the server nor the
// browser, so the tests can load it with Node.

import type { Order, OrderStatus, PaymentStatus } from "@/shared/admin-types";
import type { ColumnChoice } from "./catalog-index.ts";

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
const fold = (value: string) => value.trim().toLowerCase();
const byText = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

// ── The two badges ──

// An order's status says where its pieces are. Shopify shows that as a fulfilment badge beside the payment badge.
// "In crafting" is this shop's own step: the piece is being made, so the order is still unfulfilled.
export type Fulfilment = "unfulfilled" | "crafting" | "fulfilled" | "delivered" | "cancelled";
export const FULFILMENTS: ReadonlyArray<{ id: Fulfilment; label: string }> = [
  { id: "unfulfilled", label: "Unfulfilled" },
  { id: "crafting", label: "In crafting" },
  { id: "fulfilled", label: "Fulfilled" },
  { id: "delivered", label: "Delivered" },
  { id: "cancelled", label: "Cancelled" },
];
export function fulfilmentOf(status: OrderStatus): Fulfilment {
  if (status === "Cancelled") return "cancelled";
  if (status === "Delivered") return "delivered";
  if (status === "Shipped") return "fulfilled";
  return status === "Crafting" ? "crafting" : "unfulfilled";
}
export const fulfilmentLabel = (status: OrderStatus) => FULFILMENTS.find(item => item.id === fulfilmentOf(status))!.label;
// The pieces have not left yet: Mark as fulfilled and Cancel order are offered.
export const isUnfulfilled = (status: OrderStatus) => { const state = fulfilmentOf(status); return state === "unfulfilled" || state === "crafting"; };

export const PAYMENTS: ReadonlyArray<{ id: PaymentStatus; label: string }> = [
  { id: "Paid", label: "Paid" },
  { id: "Pending", label: "Payment pending" },
  { id: "Refunded", label: "Refunded" },
];
export const paymentLabel = (status: PaymentStatus) => PAYMENTS.find(item => item.id === status)?.label ?? String(status);

// When the order reached a stage, from its timeline: the last entry of that name. Comments never count.
export function stageAt(order: Pick<Order, "timeline">, stage: string): string | null {
  const entries = (order.timeline ?? []).filter(entry => !entry.comment && entry.stage === stage);
  return entries.length ? entries[entries.length - 1].at : null;
}

// ── The list ──

export type OrderListRow = {
  id: string; code: string; createdAt: string; customerId: string; customerName: string; customerEmail: string;
  totalUsd: number; status: OrderStatus; paymentStatus: PaymentStatus;
  // Pieces on the order, every line's quantity added up.
  items: number;
  carrier: string; trackingCode: string; tags: string[]; archived: boolean; source: string;
  // When it shipped, from the timeline. null: not shipped, or shipped before the timeline recorded it.
  shippedAt: string | null;
};

export const ORDER_VIEWS = [
  { id: "all", label: "All" },
  { id: "unfulfilled", label: "Unfulfilled" },
  { id: "unpaid", label: "Unpaid" },
  { id: "open", label: "Open" },
  { id: "archived", label: "Archived" },
] as const;
export type OrderView = typeof ORDER_VIEWS[number]["id"];

export const ORDER_SORTS = [
  { id: "newest", label: "Date (newest first)" },
  { id: "oldest", label: "Date (oldest first)" },
  { id: "total-desc", label: "Total (highest first)" },
  { id: "total-asc", label: "Total (lowest first)" },
  { id: "customer-asc", label: "Customer A–Z" },
  { id: "customer-desc", label: "Customer Z–A" },
] as const;
export type OrderSort = typeof ORDER_SORTS[number]["id"];

export type OrderQuery = { view: OrderView; q: string; payment: PaymentStatus | ""; fulfilment: Fulfilment | ""; tag: string; sort: OrderSort; page: number };
export const DEFAULT_ORDER_QUERY: OrderQuery = { view: "all", q: "", payment: "", fulfilment: "", tag: "", sort: "newest", page: 1 };

const readPage = (value: string | string[] | undefined) => {
  const page = Number(first(value));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

// The list's state from the address: ?view=unfulfilled&q=priya&payment=Pending&fulfilment=crafting&tag=gift&sort=oldest&page=2.
// A value it does not know is left at its default.
export function readOrderQuery(params: Params): OrderQuery {
  const view = first(params.view);
  const sort = first(params.sort);
  const payment = first(params.payment);
  const fulfilment = first(params.fulfilment);
  return {
    view: ORDER_VIEWS.some(item => item.id === view) ? view as OrderView : "all",
    q: first(params.q).slice(0, 200),
    payment: PAYMENTS.some(item => item.id === payment) ? payment as PaymentStatus : "",
    fulfilment: FULFILMENTS.some(item => item.id === fulfilment) ? fulfilment as Fulfilment : "",
    tag: first(params.tag).trim().slice(0, TAG_MAX),
    sort: ORDER_SORTS.some(item => item.id === sort) ? sort as OrderSort : "newest",
    page: readPage(params.page),
  };
}

// The address for a state. Defaults are left out, so the plain list is /admin/orders.
export function orderQueryString(query: OrderQuery): string {
  const params = new URLSearchParams();
  if (query.view !== "all") params.set("view", query.view);
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.payment) params.set("payment", query.payment);
  if (query.fulfilment) params.set("fulfilment", query.fulfilment);
  if (query.tag.trim()) params.set("tag", query.tag.trim());
  if (query.sort !== "newest") params.set("sort", query.sort);
  if (query.page > 1) params.set("page", String(query.page));
  const text = params.toString();
  return text ? `?${text}` : "";
}

// Which view a row is in. Archived orders are only in All and Archived; a cancelled order is never open, unfulfilled
// or unpaid, because nothing is left to do on it.
export function inOrderView(row: Pick<OrderListRow, "status" | "paymentStatus" | "archived">, view: OrderView): boolean {
  if (view === "all") return true;
  if (view === "archived") return row.archived;
  if (row.archived || row.status === "Cancelled") return false;
  if (view === "unfulfilled") return isUnfulfilled(row.status);
  if (view === "unpaid") return row.paymentStatus === "Pending";
  return true;
}

// The rows a search and the filters leave, before the view. The views' counts are taken from these.
function matching(rows: readonly OrderListRow[], query: OrderQuery): OrderListRow[] {
  const words = fold(query.q).split(/\s+/).filter(Boolean);
  const tag = fold(query.tag);
  return rows.filter(row => {
    if (query.payment && row.paymentStatus !== query.payment) return false;
    if (query.fulfilment && fulfilmentOf(row.status) !== query.fulfilment) return false;
    if (tag && !row.tags.some(item => fold(item) === tag)) return false;
    if (!words.length) return true;
    const text = fold(`${row.code} ${row.customerName} ${row.customerEmail} ${row.trackingCode} ${row.tags.join(" ")}`);
    return words.every(word => text.includes(word));
  });
}

export function orderViewCounts(rows: readonly OrderListRow[], query: OrderQuery): Record<OrderView, number> {
  const left = matching(rows, query);
  const count = (view: OrderView) => left.filter(row => inOrderView(row, view)).length;
  return { all: left.length, unfulfilled: count("unfulfilled"), unpaid: count("unpaid"), open: count("open"), archived: count("archived") };
}

// Every row the view, the search and the filters leave, in the chosen order. Ties go to the newer order, then the code.
export function filterOrders(rows: readonly OrderListRow[], query: OrderQuery): OrderListRow[] {
  const left = matching(rows, query).filter(row => inOrderView(row, query.view));
  const newest = (a: OrderListRow, b: OrderListRow) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
  const compare: Record<OrderSort, (a: OrderListRow, b: OrderListRow) => number> = {
    newest,
    oldest: (a, b) => -newest(a, b),
    "total-desc": (a, b) => b.totalUsd - a.totalUsd,
    "total-asc": (a, b) => a.totalUsd - b.totalUsd,
    "customer-asc": (a, b) => byText(a.customerName, b.customerName),
    "customer-desc": (a, b) => byText(b.customerName, a.customerName),
  };
  return [...left].sort((a, b) => (compare[query.sort](a, b) || 0) || newest(a, b) || byText(a.code, b.code));
}

// Every tag in use, for the Tag filter, A to Z. Two spellings that differ only by case are one tag.
export function orderTags(rows: readonly Pick<OrderListRow, "tags">[]): string[] {
  const seen = new Map<string, string>();
  for (const row of rows) for (const tag of row.tags) if (!seen.has(fold(tag))) seen.set(fold(tag), tag);
  return [...seen.values()].sort(byText);
}

export const ORDER_COLUMNS: readonly ColumnChoice[] = [
  { id: "date", label: "Date", shown: true },
  { id: "customer", label: "Customer", shown: true },
  { id: "total", label: "Total", shown: true },
  { id: "payment", label: "Payment status", shown: true },
  { id: "fulfilment", label: "Fulfilment status", shown: true },
  { id: "items", label: "Items", shown: true },
  { id: "tracking", label: "Tracking", shown: false },
  { id: "tags", label: "Tags", shown: false },
  { id: "channel", label: "Channel", shown: false },
];

// ── The numbers above the table ──

export type OrderNumbers = {
  // Orders placed in the period, the cancelled ones among them, and the pieces on those that were not cancelled.
  orders: number; cancelled: number; items: number;
  // Of the orders placed in the period: how many have shipped (delivered ones included), and how many arrived.
  fulfilled: number; delivered: number;
  // What the orders that were not cancelled came to, in cents.
  salesCents: number;
  // Average hours from the order to its shipping, over the orders whose timeline has both. null: none has.
  fulfilHours: number | null;
};
export type OrderStats = OrderNumbers & { previous: OrderNumbers };

const DAY = 86_400_000;

function numbersBetween(rows: readonly OrderListRow[], after: number, until: number): OrderNumbers {
  const numbers: OrderNumbers = { orders: 0, cancelled: 0, items: 0, fulfilled: 0, delivered: 0, salesCents: 0, fulfilHours: null };
  let hours = 0;
  let timed = 0;
  for (const row of rows) {
    const at = Date.parse(row.createdAt);
    if (!(at > after && at <= until)) continue;
    numbers.orders += 1;
    if (row.status === "Cancelled") { numbers.cancelled += 1; continue; }
    numbers.items += row.items;
    numbers.salesCents += Math.round(row.totalUsd * 100);
    const state = fulfilmentOf(row.status);
    if (state === "fulfilled" || state === "delivered") numbers.fulfilled += 1;
    if (state === "delivered") numbers.delivered += 1;
    const shipped = row.shippedAt ? Date.parse(row.shippedAt) : NaN;
    if (Number.isFinite(shipped) && shipped >= at) { hours += (shipped - at) / 3_600_000; timed += 1; }
  }
  if (timed) numbers.fulfilHours = hours / timed;
  return numbers;
}

// The numbers for the last `days` days, and for the same number of days before them.
export function orderStats(rows: readonly OrderListRow[], now: number, days: number): OrderStats {
  return { ...numbersBetween(rows, now - days * DAY, now), previous: numbersBetween(rows, now - 2 * days * DAY, now - days * DAY) };
}

// How a number moved against the period before, as a whole percent. null when there is nothing to compare with.
export function changePercent(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return Math.round((current - previous) / previous * 100);
}

// "3 hours", "2 days", "1 day 6 hours": the time from order to shipping.
export function durationText(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "—";
  const whole = Math.max(0, Math.round(hours));
  if (whole < 1) return "Under 1 hour";
  const days = Math.floor(whole / 24);
  const rest = whole % 24;
  const part = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  if (!days) return part(rest, "hour");
  return rest && days < 7 ? `${part(days, "day")} ${part(rest, "hour")}` : part(days, "day");
}

// ── What the admin types ──

export const TAG_MAX = 40;
export const TAGS_MAX = 20;
export const NOTE_MAX = 2000;
export const COMMENT_MAX = 1000;
export const TRACKING_MAX = 60;
export const CARRIER_MAX = 40;
export const URL_MAX = 300;
export const BULK_MAX = 500;

// The carriers offered in Mark as fulfilled. link: the carrier's own tracking page for a number, where its address is
// known to take one. The admin can always paste another link, or choose Other and type the carrier's name.
export const CARRIERS: ReadonlyArray<{ id: string; label: string; link?: (code: string) => string }> = [
  { id: "FedEx", label: "FedEx", link: code => `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(code)}` },
  { id: "UPS", label: "UPS", link: code => `https://www.ups.com/track?tracknum=${encodeURIComponent(code)}` },
  { id: "USPS", label: "USPS", link: code => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(code)}` },
  { id: "DHL Express", label: "DHL Express", link: code => `https://www.dhl.com/en/express/tracking.html?AWB=${encodeURIComponent(code)}` },
  { id: "Delhivery", label: "Delhivery", link: code => `https://www.delhivery.com/track-v2/package/${encodeURIComponent(code)}` },
  { id: "Blue Dart", label: "Blue Dart" },
  { id: "DTDC", label: "DTDC" },
  { id: "India Post", label: "India Post" },
  { id: "Aramex", label: "Aramex" },
];
export function trackingLink(carrier: string, code: string): string {
  const known = CARRIERS.find(item => item.id === carrier);
  return known?.link && code ? known.link(code) : "";
}

export type Tracking = { carrier: string; trackingCode: string; trackingUrl: string };
type Read<T> = { values: T } | { error: string };
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const tidy = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";

// The carrier, the tracking number and the tracking link of a shipment. All three may be empty: a piece handed over
// in person has none. A number is letters, digits, spaces and hyphens; a link must be a web address.
export function readTracking(value: unknown): Read<Tracking> {
  const input = isRecord(value) ? value : {};
  for (const key of ["carrier", "trackingCode", "trackingUrl"]) if (input[key] != null && typeof input[key] !== "string") return { error: "Tracking details must be text." };
  const carrier = tidy(input.carrier);
  const trackingCode = tidy(input.trackingCode);
  const trackingUrl = typeof input.trackingUrl === "string" ? input.trackingUrl.trim() : "";
  if (carrier.length > CARRIER_MAX) return { error: `The carrier's name can be up to ${CARRIER_MAX} characters.` };
  if (/[<>]/.test(carrier)) return { error: "The carrier's name cannot contain < or >." };
  if (trackingCode.length > TRACKING_MAX) return { error: `A tracking number can be up to ${TRACKING_MAX} characters.` };
  if (trackingCode && !/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(trackingCode)) return { error: "A tracking number has only letters, digits, spaces and hyphens." };
  if (trackingUrl) {
    if (trackingUrl.length > URL_MAX) return { error: `A tracking link can be up to ${URL_MAX} characters.` };
    let url: URL | null = null;
    try { url = new URL(trackingUrl); } catch { url = null; }
    if (!url || (url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".")) return { error: "A tracking link starts with https:// and is the carrier's tracking page." };
  }
  return { values: { carrier, trackingCode, trackingUrl: trackingUrl || trackingLink(carrier, trackingCode) } };
}

// An order's tags: up to 20, each up to 40 characters, no commas. A tag typed twice (in any case) is kept once.
export function readTags(value: unknown): Read<string[]> {
  if (!Array.isArray(value) || value.some(tag => typeof tag !== "string")) return { error: "Tags must be a list of words." };
  const seen = new Map<string, string>();
  for (const raw of value as string[]) {
    const tag = tidy(raw);
    if (!tag) continue;
    if (tag.length > TAG_MAX) return { error: `A tag can be up to ${TAG_MAX} characters.` };
    if (/[,<>]/.test(tag)) return { error: "A tag cannot contain a comma, < or >." };
    if (!seen.has(fold(tag))) seen.set(fold(tag), tag);
  }
  if (seen.size > TAGS_MAX) return { error: `An order can have up to ${TAGS_MAX} tags.` };
  return { values: [...seen.values()] };
}

// The note on an order: plain text, line breaks kept.
export function readNote(value: unknown): Read<string> {
  if (typeof value !== "string") return { error: "The note must be text." };
  const note = value.replace(/\r\n?/g, "\n").trim();
  if (note.length > NOTE_MAX) return { error: `A note can be up to ${NOTE_MAX.toLocaleString("en-US")} characters.` };
  return { values: note };
}

// A comment on the timeline: plain text that says something.
export function readComment(value: unknown): Read<string> {
  if (typeof value !== "string") return { error: "Write a comment first." };
  const comment = value.replace(/\r\n?/g, "\n").trim();
  if (!comment) return { error: "Write a comment first." };
  if (comment.length > COMMENT_MAX) return { error: `A comment can be up to ${COMMENT_MAX.toLocaleString("en-US")} characters.` };
  return { values: comment };
}

// The orders a bulk action names: 1 to 500 ids, each once.
export function readOrderIds(value: unknown): Read<string[]> {
  if (!Array.isArray(value) || !value.length || value.some(id => typeof id !== "string" || !id)) return { error: "Choose at least one order." };
  const ids = [...new Set(value as string[])];
  if (ids.length > BULK_MAX) return { error: `Up to ${BULK_MAX} orders can be changed at once.` };
  return { values: ids };
}

// Tags added to an order that already has some: the old ones keep their place and spelling.
export function mergeTags(existing: readonly string[], added: readonly string[]): Read<string[]> {
  return readTags([...existing, ...added]);
}
