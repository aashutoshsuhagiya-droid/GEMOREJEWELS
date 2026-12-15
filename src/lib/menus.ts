// Admin → Menus: the menus the storefront shows, like Shopify's Online Store → Navigation. A menu is a tree of items
// up to three levels deep. The menu placed in the header is the desktop navigation, its mega menu panels and the
// mobile menu; the menu placed in the footer is the footer's link columns.
//
// Pure, with no runtime imports, so tests/domain.test.mjs can load it directly (Node strips the types). The server
// side is src/lib/menu-store.ts, the screens are in src/components/admin/menus/.

// An automatic item lists something the site keeps elsewhere. The one kind there is: the collections switched into
// the header menu in Admin → Collections, in the order set there (the mega menu's "Collections" column).
export type MenuAuto = "header-collections";
export type MenuItem = { id: string; title: string; url: string; auto?: MenuAuto; children: MenuItem[] };
export type Menu = {
  id: string;
  title: string;
  handle: string;
  items: MenuItem[];
  createdAt: string;
  editedAt: string; // changes on admin saves only; a save that started from another value is refused (409)
};

export type MenuPlace = "header" | "footer";
export type MenuPlacement = Record<MenuPlace, string>; // the id of the menu shown in each place
export type MenuPlaceChoice = MenuPlace | "none";

export const MENU_PLACES: ReadonlyArray<{ place: MenuPlace; label: string; hint: string }> = [
  { place: "header", label: "Header and mobile menu", hint: "Top-level items are the links across the header. An item's sub-items open as its mega menu panel: each sub-item with its own sub-items is a column." },
  { place: "footer", label: "Footer", hint: "Each top-level item is a column heading, and its sub-items are the column's links." },
];
export const placeLabel = (place: MenuPlace) => MENU_PLACES.find(item => item.place === place)?.label ?? place;

export const MENU_LIMITS = { name: 60, handle: 60, label: 80, url: 500, items: 200, depth: 3 } as const;
export const AUTO_ITEMS: Record<MenuAuto, { name: string; description: string }> = {
  "header-collections": {
    name: "Header menu collections",
    description: "Lists the collections whose Header menu is on in Admin → Collections, in the order set there.",
  },
};
export const isMenuAuto = (value: unknown): value is MenuAuto => value === "header-collections";

// ── Reading a menu ──

export function countItems(items: readonly MenuItem[]): number {
  return items.reduce((total, item) => total + 1 + countItems(item.children), 0);
}

// How many levels an item and its sub-items take: 1 for an item without sub-items.
export function itemHeight(item: MenuItem): number {
  return 1 + item.children.reduce((tallest, child) => Math.max(tallest, itemHeight(child)), 0);
}

// The list's own column: the top-level items' titles, as Shopify's "Menu items" column.
export const menuSummary = (menu: Pick<Menu, "items">) => menu.items.map(item => item.title).join(", ");

export function* walkItems(items: readonly MenuItem[], depth = 1, parent: MenuItem | null = null): Generator<{ item: MenuItem; depth: number; parent: MenuItem | null }> {
  for (const item of items) {
    yield { item, depth, parent };
    yield* walkItems(item.children, depth + 1, item);
  }
}

export const findItem = (items: readonly MenuItem[], id: string) => {
  for (const entry of walkItems(items)) if (entry.item.id === id) return entry;
  return undefined;
};

// ── Links ──

export const isExternalLink = (url: string) => /^(?:https?:|mailto:|tel:)/i.test(url);

// Why a link can't be used, or null. An empty link is the caller's to judge: only an item with sub-items (a heading)
// may have none.
export function linkProblem(url: string): string | null {
  if (!url) return null;
  if (url.length > MENU_LIMITS.url) return `A link can be up to ${MENU_LIMITS.url} characters.`;
  if (/\s/.test(url)) return "A link can't contain spaces.";
  if (url.startsWith("/")) return url.startsWith("//") || url.includes("\\") ? "Use a link on this site that starts with a single /." : null;
  if (url.startsWith("#")) return url.length > 1 ? null : "Leave the link empty for a heading, or add a link.";
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes(".") ? null : "Enter a full web address, for example https://example.com.";
    } catch { return "Enter a full web address, for example https://example.com."; }
  }
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(url)) return null;
  if (/^tel:\+?[0-9()\-.]{5,}$/i.test(url)) return null;
  return "Use a link that starts with /, https://, mailto: or tel:.";
}

