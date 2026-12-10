// Discounts, as Shopify's Discounts section has them: amount off products, buy X get Y, amount off order and free
// shipping, by code or automatic, combined as each one allows.
//
// Every rule is here: what a save accepts, the status, moving the records from before this change, how a bag is
// priced, and the words the admin and the bag show. The server's side (reading and writing, the membership of a
// collection, counting uses) is src/lib/discount-store.ts. The browser never works out a discount: it shows the
// server's figures.
//
// Keep this module free of imports so tests/domain.test.mjs can load it directly. Inside the pricing, money is whole
// cents. USD amounts are turned into cents once, at the edge.

// ── The record ──
// src/shared/admin-types.ts names it Discount for the rest of the site. Money is in USD.

export type DiscountType = "amount-off-products" | "buy-x-get-y" | "amount-off-order" | "free-shipping";
export type DiscountMethod = "code" | "automatic";
// A built-in page is named by its slug, any other collection by its record's id. Never by a bare string: the record
// "ready-to-ship" and the built-in page "ready-to-ship" share one.
export type CollectionRef = { builtIn: string } | { id: string };
export type DiscountItems = { kind: "products"; productIds: string[] } | { kind: "collections"; collections: CollectionRef[] };
export type DiscountValue = { kind: "percentage"; percent: number } | { kind: "fixed"; amount: number; oncePerOrder: boolean };
export type DiscountBuys = { requirement: "quantity"; quantity: number; items: DiscountItems } | { requirement: "amount"; amount: number; items: DiscountItems };
export type DiscountGetsValue = { kind: "percentage"; percent: number } | { kind: "amount-off-each"; amount: number } | { kind: "free" };
export type DiscountGets = { quantity: number; items: DiscountItems; maxUsesPerOrder: number | null; value: DiscountGetsValue };
export type DiscountEligibility = { kind: "all" } | { kind: "segments"; tags: string[] } | { kind: "customers"; customerIds: string[] };
export type DiscountMinimum = { kind: "none" } | { kind: "amount"; amount: number } | { kind: "quantity"; quantity: number };
export type Discount = {
  id: string;
  type: DiscountType;                    // fixed once saved
  method: DiscountMethod;                // fixed once saved
  code: string;                          // code method: stored in capitals. Automatic: ""
  title: string;                         // automatic: shown to shoppers. Code method: ""
  value?: DiscountValue;                 // amount off products and amount off order
  appliesTo?: DiscountItems;             // amount off products
  buys?: DiscountBuys;                   // buy X get Y
  gets?: DiscountGets;                   // buy X get Y
  eligibility: DiscountEligibility;
  minimum: DiscountMinimum;              // always none on buy X get Y
  usageLimit: number | null;             // code method only
  oncePerCustomer: boolean;              // code method only
  combinesWith: { product: boolean; order: boolean; shipping: boolean };
  startsAt: string;                      // ISO, UTC
  endsAt: string | null;                 // ISO, UTC, after startsAt
  tags: string[];                        // the admin's own labels, never shown to shoppers
  used: number;                          // orders placed with it. Only checkout changes it
  createdAt: string;
  editedAt: string;                      // changes on admin saves only, so checkout's writes never make a save stale
  baseCurrency: "USD";
};
// What an order keeps of each discount it used. A Free shipping discount has amount 0.
export type OrderDiscount = { id: string; label: string; method: DiscountMethod; type: DiscountType; amount: number };

// ── Names ──

export type DiscountKind = "product" | "order" | "shipping";
export type DiscountStatus = "active" | "scheduled" | "expired";

export const DISCOUNT_TYPES: readonly DiscountType[] = ["amount-off-products", "buy-x-get-y", "amount-off-order", "free-shipping"];

export const DISCOUNT_TYPE_INFO: Record<DiscountType, { name: string; line: string; kind: DiscountKind }> = {
  "amount-off-products": { name: "Amount off products", line: "Discount specific products or collections of products", kind: "product" },
  "buy-x-get-y": { name: "Buy X get Y", line: "Discount specific products or collections of products", kind: "product" },
  "amount-off-order": { name: "Amount off order", line: "Discount the total order amount", kind: "order" },
  "free-shipping": { name: "Free shipping", line: "Offer free shipping on an order", kind: "shipping" },
};

export const DISCOUNT_KIND_NAMES: Record<DiscountKind, string> = { product: "Product discount", order: "Order discount", shipping: "Shipping discount" };
export const DISCOUNT_STATUS_NAMES: Record<DiscountStatus, string> = { active: "Active", scheduled: "Scheduled", expired: "Expired" };

export const isDiscountType = (value: unknown): value is DiscountType => typeof value === "string" && (DISCOUNT_TYPES as readonly string[]).includes(value);
export const discountKind = (discount: Pick<Discount, "type">): DiscountKind => DISCOUNT_TYPE_INFO[discount.type].kind;
// What the shopper sees: an automatic discount by its title, a code by itself.
export const discountLabel = (discount: Pick<Discount, "method" | "code" | "title">) => discount.method === "automatic" ? discount.title : discount.code;

export const DISCOUNT_LIMITS = {
  codeMin: 3, codeMax: 40, titleMax: 80,
  percentMax: 100, amountMax: 1_000_000, quantityMax: 100,
  itemsMax: 100, customersMax: 100, segmentsMax: 20, tagLength: 40, adminTagsMax: 20,
  usageLimitMax: 1_000_000, maxUsesPerOrderMax: 100,
  codesPerOrder: 5,
} as const;

// The characters of a random code: no 0/O, 1/I, so it reads back without mistakes.
export const RANDOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RANDOM_CODE_LENGTH = 12;

// 32 characters, so a byte modulo 32 is unbiased. `bytes` is crypto.getRandomValues(new Uint8Array(12)).
export function randomDiscountCode(bytes: Uint8Array): string {
  return Array.from(bytes.slice(0, RANDOM_CODE_LENGTH), byte => RANDOM_CODE_ALPHABET[byte % RANDOM_CODE_ALPHABET.length]).join("");
}

// ── Status ──

// Worked out, never stored: Scheduled before the start, Expired from the end on, Active in between.
export function discountStatus(discount: Pick<Discount, "startsAt" | "endsAt">, now: number): DiscountStatus {
  if (now < Date.parse(discount.startsAt)) return "scheduled";
  if (discount.endsAt !== null && now >= Date.parse(discount.endsAt)) return "expired";
  return "active";
}

