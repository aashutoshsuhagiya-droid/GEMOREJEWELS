import type { Metal } from "@/data/products";
import type { AdminProduct, Order, OrderItem, OrderStatus, RecordStatus } from "@/shared/admin-types";

// Stock is counted per product and metal (Admin → Inventory). This file decides everything about it that needs no
// database: the rows of a product, the status of a row, whether a metal can be bought, the metal of an order line,
// what open orders hold, whether an adjustment may be made, and whether a bag can be ordered. The server
// (src/lib/inventory-store.ts), the admin screens, the storefront and the tests all use it, so the rules live in one
// place. It has no runtime imports: callers hand it the metals a product offers (metalChoices) and the function
// that reads a metal name (parseMetal).
//
// The three quantities, as Shopify uses them:
//   Available: what can still be sold. The only number that is stored (AdminProduct.stockByMetal).
//   Committed: pieces on orders that have not shipped (Pending, Processing, Crafting). Computed from the orders.
//   On hand:   Available plus Committed.

export const STOCK_LIMIT = 100_000;
export const LOW_STOCK_DEFAULT = 5;
export const LOW_STOCK_LIMIT = 1_000;
export const NOTE_MAX_LENGTH = 200;

export type InventoryStatus = "No longer offered" | "Made to order" | "Out of stock" | "Low" | "In stock";
export type StockSettings = { continueSelling?: unknown; lowStockAt?: unknown };
export type StockRecord = StockSettings & { stock?: unknown; stockByMetal?: unknown };
// incoming: pieces on open purchase orders that have not arrived (src/lib/purchase-orders.ts). Not part of On hand.
export type InventoryRow = { metal: Metal; offered: boolean; available: number; committed: number; onHand: number; incoming: number; status: InventoryStatus };

const isPlainObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const formatted = (value: number) => value.toLocaleString("en-US");

// A stored quantity as a whole number. Old records could hold a fraction, a string or nothing at all.
export function wholeQuantity(value: unknown): number {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number)) return 0;
  return Math.max(-STOCK_LIMIT, Math.min(STOCK_LIMIT, Math.trunc(number)));
}

export const inventoryKey = (productId: string, metal: string) => `${productId}::${metal}`;

// "Low stock alert at": 5 when the product has none, 0 for a product that is never shown as low.
export function lowStockLevel(product: StockSettings): number {
  return isWhole(product.lowStockAt) && product.lowStockAt >= 0 && product.lowStockAt <= LOW_STOCK_LIMIT ? product.lowStockAt : LOW_STOCK_DEFAULT;
}

// Available for every metal that has a stored number. A record from before stock was counted per metal has only
// `stock`, and every metal it offers starts with that number. In a record with stockByMetal, a metal that is not
// listed has 0: that is a metal the admin added later.
export function storedAvailable(product: StockRecord, offered: readonly Metal[]): Partial<Record<Metal, number>> {
  if (isPlainObject(product.stockByMetal)) return Object.fromEntries(Object.entries(product.stockByMetal).map(([metal, quantity]) => [metal, wholeQuantity(quantity)]));
  return Object.fromEntries(offered.map(metal => [metal, wholeQuantity(product.stock)]));
}

// The one place that decides what a row is called.
export function inventoryStatus(row: { offered: boolean; available: number }, product: StockSettings): InventoryStatus {
  if (!row.offered) return "No longer offered";
  if (row.available <= 0) return product.continueSelling === true ? "Made to order" : "Out of stock";
  return row.available < lowStockLevel(product) ? "Low" : "In stock";
}

// A metal can be bought when there is stock, or when the product keeps selling without it (made to order).
export function canBuy(available: number, continueSelling: unknown): boolean {
  return available > 0 || continueSelling === true;
}

