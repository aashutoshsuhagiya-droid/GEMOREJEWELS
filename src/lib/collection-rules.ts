// The rules of a collection: what an automatic collection's conditions can read, whether a product matches them,
// what a collection's fields may hold, and how the membership on a product (collectionIds) and on a collection
// (productIds) is kept in agreement.
//
// The server (src/lib/admin-repository.ts), the collection editor's live product list and tests/domain.test.mjs all
// use this module. Nothing else decides whether a product is in a collection.
//
// The imports carry their .ts ending so the domain tests can load this file with Node. Keep it, and the three
// modules it imports, free of anything that needs the server or the browser.

import type { AdminProduct, CollectionCondition, CollectionRule } from "@/shared/admin-types";
import { isBuiltInSlug } from "../data/built-in-collections.ts";
import { jewelryTypeOptions } from "./jewelry-type.ts";
import { diamondShapes, metalChoices, metalOptions } from "./product-options.ts";
import { isAllowedImageSrc } from "./site-images.ts";

export const COLLECTION_LIMITS = {
  title: 120,
  handle: 80,
  intro: 300,
  eyebrow: 60,
  about: 20_000,
  conditions: 10,
  conditionText: 120,
  // What the editor counts against. Admin → SEO calls a longer title or description unhealthy. Saving is not blocked.
  seoTitle: 60,
  seoDescription: 160,
  // The most the server stores for the two search listing fields.
  seoTitleStored: 200,
  seoDescriptionStored: 500,
} as const;

// ── Conditions ──

export type RuleOption = { value: string; label: string };
export type RuleRelation = { id: string; label: string };
export type RuleField = {
  id: string;
  label: string;
  relations: readonly RuleRelation[];
  // choice: one of options. text: typed. number: 0 or more. detail: a metaobject entry, as "definitionId:entryId"
  // (src/lib/metaobjects.ts); the editor offers the entries Admin → Metaobjects holds.
  input: "choice" | "text" | "number" | "detail";
  options?: readonly RuleOption[];
};

const IS: RuleRelation = { id: "is", label: "is" };
const IS_NOT: RuleRelation = { id: "is-not", label: "is not" };
const INCLUDES: RuleRelation = { id: "includes", label: "includes" };
const EXCLUDES: RuleRelation = { id: "does-not-include", label: "does not include" };
const same = (values: readonly string[]): RuleOption[] => values.map(value => ({ value, label: value }));

export const productBadges = ["New", "Bestseller", "Sale"] as const;

