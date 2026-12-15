import "server-only";

import type Database from "better-sqlite3";
import {
  DEFAULT_MENU_IDS, DIRECT_HEADER_LINKS, checkMenu, defaultMenus, menuPlaces, placeMenu, withoutHeaderPanels, withoutRetiredHeaderLinks,
  type Menu, type MenuErrors, type MenuPlace, type MenuPlaceChoice, type MenuPlacement,
} from "@/lib/menus";

import { withFooterLayout } from "@/lib/menus";

// The server side of Admin → Menus. The rules are in src/lib/menus.ts. Menus are entity_store rows of the kind
// "menus" (so the data export keeps them), and which menu shows in the header and which in the footer is the
// meta_store row "menu-placement". Both change only through the functions here.

type Sqlite = Database.Database;
export const MENU_KIND = "menus";
const PLACEMENT_KEY = "menu-placement";
const HEADER_TRIM_KEY = "menu-header-trim-v1";

export type MenuRow = Menu & { places: MenuPlace[] };
export type MenuRefusal = { status: 400 | 404 | 409; error: string; errors?: MenuErrors; menu?: MenuRow };

export const STALE_MENU = "This menu was changed in another tab. Reload to see the changes.";
export const MISSING_MENU = "That menu does not exist.";

const readAll = (db: Sqlite) => (db.prepare("SELECT json FROM entity_store WHERE kind=?").all(MENU_KIND) as Array<{ json: string }>).map(row => JSON.parse(row.json) as Menu);
const readOne = (db: Sqlite, id: string) => { const row = db.prepare("SELECT json FROM entity_store WHERE kind=? AND id=?").get(MENU_KIND, id) as { json: string } | undefined; return row ? JSON.parse(row.json) as Menu : undefined; };
const write = (db: Sqlite, menu: Menu) => db.prepare("INSERT INTO entity_store (kind,id,json,updated_at) VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(MENU_KIND, menu.id, JSON.stringify(menu), new Date().toISOString());
const writePlacement = (db: Sqlite, placement: MenuPlacement) => db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET json=excluded.json,updated_at=excluded.updated_at").run(PLACEMENT_KEY, JSON.stringify(placement), new Date().toISOString());
// Strictly later than the stored time, so two saves within one millisecond still tell a stale tab apart.
const later = (previous?: string) => new Date(Math.max(Date.now(), previous ? Date.parse(previous) + 1 : 0)).toISOString();

// Engagement Rings and Wedding Rings in the header lost their mega menus on 2026-12-14 (DIRECT_HEADER_LINKS and
// withoutHeaderPanels in src/lib/menus.ts). This takes them out of a main menu seeded before then, once per database
// and per link: each link's key is written even when nothing changed, so sub-items the owner adds back in Admin →
// Menus stay after a restart, and a link whose key is already written is left alone (a database where only the
// Engagement Rings change ran gets the Wedding Rings one, and keeps whatever Engagement Rings has now). A new database
// has no main menu yet when this runs, so it only writes the keys, and the seed after it has no panels there. The
// menu is written once, with editedAt moved on, so an admin tab still open on the old copy gets the 409 "changed in
// another tab" instead of saving a panel back. A missing or unreadable main menu is left as it is: it must not stop
// the database from opening.
function dropHeaderPanelsOnce(db: Sqlite, now: string) {
  const due = () => DIRECT_HEADER_LINKS.filter(link => !db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(link.key));
  if (!due().length) return;
  db.transaction(() => {
    const links = due();
    if (!links.length) return;
    let update: Menu | null = null;
    try {
      const stored = readOne(db, DEFAULT_MENU_IDS.header);
      const changed = stored ? withoutHeaderPanels(stored, links.map(link => link.url)) : null;
      if (stored && changed) update = { ...changed, editedAt: later(stored.editedAt) };
    } catch { update = null; }
    if (update) write(db, update);
    for (const link of links) db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?)").run(link.key, JSON.stringify({ completedAt: now }), now);
  }).immediate();
}

