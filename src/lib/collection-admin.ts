import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { builtInCollection, builtInCollections, builtInSlugs, isBuiltInSlug } from "@/data/built-in-collections";
import { collectionContent } from "@/data/collection-content";
import { COLLECTION_LIMITS, collectionKind, handleFromTitle, type CollectionKind } from "@/lib/collection-rules";
import { conditionsText } from "@/lib/catalog-index";
import { detailConditionOptions } from "@/lib/metaobjects";
import { listDefinitions, listEntries } from "@/lib/metaobject-store";
import type { AdminProduct, Collection } from "@/shared/admin-types";

// What the two Admin → Collections screens are given by their server pages. Built-in rules need the storefront's
// view of a product, which only the server has, so the server works out what each built-in page selects and hands
// the screens the ids.

export type CollectionListRow = {
  // The last part of /admin/collections/<key>: the record's id, or a built-in page's slug while it has no record.
  key: string;
  // The record's id, when there is one.
  recordId?: string;
  title: string;
  slug: string;
  kind: CollectionKind;
  count: number;
  hidden: boolean;
  image: string;
  inMenu: boolean;
  menuOrder: number;
  // The Conditions column: an automatic collection's conditions as a sentence, a built-in page's own sentence (from
  // src/data/built-in-collections.ts), or nothing for a collection whose products are chosen by hand.
  conditions: string;
};

// A product as the editor needs it: what its card shows, the fields a condition can read, its slug for the link to
// the product editor, and siteOrder, its place in the order the site lists products (newest saved first), which is
// the order a collection page shows its products in before a shopper picks a sort.
export type EditorProduct = Pick<AdminProduct, "id" | "slug" | "name" | "sku" | "status" | "jewelryType" | "shape" | "setting" | "metal" | "metalPrices" | "priceUsd" | "readyToShip" | "badges" | "metaobjects"> & { image: string; siteOrder: number };
// The entries of Admin → Metaobjects a "Product detail" condition can name, as "Ring design: Halo".
const detailOptions = () => adminRepository.metaobjects(db => detailConditionOptions(listDefinitions(db), listEntries(db)));
const detailLabels = () => Object.fromEntries(detailOptions().map(option => [option.value, option.label]));

// The collections before and after one in the list's order, for the editor's previous and next arrows.
export type CollectionNeighbour = { key: string; title: string };

export type CollectionEditorData = {
  // False for a new collection and for a built-in page that has not been saved yet.
  saved: boolean;
  collection: Collection;
  // For a built-in page: the sentence that says how it chooses its products, the ids it selects now, and its own
  // small line above the title, which the page shows when the field is left empty.
  builtIn?: { sentence: string; productIds: string[]; eyebrow: string };
  // The Description field's text. `aboutSaved` is false while the record has never had one: the field then shows
  // the paragraphs the page takes from src/data/collection-content.ts, and they are saved only if they are edited.
  about: string;
  aboutSaved: boolean;
  // The two search listing fields. Empty when the listing uses the title or the intro line.
  seo: { title: string; description: string };
  titleTemplate: string;
  products: EditorProduct[];
  // The settings products use now, offered when a condition reads the setting.
  settings: string[];
  // The entries a "Product detail" condition can name.
  detailOptions: Array<{ value: string; label: string; group: string }>;
  // Ids that exist already, so a new collection is given one of its own.
  takenIds: string[];
  // The neighbours in the list, for a saved collection or a built-in page. A new collection has none.
  previous?: CollectionNeighbour;
  next?: CollectionNeighbour;
  // Set when the editor opens a new collection filled from another one (Duplicate). `collection` then holds the
  // copied fields, and the editor counts them all as unsaved changes.
  duplicateOf?: CollectionNeighbour;
};

const listingPath = (slug: string) => `/collections/${slug}`;

