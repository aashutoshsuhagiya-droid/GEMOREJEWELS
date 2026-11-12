import type { Product } from "@/data/products";

export type CatalogProduct = Product & { metals?: string[] };
export type FacetKey = "metal" | "shape" | "carat" | "price" | "setting" | "clarity" | "color" | "certification";
export type CatalogFilters = Partial<Record<FacetKey, string[]>>;
export type CatalogQuery = { search?: string; newArrivals?: boolean };
export type CatalogFacet = { key: FacetKey; label: string; options: { value: string; label: string; count: number }[] };

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const priceRanges = [
  { value: "under-3000", label: "Under AUD $3,000", min: 0, max: 3000 },
  { value: "3000-5000", label: "AUD $3,000–$5,000", min: 3000, max: 5000 },
  { value: "5000-plus", label: "AUD $5,000+", min: 5000, max: Infinity },
];
const caratRanges = [
  { value: "under-1", label: "Under 1ct", min: 0, max: 1 },
  { value: "1-1.5", label: "1–1.5ct", min: 1, max: 1.5 },
  { value: "1.5-2", label: "1.5–2ct", min: 1.5, max: 2 },
  { value: "2-plus", label: "2ct+", min: 2, max: Infinity },
];

function matchesFacet(product: CatalogProduct, key: FacetKey, value: string) {
  if (key === "price" || key === "carat") {
    const range = (key === "price" ? priceRanges : caratRanges).find(item => item.value === value);
    const amount = key === "price" ? product.audPrice : Number.parseFloat(product.carat);
    return Boolean(range && Number.isFinite(amount) && amount >= range.min && amount < range.max);
  }
  if (key === "certification") return value === "IGI" && Boolean(product.igeCertNo?.trim());
  const values = key === "metal" ? product.metals?.length ? product.metals : [product.metal] : [product[key] || ""];
  return values.some(item => normalize(item) === normalize(value));
}

export function filterCatalog(products: CatalogProduct[], filters: CatalogFilters, query: CatalogQuery = {}, omit?: FacetKey) {
  return products.filter(product => {
    if (query.newArrivals && product.tag !== "New") return false;
    if (query.search?.trim()) {
      const searchable = normalize([product.name, product.setting, product.shape, product.carat, product.clarity, product.metal, ...(product.metals || [])].join(" "));
      const alternatives = query.search.split(",").map(normalize).filter(Boolean);
      if (alternatives.length && !alternatives.some(phrase => phrase.split(" ").every(word => searchable.includes(word)))) return false;
    }
    return (Object.entries(filters) as [FacetKey, string[]][]).every(([key, values]) => key === omit || !values.length || values.some(value => matchesFacet(product, key, value)));
  });
}

export function catalogFacets(products: CatalogProduct[], filters: CatalogFilters, query: CatalogQuery = {}): CatalogFacet[] {
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const definitions: { key: FacetKey; label: string; options: { value: string; label: string }[] }[] = [
    { key: "metal", label: "Metal", options: unique(products.flatMap(product => product.metals?.length ? product.metals : [product.metal])).map(value => ({ value, label: value })) },
    { key: "shape", label: "Shape", options: unique(products.map(product => product.shape)).map(value => ({ value, label: value })) },
    { key: "carat", label: "Carat", options: caratRanges },
    { key: "price", label: "Price", options: priceRanges },
    { key: "setting", label: "Setting", options: unique(products.map(product => product.setting)).map(value => ({ value, label: value === "Three-Stone" ? "Three Stone" : value })) },
    { key: "clarity", label: "Clarity", options: unique(products.map(product => product.clarity)).map(value => ({ value, label: value })) },
    { key: "color", label: "Colour", options: unique(products.map(product => product.color || "")).map(value => ({ value, label: value })) },
    { key: "certification", label: "Certification", options: [{ value: "IGI", label: "IGI Certified" }] },
  ];
  return definitions.map(definition => {
    const eligible = filterCatalog(products, filters, query, definition.key);
    return { ...definition, options: definition.options.filter(option => products.some(product => matchesFacet(product, definition.key, option.value))).map(option => ({ ...option, count: eligible.filter(product => matchesFacet(product, definition.key, option.value)).length })) };
  }).filter(facet => facet.options.length > 0);
}

export function toggleCatalogFilter(filters: CatalogFilters, key: FacetKey, value: string): CatalogFilters {
  const values = filters[key] || [];
  const next = values.includes(value) ? values.filter(item => item !== value) : [...values, value];
  const result = { ...filters, [key]: next };
  if (!next.length) delete result[key];
  return result;
}

export function catalogFiltersFromQuery(query: Record<string, string | string[] | undefined>): CatalogFilters {
  const keys: FacetKey[] = ["metal", "shape", "carat", "price", "setting", "clarity", "color", "certification"];
  return Object.fromEntries(keys.flatMap(key => {
    const raw = query[key];
    const values = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(value => value.trim().slice(0, 100)).filter(Boolean);
    return values.length ? [[key, [...new Set(values)]]] : [];
  }));
}
