// Admin → Metaobjects: lists of product details the client defines (Ring design, Gemstone type, Target gender…), like
// Shopify's metaobjects. A definition names the list and its fields; its entries are the choices (Halo, Solitaire…).
// A product picks entries in its editor (AdminProduct.metaobjects), the product page lists the ones on the storefront
// under its specifications, and an automatic collection can match them ("Product detail is Ring design: Halo").
// Shape, metal and pricing stay in code. Pure, with no runtime imports, so tests/domain.test.mjs can load it. The
// server side is src/lib/metaobject-store.ts and the screens src/components/admin/metaobjects/.

export type MetaFieldType = "single_line_text" | "multi_line_text" | "number" | "boolean" | "color" | "url" | "image";
export type MetaField = { key: string; name: string; type: MetaFieldType; required: boolean };
export type MetaDefinition = {
  id: string;
  name: string;
  type: string;            // the handle, as Shopify's type: ring_design
  description: string;
  fields: MetaField[];
  displayKey: string;      // the field whose value names an entry
  storefront: boolean;     // shown on product pages
  createdAt: string;
  editedAt: string;
};
export type MetaValue = string | number | boolean;
export type MetaEntry = {
  id: string;
  definitionId: string;
  handle: string;
  status: "active" | "draft";
  values: Record<string, MetaValue>;
  createdAt: string;
  editedAt: string;
};
// On a product: the entries it has, by definition id.
export type ProductMetaobjects = Record<string, string[]>;

export const META_LIMITS = { name: 60, type: 40, description: 300, fields: 20, fieldName: 40, key: 40, singleLine: 255, multiLine: 5000, entries: 500, perProduct: 20, handle: 80 } as const;
export const FIELD_TYPES: ReadonlyArray<{ type: MetaFieldType; label: string; hint: string }> = [
  { type: "single_line_text", label: "Single line text", hint: "A name or a short phrase" },
  { type: "multi_line_text", label: "Multi-line text", hint: "A description, with line breaks" },
  { type: "number", label: "Number", hint: "A whole or decimal number" },
  { type: "boolean", label: "True or false", hint: "Yes or no" },
  { type: "color", label: "Color", hint: "A swatch, as #rrggbb" },
  { type: "url", label: "URL", hint: "A link, https:// or a page of the site" },
  { type: "image", label: "Image", hint: "A picture from Files" },
];
export const fieldTypeLabel = (type: MetaFieldType) => FIELD_TYPES.find(entry => entry.type === type)?.label ?? type;
export const isFieldType = (value: unknown): value is MetaFieldType => FIELD_TYPES.some(entry => entry.type === value);

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const oneLine = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

// ── Handles and keys ──

export const typeFromName = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "_$1").slice(0, META_LIMITS.type).replace(/_+$/, "");
export const isMetaKey = (value: string) => /^[a-z][a-z0-9_]*$/.test(value) && value.length <= META_LIMITS.key;
export const entryHandleFrom = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, META_LIMITS.handle).replace(/-+$/, "");
export const isEntryHandle = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= META_LIMITS.handle;

// ── A definition ──

export type DefinitionErrors = Partial<Record<string, string>>; // "name", "type", "description", "fields", "displayKey", "field.<n>.name|key|type"
export type DefinitionContext = { id: string; stored?: MetaDefinition; now: string; takenTypes: ReadonlySet<string>; hasEntries: boolean };