// A pasted address on this site is kept as its path, so the menu keeps working on another domain.
export function tidyLink(url: string, siteHosts: readonly string[] = []): string {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (siteHosts.includes(parsed.hostname.toLowerCase())) return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
  } catch { /* linkProblem says why */ }
  return trimmed;
}

// What a link on this site points at, for the editor's note under the link: the page, collection, product or post, or
// "missing" when no page answers at that address. Only links on this site are judged.
export type LinkTarget = { url: string; title: string; kind: "page" | "collection" | "product" | "post"; note?: string };
export function describeLink(url: string, targets: readonly LinkTarget[]): { target?: LinkTarget; missing: boolean } {
  if (!url.startsWith("/")) return { missing: false };
  const path = url.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  const target = targets.find(candidate => candidate.url === path);
  return target ? { target, missing: false } : { missing: true };
}

// ── Handles ──

export function handleFromName(name: string): string {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, MENU_LIMITS.handle).replace(/-+$/, "");
}
export const isHandle = (value: string) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= MENU_LIMITS.handle;

// ── Checking a save ──

// Errors by field: "title", "handle", "items" (the whole list), "item.<id>.title" and "item.<id>.url".
export type MenuErrors = Partial<Record<string, string>>;
export type MenuCheckContext = { id: string; stored?: Menu; now: string; takenHandles: ReadonlySet<string> };
export const itemField = (id: string, field: "title" | "url") => `item.${id}.${field}`;