// One row for each metal the product is offered in, in the order given. Then one for each metal it is no longer
// offered in that still has pieces Available or Committed, so nothing is written off silently.
// A removed metal with pieces still Incoming stays a row too, so pieces received into it are not hidden.
export function inventoryRows(product: StockRecord, offered: readonly Metal[], committed: Partial<Record<Metal, number>> = {}, incoming: Partial<Record<Metal, number>> = {}): InventoryRow[] {
  const stored = storedAvailable(product, offered);
  const removed = ([...new Set([...Object.keys(stored), ...Object.keys(committed), ...Object.keys(incoming)])] as Metal[])
    .filter(metal => !offered.includes(metal) && ((stored[metal] ?? 0) !== 0 || (committed[metal] ?? 0) !== 0 || (incoming[metal] ?? 0) !== 0));
  return [...offered, ...removed].map(metal => {
    const row = { metal, offered: offered.includes(metal), available: stored[metal] ?? 0, committed: committed[metal] ?? 0, incoming: incoming[metal] ?? 0 };
    return { ...row, onHand: row.available + row.committed, status: inventoryStatus(row, product) };
  });
}

// AdminProduct.stock: what the offered metals have Available between them. A metal sold below 0 counts as 0.
export function stockTotal(product: StockRecord, offered: readonly Metal[]): number {
  const stored = storedAvailable(product, offered);
  return offered.reduce((sum, metal) => sum + Math.max(0, stored[metal] ?? 0), 0);
}

// The offered metals that cannot be bought. This, not the quantities, is what the storefront is told.
export function soldOutMetals(product: StockRecord, offered: readonly Metal[]): Metal[] {
  const stored = storedAvailable(product, offered);
  return offered.filter(metal => !canBuy(stored[metal] ?? 0, product.continueSelling));
}

// schema.org availability for the product page.
export type ProductAvailability = "InStock" | "BackOrder" | "OutOfStock";
export function productAvailability(product: StockRecord, offered: readonly Metal[]): ProductAvailability {
  const stored = storedAvailable(product, offered);
  if (offered.some(metal => (stored[metal] ?? 0) > 0)) return "InStock";
  return product.continueSelling === true ? "BackOrder" : "OutOfStock";
}

// ---- Orders ----

export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = ["Pending", "Processing", "Crafting"];
export const isOpenOrder = (status: unknown): boolean => OPEN_ORDER_STATUSES.includes(status as OrderStatus);

// The metal of an order line: its `metal` (written by checkout since stock is counted per metal), or the first part
// of its `variant` text that is a metal ("1.10ct · 18ct Rose Gold"), or the product's first offered metal.
export function orderLineMetal(item: Pick<OrderItem, "variant" | "metal">, parse: (text: string) => Metal | undefined, fallback?: Metal): Metal | undefined {
  const own = typeof item.metal === "string" ? parse(item.metal) : undefined;
  if (own) return own;
  for (const part of String(item.variant ?? "").split(" · ")) {
    const metal = parse(part.trim());
    if (metal) return metal;
  }
  return fallback;
}

export type OrderQuantity = { productId: string; metal: Metal; quantity: number };

// What an order holds of each product and metal. Two lines of one ring in one metal (two ring sizes) are one entry.
export function orderQuantities(items: readonly OrderItem[], metalOf: (item: OrderItem) => Metal | undefined): OrderQuantity[] {
  const totals = new Map<string, OrderQuantity>();
  for (const item of items) {
    const metal = metalOf(item);
    const quantity = Math.max(0, wholeQuantity(item.qty));
    if (!metal || !quantity) continue;
    const key = inventoryKey(item.productId, metal);
    totals.set(key, { productId: item.productId, metal, quantity: (totals.get(key)?.quantity ?? 0) + quantity });
  }
  return [...totals.values()];
}

export type CommittedHold = { orderId: string; code: string; status: OrderStatus; quantity: number };
// An open purchase order that holds Incoming: what it still has to come of one product and metal.
export type IncomingHoldRow = { purchaseOrderId: string; number: string; supplier: string; quantity: number; estimatedArrival: string | null };

// The open orders that hold pieces, by inventoryKey(productId, metal). Shipped, delivered and cancelled orders hold nothing.
export function committedHolds(orders: ReadonlyArray<Pick<Order, "id" | "code" | "status" | "items">>, metalOf: (item: OrderItem) => Metal | undefined): Map<string, CommittedHold[]> {
  const holds = new Map<string, CommittedHold[]>();
  for (const order of orders) {
    if (!isOpenOrder(order.status)) continue;
    for (const line of orderQuantities(order.items ?? [], metalOf)) {
      const key = inventoryKey(line.productId, line.metal);
      holds.set(key, [...(holds.get(key) ?? []), { orderId: order.id, code: order.code, status: order.status, quantity: line.quantity }]);
    }
  }
  return holds;
}