export function checkDefinition(value: unknown, context: DefinitionContext): { definition: MetaDefinition; errors?: undefined } | { errors: DefinitionErrors; definition?: undefined } {
  const input = isRecord(value) ? value : {};
  const errors: DefinitionErrors = {};
  const name = oneLine(input.name);
  if (!name) errors.name = "Enter a name.";
  else if (name.length > META_LIMITS.name) errors.name = `A name can be up to ${META_LIMITS.name} characters.`;

  // The type is the definition's handle: made from the name, and fixed once the definition is saved.
  const typed = typeof input.type === "string" ? input.type.trim().toLowerCase() : "";
  const type = context.stored ? context.stored.type : typed || typeFromName(name);
  if (!context.stored) {
    if (!type) { if (!errors.name) errors.type = "Enter a type: lowercase letters, numbers and underscores."; }
    else if (!isMetaKey(type)) errors.type = `A type starts with a letter and uses lowercase letters, numbers and underscores, up to ${META_LIMITS.type} characters.`;
    else if (context.takenTypes.has(type)) errors.type = `Another definition already has the type "${type}".`;
  }

  const description = oneLine(input.description);
  if (description.length > META_LIMITS.description) errors.description = `A description can be up to ${META_LIMITS.description} characters.`;

  const rawFields = Array.isArray(input.fields) ? input.fields.filter(isRecord) : [];
  if (!rawFields.length) errors.fields = "Add at least one field.";
  else if (rawFields.length > META_LIMITS.fields) errors.fields = `A definition can have up to ${META_LIMITS.fields} fields.`;
  const fields: MetaField[] = [];
  const keys = new Set<string>();
  rawFields.forEach((raw, index) => {
    const fieldName = oneLine(raw.name);
    const key = typeof raw.key === "string" && raw.key.trim() ? raw.key.trim().toLowerCase() : typeFromName(fieldName);
    const type = raw.type;
    if (!fieldName) errors[`field.${index}.name`] = "Enter a field name.";
    else if (fieldName.length > META_LIMITS.fieldName) errors[`field.${index}.name`] = `A field name can be up to ${META_LIMITS.fieldName} characters.`;
    if (!key || !isMetaKey(key)) errors[`field.${index}.key`] = "A key starts with a letter and uses lowercase letters, numbers and underscores.";
    else if (keys.has(key)) errors[`field.${index}.key`] = `Two fields can't share the key "${key}".`;
    if (!isFieldType(type)) errors[`field.${index}.type`] = "Choose a type.";
    // A saved field keeps its type while entries exist: their values were checked against it.
    const before = context.stored?.fields.find(field => field.key === key);
    if (before && isFieldType(type) && before.type !== type && context.hasEntries) errors[`field.${index}.type`] = `The ${before.name} field holds values already, so its type stays ${fieldTypeLabel(before.type)}. Add a new field instead.`;
    keys.add(key);
    if (isFieldType(type)) fields.push({ key, name: fieldName, type, required: raw.required === true });
  });

  const displayKey = typeof input.displayKey === "string" && keys.has(input.displayKey) ? input.displayKey : fields.find(field => field.type === "single_line_text")?.key ?? "";
  if (fields.length && !fields.some(field => field.key === displayKey && field.type === "single_line_text")) errors.displayKey = "Choose a single line text field to name the entries.";

  if (Object.keys(errors).length) return { errors };
  return { definition: { id: context.id, name, type, description, fields, displayKey, storefront: input.storefront !== false, createdAt: context.stored?.createdAt ?? context.now, editedAt: context.now } };
}

// A new definition starts with one required field, the entry's name.
export const blankDefinitionFields = (): MetaField[] => [{ key: "name", name: "Name", type: "single_line_text", required: true }];

// ── An entry ──

export type EntryErrors = Partial<Record<string, string>>; // "handle", "status", or a field's key
export type EntryContext = { id: string; stored?: MetaEntry; now: string; takenHandles: ReadonlySet<string> };