// The last day a discount works, as a UTC date (YYYY-MM-DD): the day of the moment before it ends. A record moved
// from the old shape ends at 00:00 UTC the day after its old expiry date, so this gives that date back.
export function discountEndDay(endsAt: string | null): string | null {
  if (!endsAt) return null;
  const end = Date.parse(endsAt);
  return Number.isFinite(end) ? new Date(end - 1).toISOString().slice(0, 10) : null;
}

// ── Money ──

const isWholeHundredths = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
export const toCents = (usd: number) => Math.round(usd * 100);
export const fromCents = (cents: number) => cents / 100;
// cents × percent / 100, rounded half up. The percent has up to two decimals, so it is counted in hundredths.
export const percentOf = (cents: number, percent: number) => Math.floor((cents * Math.round(percent * 100) + 5000) / 10000);

const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const usdText = (usd: number) => usdFormat.format(usd);

// ── What a save accepts ──

export type DiscountField =
  | "type" | "method" | "code" | "title" | "value" | "appliesTo"
  | "buysQuantity" | "buysAmount" | "buysItems" | "getsQuantity" | "getsItems" | "getsValue" | "maxUsesPerOrder"
  | "eligibility" | "minimum" | "usageLimit" | "combinesWith" | "tags" | "startsAt" | "endsAt";
export type DiscountErrors = Partial<Record<DiscountField, string>>;

export type DiscountCheckContext = {
  id: string;                                   // the record's id: the stored one, or a new one
  stored?: Discount;                            // the record as it is saved now, for an edit
  takenCodes: ReadonlySet<string>;              // every other discount's code, in capitals
  productExists: (id: string) => boolean;
  collectionExists: (ref: CollectionRef) => boolean;
  customerExists: (id: string) => boolean;
  now: string;                                  // ISO: the time of the save
};

export type DiscountCheck = { discount: Discount; errors: null } | { discount: null; errors: DiscountErrors };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isWhole = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
const isPercent = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= DISCOUNT_LIMITS.percentMax && isWholeHundredths(value);
const isAmount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= DISCOUNT_LIMITS.amountMax && isWholeHundredths(value);
const roundHundredths = (value: number) => Math.round(value * 100) / 100;
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

export const CODE_PATTERN = /^[A-Za-z0-9_-]+$/;
export const DISCOUNT_MESSAGES = {
  percent: "Enter a percentage more than 0 and at most 100, with up to 2 decimals.",
  amount: "Enter an amount more than $0.00 and at most $1,000,000.00, with up to 2 decimals.",
  quantity: "Enter a whole number from 1 to 100.",
  usageLimit: "Enter a whole number from 1 to 1,000,000.",
} as const;

export const collectionRefKey = (ref: CollectionRef) => "builtIn" in ref ? `built-in:${ref.builtIn}` : `id:${ref.id}`;

function readCollectionRef(value: unknown): CollectionRef | null {
  if (!isRecord(value)) return null;
  if (typeof value.builtIn === "string" && value.builtIn && value.id === undefined) return { builtIn: value.builtIn };
  if (typeof value.id === "string" && value.id && value.builtIn === undefined) return { id: value.id };
  return null;
}

// A products or collections list: 1 to 100, each one that exists, each once.
function readItems(value: unknown, context: DiscountCheckContext): { items: DiscountItems; error?: undefined } | { error: string; items?: undefined } {
  if (!isRecord(value) || (value.kind !== "products" && value.kind !== "collections")) return { error: "Choose products or collections." };
  if (value.kind === "products") {
    if (!Array.isArray(value.productIds) || value.productIds.some(id => typeof id !== "string")) return { error: "Choose at least one product." };
    const productIds = [...new Set(value.productIds as string[])];
    if (!productIds.length) return { error: "Choose at least one product." };
    if (productIds.length > DISCOUNT_LIMITS.itemsMax) return { error: `Choose ${DISCOUNT_LIMITS.itemsMax} products at most.` };
    if (productIds.some(id => !context.productExists(id))) return { error: "One of the chosen products no longer exists. Remove it and save again." };
    return { items: { kind: "products", productIds } };
  }
  if (!Array.isArray(value.collections)) return { error: "Choose at least one collection." };
  const refs = value.collections.map(readCollectionRef);
  if (refs.some(ref => ref === null)) return { error: "Choose at least one collection." };
  const seen = new Set<string>();
  const collections = (refs as CollectionRef[]).filter(ref => { const key = collectionRefKey(ref); if (seen.has(key)) return false; seen.add(key); return true; });
  if (!collections.length) return { error: "Choose at least one collection." };
  if (collections.length > DISCOUNT_LIMITS.itemsMax) return { error: `Choose ${DISCOUNT_LIMITS.itemsMax} collections at most.` };
  if (collections.some(ref => !context.collectionExists(ref))) return { error: "One of the chosen collections no longer exists. Remove it and save again." };
  return { items: { kind: "collections", collections } };
}

function readTags(value: unknown, max: number, what: string): { tags: string[]; error?: undefined } | { error: string; tags?: undefined } {
  if (!Array.isArray(value) || value.some(tag => typeof tag !== "string")) return { error: `Choose ${what}.` };
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value as string[]) {
    const tag = oneLine(raw);
    if (!tag || [...tag].length > DISCOUNT_LIMITS.tagLength) return { error: `Each ${what === "tags" ? "tag" : "segment"} has 1 to ${DISCOUNT_LIMITS.tagLength} characters.` };
    if (seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    tags.push(tag);
  }
  if (tags.length > max) return { error: `Choose ${max} ${what} at most.` };
  return { tags };
}

const validDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));