// Ring Styles, Loose Stones and Gifts left the header on 2026-12-14 (withoutRetiredHeaderLinks in src/lib/menus.ts).
// This takes them out of a main menu seeded before then, once per database, in the same way as the change above: the
// key is written even when nothing changed, so a link the owner puts back in Admin → Menus stays after a restart; a
// new database only gets the key, and the seed after it has no such links; editedAt moves on, so an admin tab still
// open on the old copy gets the 409 instead of saving the three links back; and a missing or unreadable main menu is
// left as it is.
function dropRetiredHeaderLinksOnce(db: Sqlite, now: string) {
  const done = () => Boolean(db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(HEADER_TRIM_KEY));
  if (done()) return;
  db.transaction(() => {
    if (done()) return;
    let update: Menu | null = null;
    try {
      const stored = readOne(db, DEFAULT_MENU_IDS.header);
      const changed = stored ? withoutRetiredHeaderLinks(stored) : null;
      if (stored && changed) update = { ...changed, editedAt: later(stored.editedAt) };
    } catch { update = null; }
    if (update) write(db, update);
    db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?)").run(HEADER_TRIM_KEY, JSON.stringify({ completedAt: now }), now);
  }).immediate();
}

// A database without menus gets the ones the storefront showed before menus could be edited (with the changes listed
// at defaultMenus). Runs when the database opens and after "Reset demo data". A database that has its placement
// already is left alone, even with no menus, apart from the one-time changes above.
export function ensureMenus(db: Sqlite, now: string = new Date().toISOString()): boolean {
  dropHeaderPanelsOnce(db, now);
  dropRetiredHeaderLinksOnce(db, now);
  if (db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(PLACEMENT_KEY)) return false;
  const seed = defaultMenus(now);
  db.transaction(() => {
    for (const menu of seed.menus) if (!readOne(db, menu.id)) write(db, menu);
    writePlacement(db, seed.placement);
  })();
  return true;
}

export function menuPlacement(db: Sqlite): MenuPlacement {
  const row = db.prepare("SELECT json FROM meta_store WHERE key=?").get(PLACEMENT_KEY) as { json: string } | undefined;
  const stored = row ? JSON.parse(row.json) as Partial<MenuPlacement> : {};
  return { header: typeof stored.header === "string" ? stored.header : "", footer: typeof stored.footer === "string" ? stored.footer : "" };
}

const withPlaces = (menu: Menu, placement: MenuPlacement): MenuRow => ({ ...menu, places: menuPlaces(placement, menu.id) });