// Committed in each metal, by product id.
export function committedByProduct(orders: ReadonlyArray<Pick<Order, "status" | "items">>, metalOf: (item: OrderItem) => Metal | undefined): Map<string, Partial<Record<Metal, number>>> {
  const committed = new Map<string, Partial<Record<Metal, number>>>();
  for (const order of orders) {
    if (!isOpenOrder(order.status)) continue;
    for (const line of orderQuantities(order.items ?? [], metalOf)) {
      const metals = committed.get(line.productId) ?? {};
      metals[line.metal] = (metals[line.metal] ?? 0) + line.quantity;
      committed.set(line.productId, metals);
    }
  }
  return committed;
}

// A whole order posted to the generic admin route may not change what moves stock. Status changes go through the
// mark-paid, mark-shipped and cancel actions, which write the history.
export function orderWriteError(stored: Pick<Order, "status" | "items">, posted: { status?: unknown; items?: unknown }): string | null {
  if (posted.status !== stored.status) return "Use the Mark as shipped or Cancel order action to change an order's status, so the stock history stays right.";
  const shape = (items: unknown) => Array.isArray(items) ? JSON.stringify(items.map(item => isPlainObject(item) ? [item.productId, item.variant, item.qty, item.lineTotal, item.hsnCode, item.metal ?? null] : item)) : "";
  if (shape(posted.items) !== shape(stored.items)) return "The pieces on an order cannot be changed, because its stock is already counted.";
  return null;
}

// ---- Checkout ----

export type CheckoutLine = { productId: string; name: string; metal: Metal; quantity: number; available: number; continueSelling?: unknown };

// Why a bag cannot be ordered, or null when it can. Lines of one product in one metal are added together, whatever
// their ring size or diamond size. A line in another metal is counted on its own.
export function checkoutStockProblem(lines: readonly CheckoutLine[]): string | null {
  const wanted = new Map<string, CheckoutLine>();
  for (const line of lines) {
    const key = inventoryKey(line.productId, line.metal);
    wanted.set(key, { ...line, quantity: (wanted.get(key)?.quantity ?? 0) + line.quantity });
  }
  for (const line of wanted.values()) {
    if (line.continueSelling === true || line.quantity <= line.available) continue;
    return line.available <= 0 ? `${line.name} in ${line.metal} is sold out.` : `Only ${line.available} of ${line.name} in ${line.metal} can be ordered.`;
  }
  return null;
}

// ---- Changing stock ----

// incoming is the change to Incoming that a purchase order makes. Like Committed it is never stored: the caller writes
// the purchase order first, and changeStock reads the "after" back. It is optional, so order changes leave it out.
export type StockChange = { productId: string; metal: Metal; available: number; committed: number; incoming?: number };

// Changes to one product and metal added together, so an order writes one history entry for each.
export function mergeStockChanges(changes: readonly StockChange[]): StockChange[] {
  const merged = new Map<string, StockChange>();
  for (const change of changes) {
    const key = inventoryKey(change.productId, change.metal);
    const earlier = merged.get(key);
    const incoming = earlier?.incoming !== undefined || change.incoming !== undefined ? { incoming: (earlier?.incoming ?? 0) + (change.incoming ?? 0) } : {};
    merged.set(key, { ...change, available: (earlier?.available ?? 0) + change.available, committed: (earlier?.committed ?? 0) + change.committed, ...incoming });
  }
  return [...merged.values()];
}

// The product's new record, built once with every metal's change in it. Two lines of one piece in two metals both
// start from the same stored record, so writing them one after the other would undo the first.
export function applyStockChanges<T extends StockRecord>(product: T, offered: readonly Metal[], changes: ReadonlyArray<Pick<StockChange, "metal" | "available">>): T & { stock: number; stockByMetal: Partial<Record<Metal, number>> } {
  const stockByMetal = { ...storedAvailable(product, offered) };
  for (const change of changes) stockByMetal[change.metal] = (stockByMetal[change.metal] ?? 0) + change.available;
  const next = { ...product, stockByMetal };
  return { ...next, stock: stockTotal(next, offered) };
}