// Reads a discount as the editor or a request sends it. Anything outside the rules is refused at its field with a
// message. `used` and `createdAt` always come from the stored record, never from the request.
export function checkDiscount(input: unknown, context: DiscountCheckContext): DiscountCheck {
  const value = isRecord(input) ? input : {};
  const errors: DiscountErrors = {};
  const stored = context.stored;

  const type = stored ? stored.type : value.type;
  const method = stored ? stored.method : value.method;
  if (stored && value.type !== undefined && value.type !== stored.type) errors.type = "The type can't change after the first save.";
  if (stored && value.method !== undefined && value.method !== stored.method) errors.method = "The method can't change after the first save.";
  if (!isDiscountType(type)) errors.type = "Choose a discount type.";
  if (method !== "code" && method !== "automatic") errors.method = "Choose Discount code or Automatic discount.";
  if (!isDiscountType(type) || (method !== "code" && method !== "automatic")) return { discount: null, errors };

  // The code, or the title.
  let code = "";
  let title = "";
  if (method === "code") {
    const typed = typeof value.code === "string" ? value.code.trim() : "";
    // A code saved before this change keeps its characters until someone changes it.
    const keepsStored = Boolean(stored && stored.code && typed.toUpperCase() === stored.code.toUpperCase());
    code = keepsStored ? stored!.code : typed.toUpperCase();
    if (!typed) errors.code = "Enter a discount code.";
    else if (!keepsStored && (typed.length < DISCOUNT_LIMITS.codeMin || typed.length > DISCOUNT_LIMITS.codeMax)) errors.code = `Use ${DISCOUNT_LIMITS.codeMin} to ${DISCOUNT_LIMITS.codeMax} characters.`;
    else if (!keepsStored && !CODE_PATTERN.test(typed)) errors.code = "Use only letters, numbers, - and _.";
    else if (context.takenCodes.has(code.toUpperCase())) errors.code = "Another discount already uses this code.";
  } else {
    title = typeof value.title === "string" ? oneLine(value.title) : "";
    if (!title) errors.title = "Enter a title.";
    else if ([...title].length > DISCOUNT_LIMITS.titleMax) errors.title = `Use ${DISCOUNT_LIMITS.titleMax} characters at most.`;
  }

  // The value.
  let discountValue: DiscountValue | undefined;
  if (type === "amount-off-products" || type === "amount-off-order") {
    const raw = isRecord(value.value) ? value.value : {};
    if (raw.kind === "percentage") {
      if (isPercent(raw.percent)) discountValue = { kind: "percentage", percent: roundHundredths(raw.percent) };
      else errors.value = DISCOUNT_MESSAGES.percent;
    } else if (raw.kind === "fixed") {
      // Off the order it is taken once. Off products, the admin chooses once per order or off each piece.
      if (isAmount(raw.amount)) discountValue = { kind: "fixed", amount: roundHundredths(raw.amount), oncePerOrder: type === "amount-off-order" ? true : raw.oncePerOrder === true };
      else errors.value = DISCOUNT_MESSAGES.amount;
    } else errors.value = "Choose Percentage or Fixed amount.";
  }

  let appliesTo: DiscountItems | undefined;
  if (type === "amount-off-products") {
    const read = readItems(value.appliesTo, context);
    if (read.error !== undefined) errors.appliesTo = read.error; else appliesTo = read.items;
  }

  let buys: DiscountBuys | undefined;
  let gets: DiscountGets | undefined;
  if (type === "buy-x-get-y") {
    const rawBuys = isRecord(value.buys) ? value.buys : {};
    const buysItems = readItems(rawBuys.items, context);
    if (buysItems.error !== undefined) errors.buysItems = buysItems.error;
    if (rawBuys.requirement === "amount") {
      if (!isAmount(rawBuys.amount)) errors.buysAmount = DISCOUNT_MESSAGES.amount;
      else if (buysItems.items) buys = { requirement: "amount", amount: roundHundredths(rawBuys.amount), items: buysItems.items };
    } else if (rawBuys.requirement === "quantity") {
      if (!isWhole(rawBuys.quantity, 1, DISCOUNT_LIMITS.quantityMax)) errors.buysQuantity = DISCOUNT_MESSAGES.quantity;
      else if (buysItems.items) buys = { requirement: "quantity", quantity: rawBuys.quantity, items: buysItems.items };
    } else errors.buysQuantity = "Choose Minimum quantity of items or Minimum purchase amount.";

    const rawGets = isRecord(value.gets) ? value.gets : {};
    const getsItems = readItems(rawGets.items, context);
    if (getsItems.error !== undefined) errors.getsItems = getsItems.error;
    if (!isWhole(rawGets.quantity, 1, DISCOUNT_LIMITS.quantityMax)) errors.getsQuantity = DISCOUNT_MESSAGES.quantity;
    const rawValue = isRecord(rawGets.value) ? rawGets.value : {};
    let getsValue: DiscountGetsValue | undefined;
    if (rawValue.kind === "percentage") { if (isPercent(rawValue.percent)) getsValue = { kind: "percentage", percent: roundHundredths(rawValue.percent) }; else errors.getsValue = DISCOUNT_MESSAGES.percent; }
    else if (rawValue.kind === "amount-off-each") { if (isAmount(rawValue.amount)) getsValue = { kind: "amount-off-each", amount: roundHundredths(rawValue.amount) }; else errors.getsValue = DISCOUNT_MESSAGES.amount; }
    else if (rawValue.kind === "free") getsValue = { kind: "free" };
    else errors.getsValue = "Choose Percentage, Amount off each or Free.";
    const maxUses = rawGets.maxUsesPerOrder ?? null;
    if (maxUses !== null && !isWhole(maxUses, 1, DISCOUNT_LIMITS.maxUsesPerOrderMax)) errors.maxUsesPerOrder = DISCOUNT_MESSAGES.quantity;
    if (getsItems.items && getsValue && isWhole(rawGets.quantity, 1, DISCOUNT_LIMITS.quantityMax) && !errors.maxUsesPerOrder) {
      gets = { quantity: rawGets.quantity, items: getsItems.items, maxUsesPerOrder: maxUses as number | null, value: getsValue };
    }
  }

  // Who.
  let eligibility: DiscountEligibility = { kind: "all" };
  const rawEligibility = isRecord(value.eligibility) ? value.eligibility : { kind: "all" };
  if (rawEligibility.kind === "segments") {
    const read = readTags(rawEligibility.tags, DISCOUNT_LIMITS.segmentsMax, "segments");
    if (read.error !== undefined) errors.eligibility = read.error;
    else if (!read.tags.length) errors.eligibility = "Choose at least one customer segment.";
    else eligibility = { kind: "segments", tags: read.tags };
  } else if (rawEligibility.kind === "customers") {
    const ids = Array.isArray(rawEligibility.customerIds) && rawEligibility.customerIds.every(id => typeof id === "string") ? [...new Set(rawEligibility.customerIds as string[])] : null;
    if (!ids || !ids.length) errors.eligibility = "Choose at least one customer.";
    else if (ids.length > DISCOUNT_LIMITS.customersMax) errors.eligibility = `Choose ${DISCOUNT_LIMITS.customersMax} customers at most.`;
    else if (ids.some(id => !context.customerExists(id))) errors.eligibility = "One of the chosen customers no longer exists. Remove them and save again.";
    else eligibility = { kind: "customers", customerIds: ids };
  } else if (rawEligibility.kind !== "all") errors.eligibility = "Choose who can use this discount.";

  // The minimum. Buy X get Y has its own requirement instead.
  let minimum: DiscountMinimum = { kind: "none" };
  if (type !== "buy-x-get-y") {
    const raw = isRecord(value.minimum) ? value.minimum : { kind: "none" };
    if (raw.kind === "amount") { if (isAmount(raw.amount)) minimum = { kind: "amount", amount: roundHundredths(raw.amount) }; else errors.minimum = DISCOUNT_MESSAGES.amount; }
    else if (raw.kind === "quantity") { if (isWhole(raw.quantity, 1, DISCOUNT_LIMITS.quantityMax)) minimum = { kind: "quantity", quantity: raw.quantity }; else errors.minimum = DISCOUNT_MESSAGES.quantity; }
    else if (raw.kind !== "none") errors.minimum = "Choose a minimum purchase requirement.";
  }

  // Uses. Automatic discounts have neither, whatever the request says.
  let usageLimit: number | null = null;
  let oncePerCustomer = false;
  if (method === "code") {
    const raw = value.usageLimit ?? null;
    if (raw !== null && !isWhole(raw, 1, DISCOUNT_LIMITS.usageLimitMax)) errors.usageLimit = DISCOUNT_MESSAGES.usageLimit;
    else usageLimit = raw as number | null;
    oncePerCustomer = value.oncePerCustomer === true;
  }

  const rawCombines = isRecord(value.combinesWith) ? value.combinesWith : {};
  const combinesWith = { product: rawCombines.product === true, order: rawCombines.order === true, shipping: rawCombines.shipping === true };

  const adminTags = readTags(value.tags ?? [], DISCOUNT_LIMITS.adminTagsMax, "tags");
  if (adminTags.error !== undefined) errors.tags = adminTags.error;

  let startsAt = "";
  let endsAt: string | null = null;
  if (!validDate(value.startsAt)) errors.startsAt = "Enter a start date and time.";
  else startsAt = new Date(value.startsAt).toISOString();
  if (value.endsAt !== null && value.endsAt !== undefined) {
    if (!validDate(value.endsAt)) errors.endsAt = "Enter an end date and time, or remove the end date.";
    else {
      endsAt = new Date(value.endsAt).toISOString();
      if (startsAt && Date.parse(endsAt) <= Date.parse(startsAt)) errors.endsAt = "The end must be after the start.";
    }
  }

  if (Object.keys(errors).length) return { discount: null, errors };
  const discount: Discount = {
    id: context.id,
    type, method, code, title,
    ...(discountValue ? { value: discountValue } : {}),
    ...(appliesTo ? { appliesTo } : {}),
    ...(buys ? { buys } : {}),
    ...(gets ? { gets } : {}),
    eligibility, minimum, usageLimit, oncePerCustomer, combinesWith,
    startsAt, endsAt,
    tags: adminTags.tags ?? [],
    used: stored?.used ?? 0,
    createdAt: stored?.createdAt ?? context.now,
    editedAt: context.now,
    baseCurrency: "USD",
  };
  return { discount, errors: null };
}