// By name, as Shopify's list. entityList's order (last written first) is no order for a list.
export function listMenus(db: Sqlite): MenuRow[] {
  const placement = menuPlacement(db);
  return readAll(db).map(menu => withPlaces(menu, placement)).sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

export function getMenu(db: Sqlite, id: string): MenuRow | undefined {
  const menu = readOne(db, id);
  return menu ? withPlaces(menu, menuPlacement(db)) : undefined;
}

// The menus the storefront shows. A place whose menu has gone shows nothing rather than failing the page.
export function storefrontMenus(db: Sqlite): Record<MenuPlace, Menu | undefined> {
  const placement = menuPlacement(db);
  return { header: placement.header ? readOne(db, placement.header) : undefined, footer: placement.footer ? readOne(db, placement.footer) : undefined };
}

const takenHandles = (db: Sqlite, id: string) => new Set(readAll(db).filter(menu => menu.id !== id).map(menu => menu.handle));
const isPlaceChoice = (value: unknown): value is MenuPlaceChoice => value === "header" || value === "footer" || value === "none";
const refused = (errors: MenuErrors): MenuRefusal => ({ status: 400, error: Object.values(errors)[0] ?? "Check the menu's fields.", errors });

function placeAfterSave(db: Sqlite, id: string, place: unknown): MenuRefusal | null {
  if (place === undefined) return null;
  if (!isPlaceChoice(place)) return refused({ place: "Choose where the menu shows." });
  const placed = placeMenu(menuPlacement(db), id, place);
  if (placed.error !== undefined) return refused({ place: placed.error });
  writePlacement(db, placed.placement);
  return null;
}

export function createMenu(db: Sqlite, value: unknown, place?: unknown): { status: 200; menu: MenuRow } | MenuRefusal {
  return db.transaction((): { status: 200; menu: MenuRow } | MenuRefusal => {
    const id = `menu-${crypto.randomUUID()}`;
    const check = checkMenu(value, { id, now: new Date().toISOString(), takenHandles: takenHandles(db, id) });
    if (check.errors) return refused(check.errors);
    // A new menu holds no place yet, so the only refusal is a choice that is not a place.
    if (place !== undefined && !isPlaceChoice(place)) return refused({ place: "Choose where the menu shows." });
    write(db, check.menu);
    placeAfterSave(db, id, place);
    return { status: 200, menu: withPlaces(check.menu, menuPlacement(db)) };
  }).immediate();
}

// seenEditedAt is the editedAt the page was opened with. Out of date, nothing changes and the answer is 409 with the
// stored menu, so the page can keep what was typed and say why.
export function updateMenu(db: Sqlite, id: string, value: unknown, seenEditedAt: unknown, place?: unknown): { status: 200; menu: MenuRow } | MenuRefusal {
  return db.transaction((): { status: 200; menu: MenuRow } | MenuRefusal => {
    const stored = getMenu(db, id);
    if (!stored) return { status: 404, error: MISSING_MENU };
    if (seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_MENU, menu: stored };
    const { places: _places, ...record } = stored;
    const check = checkMenu(value, { id, stored: record, now: later(stored.editedAt), takenHandles: takenHandles(db, id) });
    if (check.errors) return refused(check.errors);
    const placeRefusal = placeAfterSave(db, id, place);
    if (placeRefusal) return placeRefusal;
    write(db, check.menu);
    return { status: 200, menu: withPlaces(check.menu, menuPlacement(db)) };
  }).immediate();
}

// A menu shown in the header or the footer can't be deleted: another menu is chosen for that place first.
export function deleteMenu(db: Sqlite, id: string, seenEditedAt?: unknown): { status: 200; deleted: true } | MenuRefusal {
  return db.transaction((): { status: 200; deleted: true } | MenuRefusal => {
    const stored = getMenu(db, id);
    if (!stored) return { status: 404, error: MISSING_MENU };
    if (seenEditedAt !== undefined && seenEditedAt !== stored.editedAt) return { status: 409, error: STALE_MENU, menu: stored };
    if (stored.places.length) {
      const place = stored.places[0] === "header" ? "header" : "footer";
      return { status: 400, error: `This menu is shown in the ${place}, so it can't be deleted. Open another menu and choose it for the ${place} first.` };
    }
    db.prepare("DELETE FROM entity_store WHERE kind=? AND id=?").run(MENU_KIND, id);
    return { status: 200, deleted: true };
  }).immediate();
}

// The footer's links of 2026-12-15 (withFooterLayout in src/lib/menus.ts), given to the menu placed in the footer once
// per database, and only while it is the untouched old seed. The key is written even when nothing changed, so later
// edits in Admin → Menus are never undone after a restart. Runs after ensureMenus, so a new database already has the
// new links from the seed and only gets the key. The menu's editedAt moves on, so an admin tab still open on the old
// copy gets the 409 "changed in another tab" instead of saving the old links back. A missing or unreadable menu is
// left as it is: it must not stop the database from opening. (It replaces the 2026-12-14 "Client reviews" step, whose
// key "menu-footer-reviews-link-v1" is no longer read: the owner's list has no such link.)
const FOOTER_LAYOUT_KEY = "menu-footer-layout-2026-12-15";

export function updateFooterLayoutOnce(db: Sqlite, now: string = new Date().toISOString()) {
  const done = () => Boolean(db.prepare("SELECT 1 FROM meta_store WHERE key=?").get(FOOTER_LAYOUT_KEY));
  if (done()) return;
  db.transaction(() => {
    if (done()) return;
    let update: Menu | null = null;
    try {
      const footerId = menuPlacement(db).footer;
      const stored = footerId ? readOne(db, footerId) : undefined;
      const changed = stored ? withFooterLayout(stored) : null;
      if (stored && changed) update = { ...changed, editedAt: later(stored.editedAt) };
    } catch { update = null; }
    if (update) write(db, update);
    db.prepare("INSERT INTO meta_store (key,json,updated_at) VALUES (?,?,?)").run(FOOTER_LAYOUT_KEY, JSON.stringify({ completedAt: now }), now);
  }).immediate();
}
