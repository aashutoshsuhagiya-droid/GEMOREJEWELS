import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { builtInCollection, builtInCollections, builtInSlugs, isBuiltInSlug } from "@/data/built-in-collections";
import { collectionContent } from "@/data/collection-content";
import { collectionKind, type CollectionKind } from "@/lib/collection-rules";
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
};

// A product as the editor needs it: what its row shows, and the fields a condition can read.
export type EditorProduct = Pick<AdminProduct, "id" | "name" | "sku" | "status" | "jewelryType" | "shape" | "setting" | "metal" | "metalPrices" | "priceUsd" | "readyToShip" | "badges"> & { image: string };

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
  // Ids that exist already, so a new collection is given one of its own.
  takenIds: string[];
};

const listingPath = (slug: string) => `/collections/${slug}`;

export function collectionListRows(): CollectionListRow[] {
  const collections = adminRepository.list("collections");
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
    };
  });
  // The built-in pages are listed whether or not they have a record yet.
  for (const slug of builtInSlugs) {
    if (collections.some(collection => collection.slug === slug)) continue;
    rows.push({ key: slug, title: builtInCollections[slug].title, slug, kind: "built-in", count: adminRepository.builtInProductIds(slug).length, hidden: false, image: adminRepository.findSeoPage(listingPath(slug))?.ogImage ?? "", inMenu: false, menuOrder: 0 });
  }
  return rows.sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
}

function editorProducts(): EditorProduct[] {
  return adminRepository.listProducts()
    .map(({ id, name, sku, status, jewelryType, shape, setting, metal, metalPrices, priceUsd, readyToShip, badges, images }) => ({ id, name, sku, status, jewelryType, shape, setting, metal, metalPrices, priceUsd, readyToShip, badges, image: images.find(image => image.isPrimary)?.src ?? images[0]?.src ?? "" }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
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
    takenIds: adminRepository.list("collections").map(item => item.id),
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