// ── Records from before this change ──

export type LegacyDiscount = {
  id: string; code: string; type: "percentage" | "fixed" | "shipping"; value: number; scope: "sitewide" | "category" | "product"; scopeId?: string;
  expiresAt: string; usageCount: number; usageCap: number; status: "active" | "scheduled" | "expired"; baseCurrency?: "USD";
};

// The old shape has a scope and no method. A record in the new shape is left alone.
export const isLegacyDiscount = (value: unknown): value is LegacyDiscount => isRecord(value) && "scope" in value && !("method" in value);

export type LegacyContext = {
  now: string;
  products: ReadonlyArray<{ id: string; slug: string }>;
  collections: ReadonlyArray<{ id: string; slug: string }>;
  isBuiltInSlug: (slug: string) => boolean;
};

// The old expiry date was read as the start of that day in UTC, so a code stopped a day early. The new end is the day
// after, at 00:00 UTC: the code runs through the date it showed.
export function legacyEnd(expiresAt: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiresAt ?? "");
  if (!match) return null;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + 1)).toISOString();
}

export function migrateLegacyDiscount(old: LegacyDiscount, context: LegacyContext): Discount {
  const usageLimit = Number.isFinite(old.usageCap) ? Math.max(1, Math.round(old.usageCap)) : null;
  const base = {
    id: old.id, method: "code" as DiscountMethod, code: String(old.code ?? "").toUpperCase(), title: "",
    eligibility: { kind: "all" } as DiscountEligibility, minimum: { kind: "none" } as DiscountMinimum,
    usageLimit, oncePerCustomer: false,
    // Today one code is the most an order holds.
    combinesWith: { product: false, order: false, shipping: false },
    startsAt: context.now,
    // A record stored as expired or scheduled ends now, so checkout still refuses it.
    endsAt: old.status === "active" ? legacyEnd(old.expiresAt) : context.now,
    tags: [] as string[], used: Number.isFinite(old.usageCount) ? Math.max(0, Math.round(old.usageCount)) : 0,
    createdAt: context.now, editedAt: context.now, baseCurrency: "USD" as const,
  };
  if (old.type === "shipping") return { ...base, type: "free-shipping" };
  const value: DiscountValue = old.type === "percentage" ? { kind: "percentage", percent: old.value } : { kind: "fixed", amount: old.value, oncePerOrder: true };
  if (old.scope === "product") {
    const id = context.products.find(product => product.id === old.scopeId)?.id ?? context.products.find(product => product.slug === old.scopeId)?.id ?? String(old.scopeId ?? "");
    return { ...base, type: "amount-off-products", value, appliesTo: { kind: "products", productIds: [id] } };
  }
  if (old.scope === "category") {
    const record = context.collections.find(collection => collection.id === old.scopeId);
    const slug = record?.slug ?? String(old.scopeId ?? "");
    const ref: CollectionRef = context.isBuiltInSlug(slug) ? { builtIn: slug } : { id: record?.id ?? slug };
    return { ...base, type: "amount-off-products", value, appliesTo: { kind: "collections", collections: [ref] } };
  }
  return { ...base, type: "amount-off-order", value };
}