export function collectionListRows(): CollectionListRow[] {
  const collections = adminRepository.list("collections");
  const labels = detailLabels();
  const rows: CollectionListRow[] = collections.map(collection => {
    const kind = collectionKind(collection);
    return {
      key: collection.id,
      recordId: collection.id,
      title: collection.name,
      slug: collection.slug,
      kind,
      count: kind === "built-in" ? adminRepository.builtInProductIds(collection.slug).length : collection.productIds.length,
      hidden: kind !== "built-in" && collection.hidden === true,
      image: collection.coverImage,
      inMenu: collection.homepage && !(kind !== "built-in" && collection.hidden),
      menuOrder: collection.homepageOrder,
      conditions: kind === "built-in" ? builtInCollection(collection.slug)?.products ?? "" : kind === "automatic" ? conditionsText(collection.rule, labels) : "",
    };
  });
  // The built-in pages are listed whether or not they have a record yet.
  for (const slug of builtInSlugs) {
    if (collections.some(collection => collection.slug === slug)) continue;
    rows.push({ key: slug, title: builtInCollections[slug].title, slug, kind: "built-in", count: adminRepository.builtInProductIds(slug).length, hidden: false, image: adminRepository.findSeoPage(listingPath(slug))?.ogImage ?? "", inMenu: false, menuOrder: 0, conditions: builtInCollections[slug].products });
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
}

function editorProducts(): EditorProduct[] {
  return adminRepository.listProducts()
    .map(({ id, slug, name, sku, status, jewelryType, shape, setting, metal, metalPrices, priceUsd, readyToShip, badges, metaobjects, images }, siteOrder) => ({ id, slug, name, sku, status, jewelryType, shape, setting, metal, metalPrices, priceUsd, readyToShip, badges, metaobjects, image: images.find(image => image.isPrimary)?.src ?? images[0]?.src ?? "", siteOrder }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

function neighbours(key: string): Pick<CollectionEditorData, "previous" | "next"> {
  const rows = collectionListRows();
  const at = rows.findIndex(row => row.key === key);
  if (at < 0) return {};
  const pick = (row: CollectionListRow | undefined) => row ? { key: row.key, title: row.title } : undefined;
  return { previous: pick(rows[at - 1]), next: pick(rows[at + 1]) };
}

function editorData(collection: Collection, saved: boolean): CollectionEditorData {
  const products = editorProducts();
  const builtIn = builtInCollection(collection.slug);
  const listing = adminRepository.findSeoPage(listingPath(collection.slug));
  const fileParagraphs = Object.hasOwn(collectionContent, collection.slug) ? collectionContent[collection.slug].description ?? [] : [];
  return {
    saved,
    collection,
    builtIn: builtIn ? { sentence: builtIn.products, productIds: adminRepository.builtInProductIds(collection.slug), eyebrow: builtIn.eyebrow } : undefined,
    about: collection.about ?? fileParagraphs.join("\n\n"),
    aboutSaved: collection.about !== undefined,
    seo: {
      title: listing && listing.title !== collection.name ? listing.title : "",
      description: listing && listing.description !== collection.description ? listing.description : "",
    },
    titleTemplate: adminRepository.getSeoSite().titleTemplate,
    products,
    settings: [...new Set(products.map(product => product.setting.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    detailOptions: detailOptions(),
    takenIds: adminRepository.list("collections").map(item => item.id),
    // A saved record is listed by its id; a built-in page that has no record yet by its slug.
    ...(saved ? neighbours(collection.id) : builtIn && collection.id === collection.slug ? neighbours(collection.slug) : {}),
  };
}

// The editor's data for /admin/collections/<key>, or the id to send the browser to, or nothing when there is no
// such collection. A built-in page that has no record yet opens filled with the texts from the code table, and with
// the image its search listing shares today.
export function collectionEditorData(key: string): { data: CollectionEditorData; redirectTo?: undefined } | { redirectTo: string; data?: undefined } | undefined {
  const collections = adminRepository.list("collections");
  const record = collections.find(collection => collection.id === key);
  if (record) return { data: editorData(record, true) };
  if (!isBuiltInSlug(key)) return undefined;
  const own = collections.find(collection => collection.slug === key);
  if (own) return { redirectTo: own.id };
  const page = builtInCollections[key];
  return {
    data: editorData({
      id: key,
      name: page.title,
      slug: key,
      description: page.description,
      coverImage: adminRepository.findSeoPage(listingPath(key))?.ogImage ?? "",
      productIds: [],
      homepage: false,
      homepageOrder: 0,
      revenue30d: 0,
      eyebrow: page.eyebrow,
    }, false),
  };
}

export function newCollectionEditorData(): CollectionEditorData {
  return editorData({ id: "", name: "", slug: "", description: "", coverImage: "", productIds: [], homepage: false, homepageOrder: 0, revenue30d: 0 }, false);
}

// Duplicate: a new, unsaved collection filled from the collection `<key>` (a record's id, or a built-in page's slug).
// It copies the texts, the image, the way products are chosen and the visibility. It starts out of the header menu,
// with an empty search listing. A built-in page becomes a manual collection holding the products its rule selects
// now. An unknown key gives an empty new collection. Nothing is saved until the admin saves.
export function duplicateCollectionEditorData(key: string): CollectionEditorData {
  const source = collectionEditorData(key);
  const found = source?.data ?? (source?.redirectTo !== undefined ? collectionEditorData(source.redirectTo)?.data : undefined);
  if (!found) return newCollectionEditorData();
  const from = found.collection;
  const name = `Copy of ${from.name}`.slice(0, COLLECTION_LIMITS.title).trim();
  const data = newCollectionEditorData();
  return {
    ...data,
    collection: {
      ...data.collection,
      name,
      slug: handleFromTitle(name),
      eyebrow: from.eyebrow ?? "",
      description: from.description,
      coverImage: from.coverImage,
      productIds: found.builtIn ? found.builtIn.productIds : from.rule ? [] : [...from.productIds],
      ...(found.builtIn || !from.rule ? {} : { rule: { match: from.rule.match, conditions: from.rule.conditions.map(condition => ({ ...condition })) } }),
      hidden: found.builtIn ? false : from.hidden === true,
    },
    about: found.about,
    duplicateOf: { key: found.saved ? from.id : from.slug, title: from.name },
  };
}