export const ruleFields: readonly RuleField[] = [
  { id: "jewelryType", label: "Product type", relations: [IS, IS_NOT], input: "choice", options: jewelryTypeOptions.map(option => ({ value: option.value, label: option.label })) },
  { id: "shape", label: "Diamond shape", relations: [IS, IS_NOT], input: "choice", options: same(diamondShapes) },
  { id: "setting", label: "Setting", relations: [IS, IS_NOT], input: "text" },
  { id: "metal", label: "Metal", relations: [INCLUDES, EXCLUDES], input: "choice", options: same(metalOptions.map(option => option.name)) },
  { id: "priceUsd", label: "Price (USD)", relations: [{ id: "greater-than", label: "is greater than" }, { id: "less-than", label: "is less than" }], input: "number" },
  { id: "readyToShip", label: "Ready to ship", relations: [IS], input: "choice", options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
  { id: "badge", label: "Badge", relations: [INCLUDES, EXCLUDES], input: "choice", options: same(productBadges) },
  { id: "title", label: "Title", relations: [{ id: "contains", label: "contains" }, { id: "does-not-contain", label: "does not contain" }], input: "text" },
  { id: "metaobject", label: "Product detail", relations: [IS, IS_NOT], input: "detail" },
];

export const ruleField = (id: unknown): RuleField | undefined => ruleFields.find(field => field.id === id);

// The condition a new row starts with.
export const defaultCondition = (): CollectionCondition => ({ field: "jewelryType", relation: "is", value: "ring" });

// The value a row gets when its field changes: the first choice, or empty for the admin to type.
export const defaultConditionValue = (field: RuleField): string => field.input === "choice" ? field.options?.[0]?.value ?? "" : "";

const CONTROL = /[\u0000-\u001f\u007f]/;
// Free text (a setting, a shape, a product name) is typed by hand in the product editor, so "radiant " and "Radiant" are the same.
const fold = (value: unknown) => String(value ?? "").trim().toLowerCase();
const PRICE = /^\d{1,9}(?:\.\d{1,4})?$/;

function conditionValueError(field: RuleField, value: unknown): string | null {
  if (typeof value !== "string") return `${field.label}: choose a value.`;
  if (field.input === "choice") return field.options?.some(option => option.value === value) ? null : `${field.label}: "${value}" is not one of the choices.`;
  if (field.input === "detail") return /^[A-Za-z0-9_-]{1,80}:[A-Za-z0-9_-]{1,80}$/.test(value.trim()) ? null : `${field.label}: choose a detail.`;
  const text = value.trim();
  if (field.input === "number") return PRICE.test(text) ? null : `${field.label}: enter a number of 0 or more.`;
  if (!text) return `${field.label}: enter a value.`;
  if (text.length > COLLECTION_LIMITS.conditionText) return `${field.label}: use ${COLLECTION_LIMITS.conditionText} characters at most.`;
  if (CONTROL.test(text)) return `${field.label}: the value must be one line of plain text.`;
  return null;
}

export function conditionError(condition: unknown): string | null {
  if (!condition || typeof condition !== "object" || Array.isArray(condition)) return "Each condition needs a field, a relation and a value.";
  const { field: fieldId, relation, value } = condition as Record<string, unknown>;
  const field = ruleField(fieldId);
  if (!field) return `"${String(fieldId)}" is not something a condition can read.`;
  if (!field.relations.some(item => item.id === relation)) return `${field.label} cannot be compared with "${String(relation)}".`;
  return conditionValueError(field, value);
}

// Why a rule cannot be saved, or null when it can.
export function ruleError(rule: unknown): string | null {
  if (!rule || typeof rule !== "object" || Array.isArray(rule)) return "An automatic collection needs its conditions.";
  const { match, conditions } = rule as Record<string, unknown>;
  if (match !== "all" && match !== "any") return "Choose whether products must match all conditions or any condition.";
  if (!Array.isArray(conditions) || conditions.length < 1) return "Add at least one condition.";
  if (conditions.length > COLLECTION_LIMITS.conditions) return `A collection can have ${COLLECTION_LIMITS.conditions} conditions at most.`;
  for (const condition of conditions) {
    const error = conditionError(condition);
    if (error) return error;
  }
  return null;
}

// A valid rule as it is stored: only the three keys of a condition, text trimmed and numbers written one way.
export function normalizeRule(rule: CollectionRule): CollectionRule {
  return {
    match: rule.match === "any" ? "any" : "all",
    conditions: rule.conditions.map(({ field, relation, value }) => ({ field, relation, value: ruleField(field)?.input === "number" ? String(Number(value.trim())) : value.trim() })),
  };
}

// What a condition reads from a product. The raw admin record, so the same function runs in the editor and on the server.
export type RuleProduct = Pick<AdminProduct, "jewelryType" | "shape" | "setting" | "metal" | "priceUsd" | "readyToShip" | "badges" | "name"> & Pick<Partial<AdminProduct>, "metalPrices" | "metaobjects">;

function matchesCondition(product: RuleProduct, condition: CollectionCondition): boolean {
  const { field, relation, value } = condition;
  const wanted = fold(value);
  switch (field) {
    case "jewelryType": return (fold(product.jewelryType) === wanted) === (relation === "is");
    case "shape": return (fold(product.shape) === wanted) === (relation === "is");
    case "setting": return (fold(product.setting) === wanted) === (relation === "is");
    // metalChoices gives today's names, so an old record's "18ct Yellow Gold" counts as 18K Yellow Gold.
    case "metal": return metalChoices({ metal: Array.isArray(product.metal) ? product.metal : [], metalPrices: product.metalPrices }).some(choice => fold(choice.name) === wanted) === (relation === "includes");
    case "priceUsd": {
      const price = Number(product.priceUsd), limit = Number(value);
      if (!Number.isFinite(price) || !Number.isFinite(limit)) return false;
      return relation === "greater-than" ? price > limit : price < limit;
    }
    case "readyToShip": return Boolean(product.readyToShip) === (wanted === "yes");
    case "badge": return (Array.isArray(product.badges) ? product.badges : []).some(badge => fold(badge) === wanted) === (relation === "includes");
    case "title": return fold(product.name).includes(wanted) === (relation === "contains");
    // The entry chosen in the product editor (Admin → Metaobjects), by id: renaming an entry keeps the condition.
    case "metaobject": {
      const [definitionId, entryId] = value.trim().split(":");
      return (product.metaobjects?.[definitionId] ?? []).includes(entryId) === (relation === "is");
    }
    default: return false;
  }
}

// Whether a product is in the collection the rule describes. A product's status is not read: a draft that matches is a
// member, and the storefront shows the active members. A rule with no conditions, or one that would not save, matches nothing.
export function matchesRule(product: RuleProduct, rule: CollectionRule | undefined | null): boolean {
  if (!rule || ruleError(rule)) return false;
  return rule.match === "any" ? rule.conditions.some(condition => matchesCondition(product, condition)) : rule.conditions.every(condition => matchesCondition(product, condition));
}

// ── The URL handle ──

export const COLLECTION_HANDLE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function collectionHandleError(slug: unknown): string | null {
  if (typeof slug !== "string" || !slug) return "Enter a URL handle.";
  if (slug.length > COLLECTION_LIMITS.handle) return `The URL handle can be ${COLLECTION_LIMITS.handle} characters at most.`;
  if (!COLLECTION_HANDLE.test(slug)) return "The URL handle can use lower-case letters, digits and single hyphens between them.";
  return null;
}

// The handle a new collection gets from its title, until the admin types one.
export function handleFromTitle(title: string): string {
  return title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, COLLECTION_LIMITS.handle).replace(/-+$/, "");
}