// ── Pricing a bag ──

export type PricingLine = { key: string; productId: string; unitCents: number; quantity: number };
// Known once the shopper typed an email. id is absent for an email with no customer record yet.
export type PricingCustomer = { email: string; id?: string; tags: readonly string[] };
export type PricingInput = {
  lines: readonly PricingLine[];
  discounts: readonly Discount[];
  codes: readonly string[];
  customer: PricingCustomer | null;
  // How many of this customer's orders used the discount. Only asked when an email is known.
  customerUses: (discount: Discount) => number;
  now: number;
  covers: (items: DiscountItems, productId: string) => boolean;
};

export type CodeReason =
  | "unknown" | "scheduled" | "expired" | "used-up" | "items" | "minimum" | "email-needed" | "customer"
  | "used-by-customer" | "combination" | "no-effect" | "too-many";
export type CodeResult = {
  code: string;                       // as the shopper sent it, trimmed and in capitals
  status: "applied" | CodeReason;
  startsAt?: string;                  // scheduled
  missingCents?: number;              // minimum: how much more to add
  missingPieces?: number;             // minimum: how many more pieces
  against?: string;                   // combination: the label of the discount that was kept
};
export type PricedLine = { key: string; subtotal: number; discount: number; total: number; discounts: Array<{ id: string; label: string; amount: number }> };
export type AppliedDiscount = { id: string; label: string; kind: DiscountKind; type: DiscountType; method: DiscountMethod; amount: number };
export type BagPrice = {
  lines: PricedLine[];
  applied: AppliedDiscount[];
  codes: CodeResult[];
  subtotal: number; discountTotal: number; total: number;
  freeShipping: boolean;
};

export const normalizeCode = (code: string) => code.trim().toUpperCase();

type Piece = { line: number; price: number; order: number };
type Effect = { lineAmounts: number[]; orderAmount: number; total: number };

// Buy X get Y over the bag's pieces, round after round, as Shopify does it. Returns the discount on each line.
export function buyXGetYAmounts(discount: Pick<Discount, "buys" | "gets">, lines: readonly PricingLine[], covers: PricingInput["covers"]): { lineAmounts: number[]; uses: number } {
  const lineAmounts = lines.map(() => 0);
  const { buys, gets } = discount;
  if (!buys || !gets) return { lineAmounts, uses: 0 };
  const pieces: Piece[] = [];
  lines.forEach((line, index) => { for (let count = 0; count < line.quantity; count += 1) pieces.push({ line: index, price: line.unitCents, order: pieces.length }); });
  const inB = lines.map(line => covers(buys.items, line.productId));
  const inY = lines.map(line => covers(gets.items, line.productId));
  const taken = new Set<number>();
  const buysAmount = buys.requirement === "amount" ? toCents(buys.amount) : 0;
  let uses = 0;
  while (gets.maxUsesPerOrder === null || uses < gets.maxUsesPerOrder) {
    // The pieces it gets: from Y, not in B first, cheapest first, ties to the earlier line.
    const getCandidates = pieces.filter(piece => inY[piece.line] && !taken.has(piece.order))
      .sort((a, b) => Number(inB[a.line]) - Number(inB[b.line]) || a.price - b.price || a.order - b.order);
    if (getCandidates.length < gets.quantity) break;
    const getting = getCandidates.slice(0, gets.quantity);
    const chosen = new Set(getting.map(piece => piece.order));
    // The pieces it needs bought: from B, not in Y first, most expensive first.
    const buyCandidates = pieces.filter(piece => inB[piece.line] && !taken.has(piece.order) && !chosen.has(piece.order))
      .sort((a, b) => Number(inY[a.line]) - Number(inY[b.line]) || b.price - a.price || a.order - b.order);
    let buying: Piece[] = [];
    if (buys.requirement === "quantity") {
      if (buyCandidates.length < buys.quantity) break;
      buying = buyCandidates.slice(0, buys.quantity);
    } else {
      let sum = 0;
      for (const piece of buyCandidates) { if (sum >= buysAmount) break; buying.push(piece); sum += piece.price; }
      if (sum < buysAmount) break;
    }
    for (const piece of [...getting, ...buying]) taken.add(piece.order);
    for (const piece of getting) {
      const off = gets.value.kind === "percentage" ? percentOf(piece.price, gets.value.percent)
        : gets.value.kind === "amount-off-each" ? Math.min(toCents(gets.value.amount), piece.price)
        : piece.price;
      lineAmounts[piece.line] += off;
    }
    uses += 1;
  }
  return { lineAmounts, uses };
}

// A whole amount shared across lines in proportion to their totals, by largest remainder (ties to the earlier line),
// so the parts add up exactly.
export function shareByTotals(amount: number, totals: readonly number[]): number[] {
  const sum = totals.reduce((total, value) => total + value, 0);
  if (sum <= 0 || amount <= 0) return totals.map(() => 0);
  const whole = BigInt(amount);
  const all = BigInt(sum);
  const parts = totals.map(total => (whole * BigInt(total)) / all);
  const remainders = totals.map((total, index) => ({ index, remainder: (whole * BigInt(total)) % all }));
  let left = amount - parts.reduce((total, part) => total + Number(part), 0);
  remainders.sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1));
  const result = parts.map(Number);
  for (const { index } of remainders) { if (left <= 0) break; result[index] += 1; left -= 1; }
  return result;
}

// What a product discount gives each line on its own.
function productEffect(discount: Discount, lines: readonly PricingLine[], covers: PricingInput["covers"]): number[] {
  if (discount.type === "buy-x-get-y") return buyXGetYAmounts(discount, lines, covers).lineAmounts;
  const value = discount.value;
  if (!value || !discount.appliesTo) return lines.map(() => 0);
  const covered = lines.map(line => covers(discount.appliesTo!, line.productId));
  const totals = lines.map((line, index) => covered[index] ? line.unitCents * line.quantity : 0);
  if (value.kind === "percentage") return totals.map(total => percentOf(total, value.percent));
  const amount = toCents(value.amount);
  if (!value.oncePerOrder) return lines.map((line, index) => covered[index] ? Math.min(amount, line.unitCents) * line.quantity : 0);
  return shareByTotals(Math.min(amount, totals.reduce((sum, total) => sum + total, 0)), totals);
}

