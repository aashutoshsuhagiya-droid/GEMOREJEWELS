import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { collectionListRows } from "@/lib/collection-admin";
import { getMenu, listMenus, menuPlacement, type MenuRow } from "@/lib/menu-store";
import type { LinkTarget, MenuPlacement } from "@/lib/menus";

// What the Menus screens are handed by their server pages.

// The storefront's own pages, as the link field suggests them. Every page under src/app that a shopper can open.
const SITE_PAGES: ReadonlyArray<{ url: string; title: string }> = [
  { url: "/", title: "Home" },
  { url: "/about", title: "About" },
  { url: "/contact", title: "Contact" },
  { url: "/faq", title: "FAQs" },
  { url: "/reviews", title: "Client reviews" },
  { url: "/blog", title: "Journal (blog)" },
  { url: "/ring-styles", title: "Ring styles" },
  { url: "/ring-sizing", title: "Ring sizing" },
  { url: "/showroom", title: "Showroom appointments" },
  { url: "/virtual-appointment", title: "Virtual appointment" },
  { url: "/account", title: "Account" },
  { url: "/cart", title: "Bag" },
  { url: "/shipping-policy", title: "Shipping policy" },
  { url: "/return-exchange-policy", title: "Returns & exchanges" },
  { url: "/payment-policy", title: "Payment policy" },
  { url: "/privacy-policy", title: "Privacy policy" },
  { url: "/terms-of-service", title: "Terms of service" },
];

export function menuLinkTargets(): LinkTarget[] {
  const pages: LinkTarget[] = SITE_PAGES.map(page => ({ ...page, kind: "page" }));
  const collections: LinkTarget[] = collectionListRows().map(row => ({
    url: `/collections/${row.slug}`, title: row.title, kind: "collection",
    note: row.hidden ? "Hidden: its page isn't shown" : row.kind === "built-in" ? `Built-in page · ${row.count} ${row.count === 1 ? "product" : "products"}` : `${row.count} ${row.count === 1 ? "product" : "products"}`,
  }));
  const products: LinkTarget[] = adminRepository.listProducts()
    .map(product => ({ url: `/products/${product.slug}`, title: product.name, kind: "product" as const, note: product.status === "active" ? product.sku : `${product.status === "draft" ? "Draft" : "Archived"}: its page isn't shown` }))
    .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
  const posts: LinkTarget[] = adminRepository.list("blog")
    .map(post => ({ url: `/blog/${post.slug}`, title: post.title, kind: "post" as const, note: post.status === "published" ? undefined : "Draft: its page isn't shown" }))
    .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }));
  return [...pages, ...collections, ...products, ...posts];
}

// The collections the header menu's automatic list shows now, in its order: as the root layout picks them.
export function headerMenuCollections(): string[] {
  return adminRepository.list("collections").filter(collection => collection.homepage && !collection.hidden).sort((a, b) => a.homepageOrder - b.homepageOrder).map(collection => collection.name);
}

export type MenuEditorData = {
  menu: MenuRow | null;
  placement: MenuPlacement;
  placementTitles: Record<string, string>; // menu id → title, for "Now shows: …"
  targets: LinkTarget[];
  takenHandles: string[];
  headerCollections: string[];
  siteHosts: string[];
};

function editorData(menu: MenuRow | null): MenuEditorData {
  return adminRepository.menus(db => {
    const menus = listMenus(db);
    return {
      menu,
      placement: menuPlacement(db),
      placementTitles: Object.fromEntries(menus.map(entry => [entry.id, entry.title])),
      targets: menuLinkTargets(),
      takenHandles: menus.filter(entry => entry.id !== menu?.id).map(entry => entry.handle),
      headerCollections: headerMenuCollections(),
      siteHosts: siteHosts(),
    };
  });
}

// The addresses this site answers on, so a pasted full address of a page here is kept as its path.
function siteHosts(): string[] {
  const hosts = new Set(["gemorejewels.vercel.app", "gemoirejewels.com", "www.gemoirejewels.com", "localhost"]);
  const configured = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.SITE_URL;
  if (configured) { try { hosts.add(new URL(configured).hostname.toLowerCase()); } catch { /* not a URL */ } }
  return [...hosts];
}

export const newMenuEditorData = () => editorData(null);
export function menuEditorData(id: string): MenuEditorData | undefined {
  const menu = adminRepository.menus(db => getMenu(db, id));
  return menu ? editorData(menu) : undefined;
}

export const menuListRows = () => adminRepository.menus(db => listMenus(db));