// A saved product keeps its stored quantities whatever a request sends: the product editor, the Products list and
// older screens post whole records they loaded earlier. Only `stock` is worked out again, because the offered
// metals may have changed.
export function keepStoredStock<T extends StockRecord>(posted: T, stored: StockRecord, storedOffered: readonly Metal[], offered: readonly Metal[]): T & { stock: number; stockByMetal: Partial<Record<Metal, number>> } {
  const next = { ...posted, stockByMetal: storedAvailable(stored, storedOffered) };
  return { ...next, stock: stockTotal(next, offered) };
}

// ---- Adjustments ----

export const ADJUSTMENT_REASONS = [
  { name: "Stock received", direction: "up" },
  { name: "Returned by customer", direction: "up" },
  { name: "Stock count correction", direction: "both" },
  { name: "Damaged", direction: "down" },
  { name: "Lost or stolen", direction: "down" },
  { name: "Sample or gift", direction: "down" },
  { name: "Other", direction: "both" },
] as const;
export type AdjustmentReason = typeof ADJUSTMENT_REASONS[number]["name"];
// The reason that must come with a note saying what happened.
export const NOTE_REQUIRED_REASON: AdjustmentReason = "Other";

// An adjustment either changes Available by an amount, or sets a new Available. A new Available comes with the
// Available the admin was looking at, so a sale in the meantime is not overwritten.
export type AdjustmentRequest = { reason?: unknown; amount?: unknown; newAvailable?: unknown; seenAvailable?: unknown; note?: unknown };
export type AdjustmentCheck =
  | { ok: true; reason: AdjustmentReason; note: string; change: number; available: number; onHand: number }
  | { ok: false; error: string; stale?: true };

const refused = (error: string): AdjustmentCheck => ({ ok: false, error });

// Whether an adjustment may be made to a row that now has these quantities, and what it would leave.
export function checkAdjustment(request: AdjustmentRequest, current: { available: number; committed: number }): AdjustmentCheck {
  const reason = ADJUSTMENT_REASONS.find(item => item.name === request.reason);
  if (!reason) return refused("Choose a reason for this change.");

  if (request.note !== undefined && request.note !== null && typeof request.note !== "string") return refused("The note must be text.");
  const note = typeof request.note === "string" ? request.note.trim() : "";
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(note)) return refused("The note must be one line of plain text.");
  if ([...note].length > NOTE_MAX_LENGTH) return refused(`The note can be up to ${NOTE_MAX_LENGTH} characters.`);
  if (reason.name === NOTE_REQUIRED_REASON && !note) return refused(`Add a note saying what happened when the reason is "${NOTE_REQUIRED_REASON}".`);

  const byAmount = request.amount !== undefined && request.amount !== null;
  const byNew = request.newAvailable !== undefined && request.newAvailable !== null;
  if (byAmount === byNew) return refused("Enter either an amount to adjust by or a new Available quantity.");

  let change: number;
  if (byAmount) {
    if (!isWhole(request.amount)) return refused("Enter the amount as a whole number, such as 3 or -2.");
    if (request.amount === 0) return refused("Enter an amount other than 0.");
    change = request.amount;
  } else {
    if (!isWhole(request.newAvailable)) return refused("Enter the new Available as a whole number.");
    if (!isWhole(request.seenAvailable)) return refused("Send the Available quantity you were looking at with the new one.");
    if (request.seenAvailable !== current.available) return { ok: false, stale: true, error: `Available changed to ${formatted(current.available)} while you were editing. Check the numbers and try again.` };
    if (request.newAvailable === current.available) return refused(`Available is already ${formatted(current.available)}.`);
    change = request.newAvailable - current.available;
  }

  if (reason.direction === "up" && change < 0) return refused(`"${reason.name}" adds stock, so it cannot lower Available. Choose another reason to take stock off.`);
  if (reason.direction === "down" && change > 0) return refused(`"${reason.name}" takes stock off, so it cannot raise Available. Choose another reason to add stock.`);

  const available = current.available + change;
  if (Math.abs(available) > STOCK_LIMIT) return refused(`Available must stay between -${formatted(STOCK_LIMIT)} and ${formatted(STOCK_LIMIT)}.`);
  const onHand = available + current.committed;
  if (change < 0 && onHand < 0) return refused(`That would leave On hand at ${formatted(onHand)}. ${formatted(current.committed)} committed to open orders and ${formatted(current.available)} available make ${formatted(current.available + current.committed)} on hand, so no more than that can be taken off.`);

  return { ok: true, reason: reason.name, note, change, available, onHand };
}