function orderAmount(discount: Discount, base: number): number {
  const value = discount.value;
  if (!value || base <= 0) return 0;
  return value.kind === "percentage" ? Math.min(base, percentOf(base, value.percent)) : Math.min(toCents(value.amount), base);
}

// Each discount combines with the other's kind, both ways.
export function canCombine(a: Pick<Discount, "type" | "combinesWith">, b: Pick<Discount, "type" | "combinesWith">): boolean {
  return a.combinesWith[discountKind(b)] && b.combinesWith[discountKind(a)];
}

export function customerEligible(discount: Pick<Discount, "eligibility">, customer: PricingCustomer): boolean {
  const eligibility = discount.eligibility;
  if (eligibility.kind === "all") return true;
  if (eligibility.kind === "customers") return Boolean(customer.id) && eligibility.customerIds.includes(customer.id!);
  const tags = new Set(customer.tags.map(tag => tag.toLowerCase()));
  return eligibility.tags.some(tag => tags.has(tag.toLowerCase()));
}

type Candidate = { discount: Discount; codeIndex: number | null; effect: Effect; label: string };

export function priceBag(input: PricingInput): BagPrice {
  const { lines, covers, customer, now } = input;
  const lineTotals = lines.map(line => line.unitCents * line.quantity);
  const subtotal = lineTotals.reduce((sum, total) => sum + total, 0);

  // Why a discount can't take part in this bag, or null when it can.
  const refusal = (discount: Discount): Omit<CodeResult, "code"> | null => {
    const status = discountStatus(discount, now);
    if (status === "scheduled") return { status: "scheduled", startsAt: discount.startsAt };
    if (status === "expired") return { status: "expired" };
    if (discount.method === "code" && discount.usageLimit !== null && discount.used >= discount.usageLimit) return { status: "used-up" };
    const needsEmail = discount.eligibility.kind !== "all" && !customer;
    if (discount.eligibility.kind !== "all" && customer && !customerEligible(discount, customer)) return { status: "customer" };
    if (discount.method === "code" && discount.oncePerCustomer && customer && input.customerUses(discount) > 0) return { status: "used-by-customer" };
    let covered = lines.map(() => true);
    if (discount.type === "amount-off-products") {
      covered = lines.map(line => Boolean(discount.appliesTo) && covers(discount.appliesTo!, line.productId));
      if (!covered.some(Boolean)) return { status: "items" };
    }
    if (discount.type === "buy-x-get-y" && buyXGetYAmounts(discount, lines, covers).uses === 0) return { status: "items" };
    if (discount.type !== "buy-x-get-y") {
      const minimum = discount.minimum;
      if (minimum.kind === "amount") {
        const have = lineTotals.reduce((sum, total, index) => sum + (covered[index] ? total : 0), 0);
        const need = toCents(minimum.amount);
        if (have < need) return { status: "minimum", missingCents: need - have };
      } else if (minimum.kind === "quantity") {
        const have = lines.reduce((sum, line, index) => sum + (covered[index] ? line.quantity : 0), 0);
        if (have < minimum.quantity) return { status: "minimum", missingPieces: minimum.quantity - have };
      }
    }
    if (needsEmail) return { status: "email-needed" };
    return null;
  };

  const effectOf = (discount: Discount): Effect => {
    const kind = discountKind(discount);
    if (kind === "product") { const lineAmounts = productEffect(discount, lines, covers); return { lineAmounts, orderAmount: 0, total: lineAmounts.reduce((sum, amount) => sum + amount, 0) }; }
    if (kind === "order") { const amount = orderAmount(discount, subtotal); return { lineAmounts: lines.map(() => 0), orderAmount: amount, total: amount }; }
    return { lineAmounts: lines.map(() => 0), orderAmount: 0, total: 0 };
  };

  // The codes: trimmed, in capitals, each once, five at most.
  const codes: CodeResult[] = [];
  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  for (const raw of input.codes) {
    if (typeof raw !== "string") continue;
    const code = normalizeCode(raw);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    if (seen.size > DISCOUNT_LIMITS.codesPerOrder) { codes.push({ code, status: "too-many" }); continue; }
    const discount = input.discounts.find(item => item.method === "code" && item.code.toUpperCase() === code);
    if (!discount) { codes.push({ code, status: "unknown" }); continue; }
    const refused = refusal(discount);
    if (refused) { codes.push({ code, ...refused }); continue; }
    codes.push({ code, status: "applied" });
    candidates.push({ discount, codeIndex: codes.length - 1, effect: effectOf(discount), label: code });
  }
  // Automatic discounts that can't take part are left out without a word.
  for (const discount of input.discounts) {
    if (discount.method !== "automatic" || refusal(discount)) continue;
    candidates.push({ discount, codeIndex: null, effect: effectOf(discount), label: discount.title });
  }

  // The most saving first. On a tie codes come before automatic discounts, codes in the order the shopper added them,
  // automatic discounts by their start and then their id.
  candidates.sort((a, b) => b.effect.total - a.effect.total
    || (a.codeIndex === null ? 1 : 0) - (b.codeIndex === null ? 1 : 0)
    || (a.codeIndex ?? 0) - (b.codeIndex ?? 0)
    || Date.parse(a.discount.startsAt) - Date.parse(b.discount.startsAt)
    || (a.discount.id < b.discount.id ? -1 : a.discount.id > b.discount.id ? 1 : 0));

  let pool = candidates;
  const noEffect = new Set<Candidate>();
  let kept: Candidate[] = [];
  let blockedBy = new Map<Candidate, Candidate>();
  let given = new Map<Candidate, number>();
  let lineWinner: Array<Candidate | null> = [];
  for (;;) {
    kept = [];
    blockedBy = new Map();
    for (const candidate of pool) {
      const conflict = kept.find(other => !canCombine(other.discount, candidate.discount));
      if (conflict) blockedBy.set(candidate, conflict); else kept.push(candidate);
    }
    // Each line takes the kept product discount that gives it the most. A tie goes to the one kept first.
    lineWinner = lines.map((_, index) => {
      let best: Candidate | null = null;
      for (const candidate of kept) {
        if (discountKind(candidate.discount) !== "product") continue;
        const amount = candidate.effect.lineAmounts[index];
        if (amount > 0 && (!best || amount > best.effect.lineAmounts[index])) best = candidate;
      }
      return best;
    });
    given = new Map();
    let productTotal = 0;
    lineWinner.forEach((winner, index) => {
      if (!winner) return;
      const amount = Math.min(winner.effect.lineAmounts[index], lineTotals[index]);
      given.set(winner, (given.get(winner) ?? 0) + amount);
      productTotal += amount;
    });
    // Order discounts, each on the subtotal less the product discounts. Added up they stop at that base, and the one
    // kept last gives way first.
    const base = subtotal - productTotal;
    const orders = kept.filter(candidate => discountKind(candidate.discount) === "order");
    const amounts = orders.map(candidate => orderAmount(candidate.discount, base));
    let over = amounts.reduce((sum, amount) => sum + amount, 0) - base;
    for (let index = amounts.length - 1; index >= 0 && over > 0; index -= 1) { const cut = Math.min(over, amounts[index]); amounts[index] -= cut; over -= cut; }
    orders.forEach((candidate, index) => given.set(candidate, amounts[index]));
    // A kept product or order discount that ends up giving nothing is dropped, and the choice is made again without it.
    const empty = kept.filter(candidate => discountKind(candidate.discount) !== "shipping" && !(given.get(candidate) ?? 0));
    if (!empty.length) break;
    for (const candidate of empty) noEffect.add(candidate);
    pool = pool.filter(candidate => !noEffect.has(candidate));
  }

  for (const candidate of candidates) {
    if (candidate.codeIndex === null) continue;
    const result = codes[candidate.codeIndex];
    if (noEffect.has(candidate)) result.status = "no-effect";
    else if (blockedBy.has(candidate)) { result.status = "combination"; result.against = blockedBy.get(candidate)!.label; }
  }

  const applied: AppliedDiscount[] = kept.map(candidate => ({
    id: candidate.discount.id, label: candidate.label, kind: discountKind(candidate.discount), type: candidate.discount.type,
    method: candidate.discount.method, amount: given.get(candidate) ?? 0,
  }));
  const pricedLines: PricedLine[] = lines.map((line, index) => {
    const winner = lineWinner[index];
    const amount = winner ? Math.min(winner.effect.lineAmounts[index], lineTotals[index]) : 0;
    return { key: line.key, subtotal: lineTotals[index], discount: amount, total: lineTotals[index] - amount, discounts: winner ? [{ id: winner.discount.id, label: winner.label, amount }] : [] };
  });
  const discountTotal = Math.min(subtotal, applied.reduce((sum, item) => sum + item.amount, 0));
  return {
    lines: pricedLines,
    applied,
    codes,
    subtotal,
    discountTotal,
    total: subtotal - discountTotal,
    freeShipping: applied.some(item => item.kind === "shipping"),
  };
}