const COLOR = /^#[0-9a-f]{6}$/i;
const isSafeLink = (value: string) => /^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(value) || /^\/(?!\/)[^\s"'<>\\]*$/.test(value);
const isImageSrc = (value: string) => /^\/media\/[a-f0-9]{24}\.(?:webp|png|jpg)$/.test(value) || /^https:\/\/[^\s"'<>]+$/i.test(value);

function readValue(field: MetaField, raw: unknown): { value?: MetaValue; error?: string } {
  const empty = raw === undefined || raw === null || (typeof raw === "string" && !raw.trim());
  if (field.type === "boolean") return { value: raw === true || raw === "true" };
  if (empty) return field.required ? { error: `Enter ${field.name.toLowerCase()}.` } : {};
  if (field.type === "number") {
    const number = typeof raw === "number" ? raw : Number(String(raw).trim());
    return Number.isFinite(number) && Math.abs(number) < 1e12 ? { value: number } : { error: `${field.name}: enter a number.` };
  }
  const text = String(raw);
  if (field.type === "single_line_text") {
    const value = text.replace(/\s+/g, " ").trim();
    return value.length > META_LIMITS.singleLine ? { error: `${field.name} can be up to ${META_LIMITS.singleLine} characters.` } : { value };
  }
  if (field.type === "multi_line_text") {
    const value = text.replace(/\r\n?/g, "\n").trim();
    if (CONTROL.test(value)) return { error: `${field.name} can't hold control characters.` };
    return value.length > META_LIMITS.multiLine ? { error: `${field.name} can be up to ${META_LIMITS.multiLine.toLocaleString("en-US")} characters.` } : { value };
  }
  const value = text.trim();
  if (field.type === "color") return COLOR.test(value) ? { value: value.toLowerCase() } : { error: `${field.name}: use a colour like #c5a880.` };
  if (field.type === "url") return isSafeLink(value) ? { value } : { error: `${field.name}: use a link that starts with https:// or a single /.` };
  return isImageSrc(value) ? { value } : { error: `${field.name}: choose a picture from Files.` };
}

export function checkEntry(value: unknown, definition: MetaDefinition, context: EntryContext): { entry: MetaEntry; errors?: undefined } | { errors: EntryErrors; entry?: undefined } {
  const input = isRecord(value) ? value : {};
  const rawValues = isRecord(input.values) ? input.values : {};
  const errors: EntryErrors = {};
  const values: Record<string, MetaValue> = {};
  for (const field of definition.fields) {
    const read = readValue(field, rawValues[field.key]);
    if (read.error) errors[field.key] = read.error;
    else if (read.value !== undefined) values[field.key] = read.value;
  }
  const label = typeof values[definition.displayKey] === "string" ? String(values[definition.displayKey]) : "";
  if (!label && !errors[definition.displayKey]) errors[definition.displayKey] = `Enter ${definition.fields.find(field => field.key === definition.displayKey)?.name.toLowerCase() ?? "a name"}: it names the entry.`;
  const typedHandle = typeof input.handle === "string" ? input.handle.trim().toLowerCase() : "";
  const handle = typedHandle || context.stored?.handle || entryHandleFrom(label);
  if (!handle) { if (!Object.keys(errors).length) errors.handle = "Enter a handle: lowercase letters, numbers and hyphens."; }
  else if (!isEntryHandle(handle)) errors.handle = `A handle uses lowercase letters, numbers and single hyphens, up to ${META_LIMITS.handle} characters.`;
  else if (context.takenHandles.has(handle)) errors.handle = `Another ${definition.name} entry already has the handle "${handle}".`;
  if (Object.keys(errors).length) return { errors };
  return { entry: { id: context.id, definitionId: definition.id, handle, status: input.status === "draft" ? "draft" : "active", values, createdAt: context.stored?.createdAt ?? context.now, editedAt: context.now } };
}

export function entryLabel(entry: Pick<MetaEntry, "values" | "handle">, definition: Pick<MetaDefinition, "displayKey">): string {
  const value = entry.values[definition.displayKey];
  return typeof value === "string" && value ? value : entry.handle;
}

// ── Products ──

// What a product may hold: known definitions, each with its own entries, one of each, up to 20, in the order chosen.
export function cleanProductMetaobjects(value: unknown, definitions: readonly MetaDefinition[], entries: readonly MetaEntry[]): ProductMetaobjects {
  if (!isRecord(value)) return {};
  const clean: ProductMetaobjects = {};
  for (const definition of definitions) {
    const raw = value[definition.id];
    if (!Array.isArray(raw)) continue;
    const own = new Set(entries.filter(entry => entry.definitionId === definition.id).map(entry => entry.id));
    const ids = [...new Set(raw.filter((id): id is string => typeof id === "string" && own.has(id)))].slice(0, META_LIMITS.perProduct);
    if (ids.length) clean[definition.id] = ids;
  }
  return clean;
}

// The product page's rows: each definition shown on the storefront, by name, with the product's active entries.
export function productDetailRows(metaobjects: ProductMetaobjects | undefined, definitions: readonly MetaDefinition[], entries: readonly MetaEntry[]): Array<{ label: string; values: string[] }> {
  if (!metaobjects) return [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  return definitions
    .filter(definition => definition.storefront && metaobjects[definition.id]?.length)
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
    .map(definition => ({ label: definition.name, values: (metaobjects[definition.id] ?? []).map(id => byId.get(id)).filter((entry): entry is MetaEntry => Boolean(entry && entry.status === "active")).map(entry => entryLabel(entry, definition)) }))
    .filter(row => row.values.length);
}

// ── Collections ──
// A condition on a product detail stores "definitionId:entryId", so renaming an entry never breaks it.
export const detailConditionValue = (definitionId: string, entryId: string) => `${definitionId}:${entryId}`;
export function parseDetailCondition(value: string): { definitionId: string; entryId: string } | null {
  const match = /^([A-Za-z0-9_-]{1,80}):([A-Za-z0-9_-]{1,80})$/.exec(value.trim());
  return match ? { definitionId: match[1], entryId: match[2] } : null;
}
export function detailConditionOptions(definitions: readonly MetaDefinition[], entries: readonly MetaEntry[]): Array<{ value: string; label: string; group: string }> {
  return [...definitions].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })).flatMap(definition => entries
    .filter(entry => entry.definitionId === definition.id)
    .map(entry => ({ value: detailConditionValue(definition.id, entry.id), label: `${definition.name}: ${entryLabel(entry, definition)}`, group: definition.name }))
    .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" })));
}

// ── The index page ──

export function metaobjectStats(definitions: readonly MetaDefinition[], entries: readonly MetaEntry[], products: ReadonlyArray<{ metaobjects?: ProductMetaobjects }>) {
  const storefront = new Set(definitions.filter(definition => definition.storefront).map(definition => definition.id));
  const used = new Set(products.flatMap(product => Object.values(product.metaobjects ?? {}).flat()));
  return {
    storefront: entries.filter(entry => storefront.has(entry.definitionId) && entry.status === "active").length,
    onProducts: entries.filter(entry => used.has(entry.id)).length,
    active: entries.filter(entry => entry.status === "active").length,
    draft: entries.filter(entry => entry.status === "draft").length,
  };
}

// ── The lists a new database starts with ──
// Product detail lists a jewellery store uses. No product is given any entry: that is the admin's to choose.
export function defaultMetaobjects(now: string): { definitions: MetaDefinition[]; entries: MetaEntry[] } {
  const definition = (id: string, name: string, type: string, description: string, extra: MetaField[] = []): MetaDefinition => ({
    id, name, type, description, fields: [...blankDefinitionFields(), { key: "description", name: "Description", type: "multi_line_text", required: false }, ...extra], displayKey: "name", storefront: true, createdAt: now, editedAt: now,
  });
  const definitions = [
    definition("meta-ring-design", "Ring design", "ring_design", "The design of a ring, shown on its page and usable in automatic collections."),
    definition("meta-gemstone-type", "Gemstone type", "gemstone_type", "The stone a piece is set with.", [{ key: "swatch", name: "Swatch", type: "color", required: false }]),
    definition("meta-target-gender", "Target gender", "target_gender", "Who a piece is designed for."),
  ];
  const entry = (definitionId: string, name: string, extra: Record<string, MetaValue> = {}): MetaEntry => ({ id: `${definitionId}-${entryHandleFrom(name)}`, definitionId, handle: entryHandleFrom(name), status: "active", values: { name, ...extra }, createdAt: now, editedAt: now });
  const entries = [
    ...["Solitaire", "Halo", "Hidden halo", "Three stone", "Pavé", "Bezel", "Toi et moi", "Cluster", "Eternity", "Vintage"].map(name => entry("meta-ring-design", name)),
    entry("meta-gemstone-type", "Lab-grown diamond", { swatch: "#e8eef2" }), entry("meta-gemstone-type", "Moissanite", { swatch: "#f1f3f4" }), entry("meta-gemstone-type", "Sapphire", { swatch: "#1f4f99" }), entry("meta-gemstone-type", "Emerald", { swatch: "#2e7d4f" }), entry("meta-gemstone-type", "Ruby", { swatch: "#a3262a" }),
    ...["Women", "Men", "Unisex"].map(name => entry("meta-target-gender", name)),
  ];
  return { definitions, entries };
}