// ── The fields of a collection ──

export type CollectionInput = {
  id: string; name: string; slug: string; description: string; coverImage: string; productIds: string[];
  homepage: boolean; homepageOrder?: number; megaProductId?: string;
  eyebrow: string; about?: string; hidden: boolean; rule?: CollectionRule;
};

const COLLECTION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/;
// Line breaks are the only control characters long copy may hold.
const CONTROL_BUT_BREAKS = /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/;

// Reads a collection as a request sent it. Answers with the cleaned fields, or with why it cannot be saved.
// It checks what can be checked without the database: the title, the handle's shape, the texts, the image and the rule.
export function readCollectionInput(value: unknown): { input: CollectionInput; error?: undefined } | { error: string; input?: undefined } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "A collection needs a title and a URL handle." };
  const raw = value as Record<string, unknown>;
  const text = (key: string) => typeof raw[key] === "string" ? raw[key].trim() : "";

  if (typeof raw.id !== "string" || !COLLECTION_ID.test(raw.id)) return { error: "The collection's id can use letters, digits, hyphens and underscores." };
  const name = text("name");
  if (!name) return { error: "Enter a title." };
  if (name.length > COLLECTION_LIMITS.title) return { error: `The title can be ${COLLECTION_LIMITS.title} characters at most.` };
  if (CONTROL.test(name)) return { error: "The title must be one line of plain text." };
  const handleError = collectionHandleError(raw.slug);
  if (handleError) return { error: handleError };

  const description = text("description");
  if (description.length > COLLECTION_LIMITS.intro) return { error: `The intro line can be ${COLLECTION_LIMITS.intro} characters at most.` };
  if (CONTROL.test(description)) return { error: "The intro line must be one line of plain text." };
  const eyebrow = text("eyebrow");
  if (eyebrow.length > COLLECTION_LIMITS.eyebrow) return { error: `The small line above the title can be ${COLLECTION_LIMITS.eyebrow} characters at most.` };
  if (CONTROL.test(eyebrow)) return { error: "The small line above the title must be one line of plain text." };

  let about: string | undefined;
  if (raw.about !== undefined && raw.about !== null) {
    if (typeof raw.about !== "string") return { error: "The description must be text." };
    about = raw.about.replace(/\r\n?/g, "\n");
    if (!about.trim()) about = "";
    if (about.length > COLLECTION_LIMITS.about) return { error: `The description can be ${COLLECTION_LIMITS.about.toLocaleString("en-US")} characters at most.` };
    if (CONTROL_BUT_BREAKS.test(about)) return { error: "The description holds a character that cannot be shown. Remove tabs and pasted control characters." };
  }

  const coverImage = text("coverImage");
  if (coverImage && !isAllowedImageSrc(coverImage)) return { error: "The image must be an upload or an https:// address." };

  let rule: CollectionRule | undefined;
  if (raw.rule !== undefined && raw.rule !== null) {
    const error = ruleError(raw.rule);
    if (error) return { error };
    rule = normalizeRule(raw.rule as CollectionRule);
  }

  const productIds = Array.isArray(raw.productIds) ? [...new Set(raw.productIds.filter((id): id is string => typeof id === "string" && Boolean(id)))] : [];
  const homepageOrder = typeof raw.homepageOrder === "number" && Number.isFinite(raw.homepageOrder) ? Math.floor(raw.homepageOrder) : undefined;
  const megaProductId = typeof raw.megaProductId === "string" && raw.megaProductId ? raw.megaProductId : undefined;

  return { input: { id: raw.id, name, slug: raw.slug as string, description, coverImage, productIds, homepage: raw.homepage === true, homepageOrder, megaProductId, eyebrow, about, hidden: raw.hidden === true, rule } };
}