// How many of these orders (one customer's) used the discount: an order whose discount list has its id or, for orders
// from before discounts combined, whose discountCode is the code. Cancelled orders count too: a use is an order placed.
export function ordersUsing(discount: Pick<Discount, "id" | "code" | "method">, orders: ReadonlyArray<{ discounts?: ReadonlyArray<{ id: string }>; discountCode?: string }>): number {
  return orders.filter(order => order.discounts
    ? order.discounts.some(item => item.id === discount.id)
    : discount.method === "code" && Boolean(discount.code) && (order.discountCode ?? "").toUpperCase() === discount.code.toUpperCase()).length;
}

// ── What the storefront is told ──
// The answer of /api/discounts/quote and of a refused checkout: the same figures in USD, as the rest of the bag has
// them. It holds only the codes the shopper sent.

export type QuoteCode = Omit<CodeResult, "missingCents"> & { missingAmount?: number };
export type DiscountQuote = {
  lines: Array<{ key: string; subtotal: number; discount: number; total: number; discounts: Array<{ id: string; label: string; amount: number }> }>;
  applied: Array<Omit<AppliedDiscount, "id"> & { id: string }>;
  codes: QuoteCode[];
  subtotal: number; discountTotal: number; total: number;
  freeShipping: boolean;
};

export function quoteInUsd(price: BagPrice): DiscountQuote {
  return {
    lines: price.lines.map(line => ({ key: line.key, subtotal: fromCents(line.subtotal), discount: fromCents(line.discount), total: fromCents(line.total), discounts: line.discounts.map(item => ({ ...item, amount: fromCents(item.amount) })) })),
    applied: price.applied.map(item => ({ ...item, amount: fromCents(item.amount) })),
    codes: price.codes.map(({ missingCents, ...code }) => missingCents === undefined ? code : { ...code, missingAmount: fromCents(missingCents) }),
    subtotal: fromCents(price.subtotal), discountTotal: fromCents(price.discountTotal), total: fromCents(price.total),
    freeShipping: price.freeShipping,
  };
}

// The sentence under the bag's code field. Amounts are formatted by the caller, in the shopper's currency.
export function codeReasonText(result: Pick<QuoteCode, "status" | "startsAt" | "missingAmount" | "missingPieces" | "against">, formatMoney: (usd: number) => string, formatDate: (iso: string) => string): string {
  switch (result.status) {
    case "applied": return "";
    case "unknown": return "Enter a valid discount code.";
    case "scheduled": return `This code starts on ${result.startsAt ? formatDate(result.startsAt) : "a later date"}.`;
    case "expired": return "This code has expired.";
    case "used-up": return "This code has reached its usage limit.";
    case "items": return "This code isn't valid for the pieces in your bag.";
    case "minimum": return result.missingPieces ? `Add ${result.missingPieces} more ${result.missingPieces === 1 ? "piece" : "pieces"} to use this code.` : `Add ${formatMoney(result.missingAmount ?? 0)} more to use this code.`;
    case "email-needed": return "We'll check this code against your email at checkout.";
    case "customer": return "This code isn't available for this email address.";
    case "used-by-customer": return "You've already used this code.";
    case "combination": return `Can't be combined with ${result.against ?? "another discount"}, which saves you more.`;
    case "no-effect": return "Another discount already gives more on these pieces.";
    case "too-many": return `You can use up to ${DISCOUNT_LIMITS.codesPerOrder} codes in one order.`;
  }
}