// ---- Product settings and opening stock ----

// Why a product's two stock settings cannot be saved, or null when they can.
export function stockSettingsError(value: StockSettings): string | null {
  if (value.continueSelling !== undefined && typeof value.continueSelling !== "boolean") return "Continue selling when out of stock must be on or off.";
  if (value.lowStockAt !== undefined && !(isWhole(value.lowStockAt) && value.lowStockAt >= 0 && value.lowStockAt <= LOW_STOCK_LIMIT)) return `Low stock alert at must be a whole number from 0 to ${formatted(LOW_STOCK_LIMIT)}.`;
  return null;
}

// Why a new product's opening stock cannot be saved, or null when it can. A saved product's quantities are changed
// on Admin → Inventory only, so this is checked for a new product alone.
export function openingStockError(stockByMetal: unknown, offered: readonly Metal[]): string | null {
  if (stockByMetal === undefined) return null;
  if (!isPlainObject(stockByMetal)) return "Opening stock must be a list of metals and quantities.";
  for (const [metal, quantity] of Object.entries(stockByMetal)) {
    if (!(offered as readonly string[]).includes(metal)) return `${metal} has an opening stock but is not one of the metals this piece is offered in.`;
    if (!(isWhole(quantity) && quantity >= 0 && quantity <= STOCK_LIMIT)) return `Opening stock for ${metal} must be a whole number from 0 to ${formatted(STOCK_LIMIT)}.`;
  }
  return null;
}

// ---- The history ----

export const INVENTORY_EVENTS = [
  "Starting balance", "Opening stock", "Adjustment", "Order placed", "Order shipped",
  "Order cancelled, pieces put back", "Order cancelled, pieces not put back", "Product deleted",
  // Admin → Purchase orders. "placed", "changed" and "closed" change Incoming only.
  "Purchase order placed", "Purchase order changed", "Purchase order received", "Purchase order closed",
] as const;
export type InventoryEvent = typeof INVENTORY_EVENTS[number];
export const isInventoryEvent = (value: unknown): value is InventoryEvent => INVENTORY_EVENTS.includes(value as InventoryEvent);

export const CHECKOUT_ACTOR = "Storefront checkout";
export const SYSTEM_ACTOR = "System";

export type QuantityChange = { change: number; after: number };
// One entry of the history. The product name, SKU and metal are kept as text, so an entry still reads after the
// product is renamed or deleted.
export type InventoryLogEntry = {
  id: number; at: string; productId: string; productName: string; sku: string; metal: string;
  event: InventoryEvent; reason: string | null; note: string | null; orderId: string | null; orderCode: string | null; actor: string;
  available: QuantityChange; committed: QuantityChange; onHand: QuantityChange;
  // Entries written before purchase orders existed read Incoming 0 and 0, which is what it was.
  incoming: QuantityChange; purchaseOrderId: string | null; purchaseOrderNumber: string | null;
};

// One row of Admin → Inventory.
export type InventoryListRow = InventoryRow & {
  id: string; productId: string; productName: string; slug: string; sku: string; image: string;
  productStatus: RecordStatus; holds: CommittedHold[]; incomingHolds: IncomingHoldRow[];
};

// What Admin → Inventory needs of a product record to list its rows.
export type InventoryProduct = Pick<AdminProduct, "id" | "name" | "slug" | "sku" | "status" | "images"> & StockRecord;

// ---- CSV ----

// Spreadsheet programs run a cell that starts with = + - or @ as a formula. A product name, a note or an email is
// typed by a person, so such a text cell gets an apostrophe in front and opens as text. Numbers are not passed
// through this: a negative quantity stays a number.
export function csvSafeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