// The two search listing fields as a request sent them: one line each. Null when they were not sent, so a save from
// another screen leaves the listing as it is.
export function readSeoInput(value: unknown): { title: string; description: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const line = (raw: unknown, max: number) => (typeof raw === "string" ? raw : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, max);
  const { title, description } = value as Record<string, unknown>;
  return { title: line(title, COLLECTION_LIMITS.seoTitleStored), description: line(description, COLLECTION_LIMITS.seoDescriptionStored) };
}

// ── Membership ──

export type CollectionKind = "built-in" | "automatic" | "manual";

// Built-in: the record of one of the site's own pages. Automatic: its conditions choose. Manual: the admin chooses.
export function collectionKind(collection: { slug: string; rule?: CollectionRule | null }): CollectionKind {
  return isBuiltInSlug(collection.slug) ? "built-in" : collection.rule ? "automatic" : "manual";
}

export type MemberProduct = RuleProduct & { id: string; collectionIds: string[] };
export type MemberCollection = { id: string; slug: string; productIds: string[]; rule?: CollectionRule; megaProductId?: string };

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);

// The collection ids a product save may set. The request chooses among the collections that are filled by hand, in the
// order it sent them. It cannot add or remove an automatic collection (reconcileMembership works those out), and
// the ids of built-in records stay as they were stored.
export function handPickedIds(requested: unknown, stored: readonly string[] | undefined, collections: readonly MemberCollection[]): string[] {
  const kinds = new Map(collections.map(collection => [collection.id, collectionKind(collection)]));
  const asked = Array.isArray(requested) ? requested.filter((id): id is string => typeof id === "string") : [];
  const picked = [...new Set(asked.filter(id => kinds.get(id) === "manual"))];
  const kept = [...new Set((stored ?? []).filter(id => kinds.get(id) === "built-in"))];
  return [...picked, ...kept];
}

// Whether a product has a collection that was chosen for it by hand. Every product needs one.
export function hasHandPicked(collectionIds: readonly string[], collections: readonly MemberCollection[]): boolean {
  return collectionIds.some(id => { const collection = collections.find(item => item.id === id); return collection ? collectionKind(collection) === "manual" : false; });
}

// Writes a hand-picked list onto the products: the listed ones carry the collection's id, and no other product does.
// A product that already agrees is returned as the same object.
export function applyManualMembers<P extends MemberProduct>(products: readonly P[], collectionId: string, productIds: readonly string[]): P[] {
  const members = new Set(productIds);
  return products.map(product => {
    const has = product.collectionIds.includes(collectionId);
    if (members.has(product.id) === has) return product;
    return { ...product, collectionIds: has ? product.collectionIds.filter(id => id !== collectionId) : [...product.collectionIds, collectionId] };
  });
}

// Brings both sides into agreement, for every product and every collection:
//   - a manual collection lists exactly the products that carry its id;
//   - an automatic collection lists exactly the products its rule matches, whatever their status;
//   - a product carries its hand-picked ids first, in the order it had them, then its automatic ones. The first id
//     is shown to shoppers as the product's collection, so an automatic id must never come first;
//   - an id of a collection that no longer exists is dropped;
//   - a featured tile (megaProductId) that is no longer a member is cleared;
//   - a built-in record's productIds and featured tile are left as they are.
// Anything that already agrees is returned as the same object, so the caller can write only what changed.
export function reconcileMembership<P extends MemberProduct, C extends MemberCollection>(products: readonly P[], collections: readonly C[]): { products: P[]; collections: C[] } {
  const kinds = new Map(collections.map(collection => [collection.id, collectionKind(collection)]));
  const automatic = collections.filter(collection => kinds.get(collection.id) === "automatic").sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

  const nextProducts = products.map(product => {
    const picked = [...new Set(product.collectionIds.filter(id => kinds.get(id) === "manual" || kinds.get(id) === "built-in"))];
    const matched = automatic.filter(collection => matchesRule(product, collection.rule)).map(collection => collection.id);
    const collectionIds = [...picked, ...matched];
    return sameList(collectionIds, product.collectionIds) ? product : { ...product, collectionIds };
  });

  const nextCollections = collections.map(collection => {
    if (kinds.get(collection.id) === "built-in") return collection;
    const members = nextProducts.filter(product => product.collectionIds.includes(collection.id)).map(product => product.id);
    const memberSet = new Set(members);
    const kept = [...new Set(collection.productIds.filter(id => memberSet.has(id)))];
    const productIds = [...kept, ...members.filter(id => !kept.includes(id))];
    const megaProductId = collection.megaProductId && memberSet.has(collection.megaProductId) ? collection.megaProductId : undefined;
    if (sameList(productIds, collection.productIds) && megaProductId === collection.megaProductId) return collection;
    return { ...collection, productIds, megaProductId };
  });

  return { products: nextProducts, collections: nextCollections };
}