// ── The words the admin sees ──

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function itemsText(items: DiscountItems | undefined): string {
  if (!items) return "no items";
  return items.kind === "products" ? plural(items.productIds.length, "product", "products") : plural(items.collections.length, "collection", "collections");
}

const percentText = (percent: number) => `${Number(percent.toFixed(2))}%`;

// The first Details bullets: what the discount gives.
export function discountValueLines(discount: Discount): string[] {
  if (discount.type === "free-shipping") return ["Free shipping"];
  if (discount.type === "buy-x-get-y") {
    const { buys, gets } = discount;
    if (!buys || !gets) return [];
    const buyLine = buys.requirement === "quantity" ? `Buy ${plural(buys.quantity, "item", "items")} from ${itemsText(buys.items)}` : `Spend ${usdText(buys.amount)} on items from ${itemsText(buys.items)}`;
    const value = gets.value.kind === "free" ? "free" : gets.value.kind === "percentage" ? `at ${percentText(gets.value.percent)} off` : `at ${usdText(gets.value.amount)} off each`;
    const lines = [buyLine, `Get ${plural(gets.quantity, "item", "items")} ${value} from ${itemsText(gets.items)}`];
    if (gets.maxUsesPerOrder !== null) lines.push(`Up to ${plural(gets.maxUsesPerOrder, "use", "uses")} per order`);
    return lines;
  }
  const value = discount.value;
  if (!value) return [];
  if (discount.type === "amount-off-order") return [value.kind === "percentage" ? `${percentText(value.percent)} off entire order` : `${usdText(value.amount)} off entire order`];
  const items = itemsText(discount.appliesTo);
  if (value.kind === "percentage") return [`${percentText(value.percent)} off ${items}`];
  return [value.oncePerOrder ? `${usdText(value.amount)} off once per order on ${items}` : `${usdText(value.amount)} off each item in ${items}`];
}

export function eligibilityText(eligibility: DiscountEligibility): string {
  if (eligibility.kind === "all") return "All customers";
  if (eligibility.kind === "segments") return `For ${plural(eligibility.tags.length, "customer segment", "customer segments")}`;
  return `For ${plural(eligibility.customerIds.length, "customer", "customers")}`;
}

export function minimumText(minimum: DiscountMinimum): string {
  if (minimum.kind === "amount") return `Minimum purchase of ${usdText(minimum.amount)}`;
  if (minimum.kind === "quantity") return `Minimum quantity of ${plural(minimum.quantity, "item", "items")}`;
  return "No minimum purchase requirement";
}

export function usesText(discount: Pick<Discount, "usageLimit" | "oncePerCustomer">): string {
  if (discount.usageLimit === null) return discount.oncePerCustomer ? "One use per customer" : "No usage limits";
  const limit = `Limit of ${plural(discount.usageLimit, "use", "uses")}`;
  return discount.oncePerCustomer ? `${limit}, one per customer` : limit;
}

const KIND_ORDER: readonly DiscountKind[] = ["product", "order", "shipping"];
const joinWords = (words: string[]) => words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
const combinedKinds = (combinesWith: Discount["combinesWith"]) => KIND_ORDER.filter(kind => combinesWith[kind]);

export function combinationsText(combinesWith: Discount["combinesWith"]): string {
  const kinds = combinedKinds(combinesWith);
  return kinds.length ? `Combines with ${joinWords(kinds)} discounts` : "Can't combine with other discounts";
}

// The Combinations card, closed.
export function combinationsSentence(combinesWith: Discount["combinesWith"]): string {
  const kinds = combinedKinds(combinesWith);
  if (!kinds.length) return "This discount won't combine with other product, order, or shipping discounts in the customer's cart.";
  return `This discount can be combined with ${joinWords(kinds.map(kind => `${kind} discounts`))}.`;
}

// The Combinations column of the list: "Doesn't combine" or "Product, shipping".
export function combinationsColumn(combinesWith: Discount["combinesWith"]): string {
  const kinds = combinedKinds(combinesWith);
  return kinds.length ? kinds.map((kind, index) => index ? kind : kind[0].toUpperCase() + kind.slice(1)).join(", ") : "Doesn't combine";
}

// Under each check box of the open Combinations card: how many other discounts of that kind are set to combine with
// this one's kind, because both sides must allow it.
export function combiningCountText(ownKind: DiscountKind, otherKind: DiscountKind, others: ReadonlyArray<Pick<Discount, "id" | "type" | "combinesWith">>, ownId: string): string {
  const count = others.filter(other => other.id !== ownId && discountKind(other) === otherKind && other.combinesWith[ownKind]).length;
  const subject = count === 0 ? `No ${otherKind} discounts combine` : count === 1 ? `1 ${otherKind} discount combines` : `${count} ${otherKind} discounts combine`;
  return `${subject} with ${ownKind} discounts.`;
}

export function datesText(discount: Pick<Discount, "startsAt" | "endsAt">, now: string, formatDate: (iso: string) => string): string {
  const start = formatDate(discount.startsAt) === formatDate(now) ? "today" : formatDate(discount.startsAt);
  return discount.endsAt ? `Active from ${start} until ${formatDate(discount.endsAt)}` : `Active from ${start}`;
}

// The Details list in the summary column. "For Online Store" and "For all countries" are left out: the site has one
// place to sell and checkout asks no country.
export function discountDetails(discount: Discount, now: string, formatDate: (iso: string) => string): string[] {
  return [
    ...discountValueLines(discount),
    eligibilityText(discount.eligibility),
    ...(discount.type === "buy-x-get-y" ? [] : [minimumText(discount.minimum)]),
    ...(discount.method === "code" ? [usesText(discount)] : []),
    combinationsText(discount.combinesWith),
    datesText(discount, now, formatDate),
  ];
}

// The grey line under a discount's title in the list: "10% off entire order · Minimum purchase of $500.00".
export function discountListSummary(discount: Discount): string {
  return [...discountValueLines(discount).slice(0, 2), ...(discount.minimum.kind !== "none" ? [minimumText(discount.minimum)] : [])].join(" · ");
}

// The Value column of the export.
export function discountValueText(discount: Discount): string {
  return discountValueLines(discount).join("; ");
}