const ITEM_ID = /^[A-Za-z0-9_-]{1,64}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const oneLine = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
let generated = 0;
export const newItemId = () => `item-${Date.now().toString(36)}${(generated++).toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export function checkMenu(value: unknown, context: MenuCheckContext): { menu: Menu; errors?: undefined } | { errors: MenuErrors; menu?: undefined } {
  const errors: MenuErrors = {};
  const input = isRecord(value) ? value : {};
  const title = oneLine(input.title);
  if (!title) errors.title = "Enter a name for the menu.";
  else if (title.length > MENU_LIMITS.name) errors.title = `A menu name can be up to ${MENU_LIMITS.name} characters.`;

  const handle = typeof input.handle === "string" && input.handle.trim() ? input.handle.trim().toLowerCase() : handleFromName(title);
  if (!handle) { if (!errors.title) errors.handle = "Enter a handle: lowercase letters, numbers and hyphens."; }
  else if (!isHandle(handle)) errors.handle = `A handle uses lowercase letters, numbers and single hyphens, up to ${MENU_LIMITS.handle} characters.`;
  else if (context.takenHandles.has(handle)) errors.handle = `Another menu already has the handle "${handle}".`;

  const seen = new Set<string>();
  let count = 0;
  let tooDeep = false;
  const readItems = (raw: unknown, depth: number): MenuItem[] => {
    if (!Array.isArray(raw)) return [];
    const items: MenuItem[] = [];
    for (const entry of raw) {
      if (!isRecord(entry)) continue;
      count += 1;
      let id = typeof entry.id === "string" && ITEM_ID.test(entry.id) && !seen.has(entry.id) ? entry.id : newItemId();
      while (seen.has(id)) id = newItemId();
      seen.add(id);
      const auto = isMenuAuto(entry.auto) ? entry.auto : undefined;
      const itemTitle = oneLine(entry.title);
      const url = typeof entry.url === "string" ? entry.url.trim() : "";
      const children = auto ? [] : readItems(entry.children, depth + 1);
      if (depth > MENU_LIMITS.depth) tooDeep = true;
      if (!itemTitle) errors[itemField(id, "title")] = "Enter a label.";
      else if (itemTitle.length > MENU_LIMITS.label) errors[itemField(id, "title")] = `A label can be up to ${MENU_LIMITS.label} characters.`;
      const problem = linkProblem(url);
      if (problem) errors[itemField(id, "url")] = problem;
      else if (!url && !auto && !children.length) errors[itemField(id, "url")] = "Add a link, or add sub-items to make this a heading.";
      items.push(auto ? { id, title: itemTitle, url, auto, children: [] } : { id, title: itemTitle, url, children });
    }
    return items;
  };
  const items = readItems(input.items, 1);
  if (tooDeep) errors.items = `Menus go ${MENU_LIMITS.depth} levels deep at most. Move the deepest items up a level.`;
  else if (count > MENU_LIMITS.items) errors.items = `A menu can have up to ${MENU_LIMITS.items} items. This one has ${count}.`;

  if (Object.keys(errors).length) return { errors };
  return { menu: { id: context.id, title, handle, items, createdAt: context.stored?.createdAt ?? context.now, editedAt: context.now } };
}

// ── What the storefront draws ──

export type StorefrontMenuItem = { id: string; title: string; url: string; children: StorefrontMenuItem[] };
export type AutoLists = Record<MenuAuto, ReadonlyArray<{ title: string; url: string }>>;

// An automatic item becomes its list. A heading left with nothing under it (an automatic list that is empty, say) is
// left out, so the storefront never shows a title with nothing to open.
export function resolveMenuItems(items: readonly MenuItem[], lists: AutoLists): StorefrontMenuItem[] {
  const resolved: StorefrontMenuItem[] = [];
  for (const item of items) {
    const children = item.auto
      ? (lists[item.auto] ?? []).map((entry, index) => ({ id: `${item.id}-${index}`, title: entry.title, url: entry.url, children: [] }))
      : resolveMenuItems(item.children, lists);
    if (!item.url && !children.length) continue;
    resolved.push({ id: item.id, title: item.title, url: item.url, children });
  }
  return resolved;
}

// A mega menu panel: each sub-item with its own sub-items is a column under its heading; sub-items without any are
// gathered, in their order, into one column without a heading, placed where the first of them is.
export type MegaColumn = { id: string; title: string; url: string; links: StorefrontMenuItem[] };
export function megaColumns(item: StorefrontMenuItem): MegaColumn[] {
  const columns: MegaColumn[] = [];
  let loose: MegaColumn | null = null;
  for (const child of item.children) {
    if (child.children.length) { columns.push({ id: child.id, title: child.title, url: child.url, links: child.children }); continue; }
    if (!loose) { loose = { id: `${item.id}-links`, title: "", url: "", links: [] }; columns.push(loose); }
    loose.links.push(child);
  }
  return columns;
}

// ── Changing the tree (the editor) ──

const mapItems = (items: readonly MenuItem[], change: (item: MenuItem) => MenuItem): MenuItem[] =>
  items.map(item => change({ ...item, children: mapItems(item.children, change) }));

export const updateItem = (items: readonly MenuItem[], id: string, patch: Partial<Omit<MenuItem, "id" | "children">>): MenuItem[] =>
  mapItems(items, item => item.id === id ? { ...item, ...patch } : item);

export const removeItem = (items: readonly MenuItem[], id: string): MenuItem[] =>
  items.filter(item => item.id !== id).map(item => ({ ...item, children: removeItem(item.children, id) }));

export function appendItem(items: readonly MenuItem[], parentId: string | null, item: MenuItem): MenuItem[] {
  if (parentId === null) return [...items, item];
  return items.map(entry => entry.id === parentId ? { ...entry, children: [...entry.children, item] } : { ...entry, children: appendItem(entry.children, parentId, item) });
}

// The list holding an item, and the item's place in it.
function siblingsOf(items: readonly MenuItem[], id: string): { list: readonly MenuItem[]; index: number; parentId: string | null } | undefined {
  const index = items.findIndex(item => item.id === id);
  if (index >= 0) return { list: items, index, parentId: null };
  for (const item of items) {
    const found = siblingsOf(item.children, id);
    if (found) return { ...found, parentId: found.parentId ?? item.id };
  }
  return undefined;
}
const replaceList = (items: readonly MenuItem[], parentId: string | null, list: MenuItem[]): MenuItem[] =>
  parentId === null ? list : items.map(item => item.id === parentId ? { ...item, children: list } : { ...item, children: replaceList(item.children, parentId, list) });

// Moves an item to another place among its siblings.
export function moveItemTo(items: readonly MenuItem[], id: string, index: number): MenuItem[] {
  const found = siblingsOf(items, id);
  if (!found) return [...items];
  const target = Math.max(0, Math.min(found.list.length - 1, index));
  if (target === found.index) return [...items];
  const list = [...found.list];
  const [moved] = list.splice(found.index, 1);
  list.splice(target, 0, moved);
  return replaceList(items, found.parentId, list);
}
export function moveItem(items: readonly MenuItem[], id: string, by: -1 | 1): MenuItem[] {
  const found = siblingsOf(items, id);
  return found ? moveItemTo(items, id, found.index + by) : [...items];
}

// What the editor can offer for an item: move it up or down, into the item above it (as its last sub-item) or out
// to its parent's level, right after the parent. Moving in is refused past three levels and into an automatic item.
export function itemMoves(items: readonly MenuItem[], id: string): { up: boolean; down: boolean; into: MenuItem | null; out: boolean } {
  const found = siblingsOf(items, id);
  const entry = findItem(items, id);
  if (!found || !entry) return { up: false, down: false, into: null, out: false };
  const above = found.index > 0 ? found.list[found.index - 1] : null;
  const into = above && !above.auto && entry.depth + itemHeight(entry.item) <= MENU_LIMITS.depth ? above : null;
  return { up: found.index > 0, down: found.index < found.list.length - 1, into, out: found.parentId !== null };
}

export function indentItem(items: readonly MenuItem[], id: string): MenuItem[] {
  const moves = itemMoves(items, id);
  const entry = findItem(items, id);
  if (!moves.into || !entry) return [...items];
  return appendItem(removeItem(items, id), moves.into.id, entry.item);
}

export function outdentItem(items: readonly MenuItem[], id: string): MenuItem[] {
  const found = siblingsOf(items, id);
  const entry = findItem(items, id);
  if (!found || !entry || found.parentId === null) return [...items];
  const without = removeItem(items, id);
  const parent = siblingsOf(without, found.parentId);
  if (!parent) return [...items];
  const list = [...parent.list];
  list.splice(parent.index + 1, 0, entry.item);
  return replaceList(without, parent.parentId, list);
}

// ── The menus a new database starts with ──
// The same links the header, the mobile menu and the footer showed before menus could be edited, with three changes.
// The footer's "Fine jewellery" went to /collections/fine-jewellery, which is no page; it goes to
// /collections/fine-jewelry. At the owner's request on 2026-12-14, Engagement Rings and Wedding Rings in the header
// have no mega menu: a click opens their page (DIRECT_HEADER_LINKS below). Jewelry keeps its own. And, at the owner's
// request the same day, the header ends at Jewelry: Ring Styles, Loose Stones and Gifts are no longer in it
// (RETIRED_HEADER_LINKS). Their pages stay. The footer's links are the owner's list of 2026-12-15 (withFooterLayout
// below).

export const DEFAULT_MENU_IDS: MenuPlacement = { header: "menu-main", footer: "menu-footer" };
export const ENGAGEMENT_RINGS_URL = "/collections/engagement";
export const WEDDING_RINGS_URL = "/collections/wedding";
export const RETIRED_HEADER_LINKS: readonly string[] = ["/ring-styles", "/collections/loose-stones", "/collections/gifts"];

export function defaultMenus(now: string): { menus: Menu[]; placement: MenuPlacement } {
  let next = 0;
  const item = (title: string, url: string, children: MenuItem[] = []): MenuItem => ({ id: `item-seed-${++next}`, title, url, children });
  const panel = () => [
    item("Shop by metal", "", ["Platinum", "Yellow Gold", "Rose Gold", "White Gold"].map(metal => item(metal, "/collections/engagement"))),
    { id: `item-seed-${++next}`, title: "Collections", url: "", auto: "header-collections" as const, children: [] },
    item("Guidance", "", [item("Diamond education", "/faq"), item("Our craft promise", "/faq"), item("Book an appointment", "/showroom"), item("Find your setting", "/")]),
  ];
  const main: Menu = {
    id: DEFAULT_MENU_IDS.header, title: "Main menu", handle: "main-menu", createdAt: now, editedAt: now,
    items: [
      item("Sale", "/collections/sale"),
      item("Ready-to-Ship", "/collections/ready-to-ship"),
      item("Engagement Rings", ENGAGEMENT_RINGS_URL),
      item("Wedding Rings", WEDDING_RINGS_URL),
      item("Jewelry", "/collections/fine-jewelry", panel()),
    ],
  };
  const footer: Menu = {
    id: DEFAULT_MENU_IDS.footer, title: "Footer menu", handle: "footer", createdAt: now, editedAt: now,
    items: [
      item("Shop", "", [item("Engagement Rings", "/collections/engagement"), item("Wedding Rings", "/collections/wedding"), item("Fine Jewelry", "/collections/fine-jewelry"), item("Best Sellers", "/collections/best-sellers"), item("Ready-to-Ship", "/collections/ready-to-ship")]),
      item("About Us", "", [item("Our Story", "/about"), item("Diamond Origins", "/about#origins"), item("Our Craftsmanship", "/about#craftsmanship"), item("Journal", "/blog")]),
      item("Client Care", "", [item("Shipping Policy", "/shipping-policy"), item("Returns & Exchanges", "/return-exchange-policy"), item("Ring Sizing", "/ring-sizing"), item("FAQs", "/faq"), item("Contact Us", "/contact")]),
      item("Policies", "", [item("Payment Policy", "/payment-policy"), item("Privacy Policy", "/privacy-policy"), item("Terms of Service", "/terms-of-service")]),
    ],
  };
  return { menus: [main, footer], placement: { ...DEFAULT_MENU_IDS } };
}

// The header links that lost their mega menu on 2026-12-14, at the owner's request: Engagement Rings, then Wedding
// Rings. A database that got the main menu before then still has those panels. Once per database and per link
// (src/lib/menu-store.ts), recorded under the link's own meta_store key, the panel goes. A link whose key is written
// is never looked at again, so sub-items the owner puts back in Admin → Menus stay, and a link added here later still
// gets its turn on a database where the others already ran.
export const DIRECT_HEADER_LINKS: ReadonlyArray<{ key: string; url: string }> = [
  { key: "menu-engagement-panel-v1", url: ENGAGEMENT_RINGS_URL },
  { key: "menu-wedding-panel-v1", url: WEDDING_RINGS_URL },
];

// In the seeded main menu only, every top-level item linking to exactly one of `urls` loses its sub-items. The item
// is found by its link, so a renamed one is found too, and nothing else about the menu changes. Returns the changed
// menu, or null when there is nothing to change.
export function withoutHeaderPanels(menu: Menu, urls: readonly string[]): Menu | null {
  if (menu.id !== DEFAULT_MENU_IDS.header) return null;
  let changed = false;
  const items = menu.items.map(item => {
    if (!urls.includes(item.url) || !item.children.length) return item;
    changed = true;
    return { ...item, children: [] };
  });
  return changed ? { ...menu, items } : null;
}

// A database that got the main menu before 2026-12-14 also has Ring Styles, Loose Stones and Gifts in the header.
// Once per database (src/lib/menu-store.ts) they go: in the seeded main menu only, every top-level item that has no
// sub-items and links to exactly one of RETIRED_HEADER_LINKS is taken out. The item is found by its link, so a
// renamed one is found too. One the owner gave sub-items is their own dropdown and stays, and so does a sub-item
// that links to one of these pages. Nothing else about the menu changes. Returns the changed menu, or null when
// there is nothing to change.
export function withoutRetiredHeaderLinks(menu: Menu): Menu | null {
  if (menu.id !== DEFAULT_MENU_IDS.header) return null;
  const items = menu.items.filter(item => !RETIRED_HEADER_LINKS.includes(item.url) || item.children.length > 0);
  return items.length === menu.items.length ? null : { ...menu, items };
}

// ── The places ──

// Where a save may put a menu. A place always shows a menu, so a menu can't leave a place empty: another menu is
// chosen for that place instead. Returns the new placement, or why not.
export function placeMenu(placement: MenuPlacement, menuId: string, choice: MenuPlaceChoice): { placement: MenuPlacement; error?: undefined } | { error: string; placement?: undefined } {
  const holds = (Object.keys(placement) as MenuPlace[]).filter(place => placement[place] === menuId);
  const leaving = holds.filter(place => place !== choice);
  if (leaving.length) {
    const place = leaving[0];
    return { error: `The ${place === "header" ? "header" : "footer"} always shows a menu. To take this one out, open another menu and choose "${placeLabel(place)}" for it.` };
  }
  if (choice === "none") return { placement: { ...placement } };
  return { placement: { ...placement, [choice]: menuId } };
}

export const menuPlaces = (placement: MenuPlacement, menuId: string): MenuPlace[] =>
  (Object.keys(placement) as MenuPlace[]).filter(place => placement[place] === menuId);

// ── The footer's links, 2026-12-15 ──
// At the owner's request on 2026-12-15 the footer follows the owner's list (defaultMenus above): links in Title Case,
// "Best Sellers" in place of "Ring styles", "Our Craftsmanship" in place of "Our ateliers", "Contact Us" moved from
// Policies to Client Care, and no "Client reviews" link (the /reviews page stays). A footer saved before then gets the
// new links once per database (updateFooterLayoutOnce in src/lib/menu-store.ts), but only while it is exactly the
// footer it was seeded with, with or without the "Client reviews" link added on 2026-12-14. withFooterLayout returns
// null, and the menu stays as it is, for any other footer: one the owner changed in Admin → Menus is theirs.
const FOOTER_BEFORE_2026_12_15: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
  ["Shop", [["Engagement rings", "/collections/engagement"], ["Wedding rings", "/collections/wedding"], ["Fine jewellery", "/collections/fine-jewelry"], ["Ring styles", "/ring-styles"], ["Ready-to-ship", "/collections/ready-to-ship"]]],
  ["About us", [["Our story", "/about"], ["Diamond origins", "/about#origins"], ["Our ateliers", "/about#ateliers"], ["Journal", "/blog"]]],
  ["Client care", [["Shipping Policy", "/shipping-policy"], ["Returns & exchanges", "/return-exchange-policy"], ["Ring sizing", "/ring-sizing"], ["FAQs", "/faq"]]],
  ["Policies", [["Payment Policy", "/payment-policy"], ["Privacy Policy", "/privacy-policy"], ["Terms of Service", "/terms-of-service"], ["Contact us", "/contact"]]],
];

const footerOutline = (items: MenuItem[]) =>
  JSON.stringify(items.map(column => [column.title, column.url, column.auto ?? "", column.children.map(link => [link.title, link.url, link.children.length])]));

const oldFooterOutline = (withReviewsLink: boolean) => JSON.stringify(FOOTER_BEFORE_2026_12_15.map(([title, links]) => [
  title, "", "", [...links, ...(withReviewsLink && title === "Client care" ? [["Client reviews", "/reviews"] as const] : [])].map(([text, url]) => [text, url, 0]),
]));

export function withFooterLayout(menu: Menu): Menu | null {
  const outline = footerOutline(menu.items);
  if (outline !== oldFooterOutline(false) && outline !== oldFooterOutline(true)) return null;
  const seeded = defaultMenus(menu.editedAt).menus.find(seed => seed.id === DEFAULT_MENU_IDS.footer);
  return seeded ? { ...menu, items: seeded.items } : null;
}
