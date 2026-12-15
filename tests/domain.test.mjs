import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { cardMetalOptions, caratChoices, cartLineKey, diamondShapes, metalChoices, metalError, metalOptions, metalSurcharge, parseMetal, parseShape, productHref, productPrice, purityLabels } from "../src/lib/product-options.ts";
import { DIAMOND_SIZES, caratValue, diamondSizeChoices, diamondSizeError } from "../src/lib/diamond-sizes.ts";
import { RING_SIZES, RING_SIZE_CHART, isRingSize, ringSizeText } from "../src/lib/ring-sizes.ts";
import { TYPEAHEAD_RESET_MS, typeaheadMatch } from "../src/lib/option-select.ts";
import { ENGRAVING_MAX_LENGTH, engravingError, engravingText, normalizeEngraving } from "../src/lib/engraving.ts";
import { collectionSubcategories } from "../src/data/collection-subcategories.ts";
import { DIRECT_HEADER_LINKS, MENU_LIMITS, RETIRED_HEADER_LINKS, appendItem, checkMenu, countItems, defaultMenus, describeLink, findItem, handleFromName, indentItem, itemHeight, itemMoves, megaColumns, menuPlaces, menuSummary, moveItem, moveItemTo, outdentItem, placeMenu, removeItem, resolveMenuItems, tidyLink, updateItem, walkItems, withoutHeaderPanels, withoutRetiredHeaderLinks } from "../src/lib/menus.ts";
import { BLOG_COLORS, blogHtmlToEditorHtml, blogHtmlToText, legacyBodyToHtml, parseVideoUrl, renderBlogHtml, sanitizeBlogHtml, storedBodyToHtml, textExcerpt } from "../src/lib/blog-content.ts";
import { BLOG_LIMITS, DEFAULT_BLOG, blogNames, blogVisibility, checkBlogPost, isPostLive, postListingDescription, postListingTitle } from "../src/lib/blog-posts.ts";
import { FILES_PER_PAGE, FILE_LIMITS, checkFileChange, cleanFileName, displayFileName, extensionFor, filterFiles, folderNameError, formatFileSize, pageOfFiles, referenceSummary, sortFiles } from "../src/lib/files.ts";
import { META_LIMITS, blankDefinitionFields, checkDefinition, checkEntry, cleanProductMetaobjects, defaultMetaobjects, detailConditionOptions, detailConditionValue, entryLabel, metaobjectStats, parseDetailCondition, productDetailRows, typeFromName } from "../src/lib/metaobjects.ts";
import { collectionContent } from "../src/data/collection-content.ts";
import { builtInCollections, builtInSlugs, isBuiltInSlug, selectBuiltInProducts } from "../src/data/built-in-collections.ts";
import { COLLECTION_LIMITS, applyManualMembers, collectionHandleError, collectionKind, handPickedIds, handleFromTitle, hasHandPicked, matchesRule, readCollectionInput, readSeoInput, reconcileMembership, ruleError, ruleFields } from "../src/lib/collection-rules.ts";
import { PRODUCTS_PER_PAGE, clampPage, pageCount, paginationItems, parsePage } from "../src/lib/pagination.ts";
import { collectionSearch, parseSort, readFilters } from "../src/lib/collection-url.ts";
import { MIN_SESSION_SECRET_LENGTH, adminPassword, sessionSecret, usesDemoPassword } from "../src/lib/auth-config.ts";
import { sqliteDatabasePath } from "../src/lib/sqlite-storage.ts";
import { BLOG_COVER_SIZE, COLLECTION_IMAGE_SIZE, PRODUCT_IMAGE_SIZE, imageNeedsUnoptimized, isAllowedImageSrc, isMediaId, mediaIdFromSrc, resolveSiteImage, resolveSiteImages, shapeImageKey, shapeTileImageKey, siteImageGroups, siteImageSlots, sizeLabel, sizeVerdict, subcategoryImageKey, subcategorySlots, uploadDimensions } from "../src/lib/site-images.ts";
import { MAX_IMAGE_SIDE, MAX_UPLOAD_BYTES, imageInfo } from "../src/lib/image-info.ts";
import { DEFAULT_CURRENCY, STATIC_USD_RATES, STATIC_RATES_UPDATED_AT, currencyAmount, currencyOptions, currencySymbol, formatCurrencyAmount, isCurrencyCode } from "../src/lib/currency.ts";
import { inferJewelryType, isJewelryType, migrateProductJewelryTypes } from "../src/lib/jewelry-type.ts";
import * as purchasing from "../src/lib/purchase-orders.ts";
import { ADJUSTMENT_REASONS, INVENTORY_EVENTS, LOW_STOCK_DEFAULT, NOTE_MAX_LENGTH, OPEN_ORDER_STATUSES, STOCK_LIMIT, applyStockChanges, canBuy, checkAdjustment, checkoutStockProblem, committedByProduct, committedHolds, csvSafeText, inventoryKey, inventoryRows, inventoryStatus, isOpenOrder, keepStoredStock, lowStockLevel, mergeStockChanges, openingStockError, orderLineMetal, orderQuantities, orderWriteError, productAvailability, soldOutMetals, stockSettingsError, stockTotal, storedAvailable, wholeQuantity } from "../src/lib/inventory.ts";

const root = resolve(import.meta.dirname, "..");
const read = (relativePath) => readFileSync(resolve(root, relativePath), "utf8");

const repository = read("src/lib/admin-repository.ts");
const inventoryStore = read("src/lib/inventory-store.ts");
const types = read("src/shared/admin-types.ts");
const storefrontCss = read("src/app/storefront.css");
const header = read("src/components/layout/header.tsx");
const currencyStore = read("src/components/commerce/currency-store.tsx");
const currencySelector = read("src/components/layout/currency-selector.tsx");
const fxRateStore = read("src/lib/fx-rate-store.ts");

test("jewelry types follow the legacy name rules and accept only the five saved values", () => {
  for (const [name, type] of [
    ["Mira Diamond Hoops", "earring"], ["Mira Golden Hoop", "earring"], ["Mira Diamond Drop", "earring"],
    ["Mira Pendant Light", "necklace"], ["Mira Open Band", "bracelet"], ["Diamond Cuff", "bracelet"],
    ["Gold Bangle", "bracelet"], ["Aaria Classic Solitaire", "ring"], ["Mira Diamond Band", "ring"],
  ]) {
    assert.equal(inferJewelryType(name), type);
    assert.equal(inferJewelryType(name.toLowerCase()), type);
  }
  for (const type of ["ring", "earring", "bracelet", "necklace", "loose-stone"]) assert.equal(isJewelryType(type), true);
  for (const type of [undefined, null, "earrings", "Ring", "invalid"]) assert.equal(isJewelryType(type), false);
});

test("jewelry type backfill preserves saved types, pricing, timestamps and existing migration markers across restarts", () => {
  const fixture = mkdtempSync(join(tmpdir(), "gemoire-jewelry-type-test-"));
  const filename = join(fixture, "migration.db");
  let db = new Database(filename);
  try {
    db.exec("CREATE TABLE entity_store (kind TEXT, id TEXT, json TEXT, updated_at TEXT, PRIMARY KEY(kind,id)); CREATE TABLE meta_store (key TEXT PRIMARY KEY, json TEXT, updated_at TEXT);");
    db.prepare("INSERT INTO meta_store VALUES (?, ?, ?)").run("currency-base-usd-v1", "{}", "2026-01-01");
    const originals = [
      { id: "legacy", name: "Mira Golden Hoop", priceUsd: 1250, priceAud: 1900, stock: 4, baseCurrency: "USD" },
      { id: "admin-choice", name: "Mira Golden Hoop", jewelryType: "necklace", priceUsd: 1400, status: "draft" },
      { id: "explicit-ring", name: "Mira Open Band", jewelryType: "ring", priceUsd: 1900 },
    ];
    for (const value of originals) db.prepare("INSERT INTO entity_store VALUES (?, ?, ?, ?)").run("products", value.id, JSON.stringify(value), "2026-02-01");
    db.prepare("INSERT INTO entity_store VALUES (?, ?, ?, ?)").run("orders", "untouched", '{"name":"Pendant"}', "2026-03-01");
    migrateProductJewelryTypes(db);
    const row = id => db.prepare("SELECT * FROM entity_store WHERE kind='products' AND id=?").get(id);
    assert.deepEqual(JSON.parse(row("legacy").json), { ...originals[0], jewelryType: "earring" });
    for (const original of originals.slice(1)) assert.equal(row(original.id).json, JSON.stringify(original));
    for (const original of originals) assert.equal(row(original.id).updated_at, "2026-02-01");
    assert.equal(db.prepare("SELECT json FROM entity_store WHERE kind='orders'").get().json, '{"name":"Pendant"}');
    assert.equal(db.prepare("SELECT updated_at FROM meta_store WHERE key='currency-base-usd-v1'").get().updated_at, "2026-01-01");
    db.prepare("UPDATE entity_store SET json=? WHERE id='legacy'").run(JSON.stringify({ ...originals[0], name: "Pendant renamed", jewelryType: "loose-stone" }));
    db.close();
    db = new Database(filename);
    migrateProductJewelryTypes(db);
    assert.equal(JSON.parse(row("legacy").json).jewelryType, "loose-stone");
    assert.equal(db.prepare("SELECT total_changes() AS count").get().count, 0, "completed migration must perform no writes");
  } finally {
    db.close();
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("jewelry type backfill rolls back all changes if a legacy record cannot be read", () => {
  const db = new Database(":memory:");
  try {
    db.exec("CREATE TABLE entity_store (kind TEXT, id TEXT, json TEXT, updated_at TEXT, PRIMARY KEY(kind,id)); CREATE TABLE meta_store (key TEXT PRIMARY KEY, json TEXT, updated_at TEXT);");
    const original = '{"name":"Golden Hoop"}';
    db.prepare("INSERT INTO entity_store VALUES ('products', ?, ?, 'unchanged')").run("a", original);
    db.prepare("INSERT INTO entity_store VALUES ('products', ?, ?, 'unchanged')").run("z", "invalid JSON");
    assert.throws(() => migrateProductJewelryTypes(db));
    assert.equal(db.prepare("SELECT json FROM entity_store WHERE id='a'").get().json, original);
    assert.equal(db.prepare("SELECT count(*) AS count FROM meta_store").get().count, 0);
  } finally {
    db.close();
  }
});

test("currency registry covers and formats all 92 requested currencies from USD rates", () => {
  const expectedCodes = "AED AFN AMD ANG AUD AWG AZN BBD BDT BIF BND BOB BSD BWP BZD CAD CDF CNY CRC CVE DJF DKK DOP DZD EGP ETB EUR FJD FKP GBP GMD GNF GTQ GYD HKD HNL IDR ILS JMD JPY KES KGS KHR KMF KRW KYD KZT LAK LBP LKR MAD MMK MNT MOP MUR MVR MWK MYR NGN NIO NPR NZD PEN PGK PHP PKR PYG QAR RWF SBD SGD SHP SLL STD THB TJS TOP TTD TWD TZS UGX USD UYU UZS VND VUV WST XAF XCD XOF XPF YER".split(" ");
  assert.equal(currencyOptions.length, 92);
  assert.equal(new Set(currencyOptions.map(option => option.code)).size, 92);
  assert.deepEqual(currencyOptions.map(option => option.code), expectedCodes);
  assert.deepEqual(Object.keys(STATIC_USD_RATES).sort(), [...expectedCodes].sort());
  assert.equal(DEFAULT_CURRENCY, "USD");
  assert.equal(STATIC_USD_RATES.USD, 1);
  for (const code of expectedCodes) assert.ok(STATIC_USD_RATES[code] > 0, `${code} needs a positive fallback rate`);

  const sampleRates = { ...STATIC_USD_RATES, USD: 1, AUD: 1.55, JPY: 155.25 };
  assert.equal(currencyAmount(100, "USD", sampleRates), 100);
  assert.equal(currencyAmount(100, "AUD", sampleRates), 155);
  assert.equal(currencyAmount(100, "JPY", sampleRates), 15525);
  for (const code of ["AUD", "USD", "JPY", "CNY", "AED", "EUR", "GBP", "BDT", "XOF", "VND"]) {
    const option = currencyOptions.find(item => item.code === code);
    assert.ok(option);
    const converted = currencyAmount(1234, code, sampleRates);
    assert.equal(formatCurrencyAmount(1234, code, sampleRates), new Intl.NumberFormat(option.locale, { style: "currency", currency: code }).format(converted));
    assert.ok(currencySymbol(code).length > 0);
  }
  assert.equal(isCurrencyCode("EUR"), true);
  assert.equal(isCurrencyCode("CHF"), false);
});

test("currency choice is searchable, persistent, responsive, and next to the call link", () => {
  assert.match(header, /<HeaderPhone\/><CurrencySelector\/>/, "desktop currency control must sit beside the phone link");
  assert.match(header, /<CurrencySelector mobile\/>/, "mobile navigation must retain currency selection");
  assert.match(currencySelector, /placeholder="Search"/);
  assert.match(currencySelector, /role="listbox"/);
  assert.match(currencySelector, /event\.key !== "Escape"/);
  assert.match(currencySelector, /event\.key === "ArrowDown"/);
  assert.match(currencySelector, /event\.key === "Home"/);
  assert.match(currencySelector, /currencySymbol/, "search must include symbols resolved by Intl");
  assert.match(currencyStore, /gemoire_currency/, "the selection must persist between visits");
  assert.match(currencyStore, /fetch\("\/api\/currency\/rates"\)/, "rates must load once through the shared store");
  assert.match(currencyStore, /sessionRatesRequest \?\?=/, "client requests must be cached for the session");
  assert.match(currencyStore, /formatCurrencyAmount/, "all consumers must share one formatter");
  assert.match(storefrontCss, /\.currency-popover \{[^}]*position: absolute/s, "desktop selector must use an anchored popover");
  assert.match(storefrontCss, /\.mobile-menu \.currency-popover \{[^}]*bottom: calc\(100% \+ 9px\)[^}]*position: absolute/s, "mobile selector must overlay without shifting the menu");
});

test("FX route provides live caching and a never-empty SQLite/static fallback chain", () => {
  const route = read("src/app/api/currency/rates/route.ts");
  assert.match(route, /FX_RATES_API_KEY/);
  assert.match(route, /openexchangerates\.org\/api\/latest\.json/);
  assert.match(route, /15 \* 60 \* 1000/, "upstream cache must not exceed 15 minutes");
  assert.match(route, /return \[code, Number\.isFinite\(providerRate\)/, "provider USD-base rates must be used directly");
  assert.match(route, /persistFxRates\(derived, updatedAt\)/);
  assert.match(route, /readPersistedFxRates\(\)/);
  assert.match(route, /STATIC_USD_RATES/);
  assert.match(route, /base: "USD"/);
  assert.match(route, /source: "fallback"/);
});

test("FX snapshots persist in the existing SQLite database contract", () => {
  const fixture = mkdtempSync(join(tmpdir(), "gemoire-fx-test-"));
  const filename = join(fixture, "gemoire-admin.db");
  let db;
  try {
    const rates = { AUD: 1.55, USD: 1, JPY: 155.25 };
    db = new Database(filename);
    db.exec("CREATE TABLE fx_rates_usd (code TEXT PRIMARY KEY, rate REAL NOT NULL, updated_at TEXT NOT NULL)");
    const insert = db.prepare("INSERT INTO fx_rates_usd (code, rate, updated_at) VALUES (?, ?, ?)");
    db.transaction(() => Object.entries(rates).forEach(([code, rate]) => insert.run(code, rate, STATIC_RATES_UPDATED_AT)))();
    assert.deepEqual(db.prepare("SELECT code, rate, updated_at FROM fx_rates_usd ORDER BY code").all(), [
      { code: "AUD", rate: 1.55, updated_at: STATIC_RATES_UPDATED_AT },
      { code: "JPY", rate: 155.25, updated_at: STATIC_RATES_UPDATED_AT },
      { code: "USD", rate: 1, updated_at: STATIC_RATES_UPDATED_AT },
    ]);
    assert.match(fxRateStore, /sqliteDatabasePath\(\)/, "FX snapshots must share the existing database path");
    assert.match(fxRateStore, /CREATE TABLE IF NOT EXISTS fx_rates_usd/);
    assert.match(fxRateStore, /ON CONFLICT\(code\) DO UPDATE/);
    assert.match(fxRateStore, /DELETE FROM fx_rates_usd/);
  } finally {
    db?.close();
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("every public price surface derives display values from canonical USD", () => {
  const publicPriceFiles = [
    "src/components/commerce/product-card.tsx",
    "src/components/commerce/product-detail.tsx",
    "src/components/commerce/cart-drawer.tsx",
    "src/components/commerce/cart-store.tsx",
    "src/app/cart/page.tsx",
    "src/app/checkout/page.tsx",
    "src/app/account/page.tsx",
    "src/app/invoice/[number]/page.tsx",
    "src/components/layout/header.tsx",
    "src/components/marketing/newsletter-band.tsx",
  ];
  for (const filename of publicPriceFiles) {
    const source = read(filename);
    assert.doesNotMatch(source, /usdFromAud|subtotalAud|adjustedAud|discountAud/, `${filename} still uses a parallel AUD conversion path`);
  }
  const invoice = read("src/app/invoice/[number]/page.tsx");
  assert.match(invoice, /CurrencyAmount usd=\{invoice\.totalUsd\}/);
  assert.doesNotMatch(invoice, /AUD \$|USD \$/);
  assert.match(read("src/components/commerce/cart-store.tsx"), /usdPrice/);
});

test("admin pricing, reporting, settings, and stored records are USD based", () => {
  const usdAdminFiles = [
    "src/app/admin/page.tsx",
    "src/app/admin/activity/page.tsx",
    "src/components/admin/orders.tsx",
    "src/components/admin/invoices.tsx",
    "src/components/admin/customers.tsx",
    "src/components/admin/reports.tsx",
    "src/components/admin/connected-reports.tsx",
    "src/components/admin/connected-admin-screens.tsx",
    "src/components/admin/live-settings-screen.tsx",
    "src/components/admin/repository-catalog-extras.tsx",
    "src/components/admin/discounts/discounts-list.tsx",
    "src/components/admin/discounts/discount-editor.tsx",
  ];
  for (const filename of usdAdminFiles) {
    const source = read(filename);
    assert.doesNotMatch(source, /formatAdminAud|\bTotal AUD\b|\bRevenue AUD\b|\bGST AUD\b|\bAUD value\b|\(AUD\)/, `${filename} still exposes AUD as the admin base`);
  }
  assert.match(read("src/components/admin/connected-product-editor.tsx"), /Price USD \*/);
  assert.doesNotMatch(read("src/components/admin/connected-product-editor.tsx"), /Price AUD/);
  assert.match(repository, /currency-base-usd-v1/, "existing SQLite records need a one-time USD migration");
  assert.match(repository, /baseCurrency: "USD"/, "new admin records must declare USD as their base");
  assert.match(repository, /currencyPair: "USD \+ local currencies"/);
  assert.match(types, /baseCurrency\?: "USD"/);
});

test("header exposes the requested click-to-call number", () => {
  assert.match(header, /href="tel:\+918849760876"/, "the phone number must use a direct telephone link");
  assert.match(header, /Contact Us/, "visitors must see the contact label");
  assert.match(header, /\+91 884 976 0876/, "the requested formatted phone number must be visible");
  assert.match(storefrontCss, /\.header-inner > \.header-contact \{ grid-column: 1; grid-row: 1; \}/, "the call link must stay on the left side of the header");
  assert.match(header, /<HeaderPhone compact\/>/, "mobile visitors must retain a compact call action");
});

test("desktop header: pinned as one row once it has scrolled away, with a spacer so the page does not move", () => {
  assert.match(header, /const PIN_AT = 64;/, "the header pins once only 64px of it are left on screen");
  assert.match(header, /window\.matchMedia\("\(min-width: 1024px\)"\)/, "only from 1024px up");
  assert.match(header, /<div ref=\{spacerRef\} className="site-header-spacer" aria-hidden="true" style=\{pinned && fit \? \{ height: fit\.height \} : undefined\}\/>/, "a spacer as tall as the full header holds its place while it is pinned");
  assert.match(header, /aria-label="Account"><AccountIcon\/><span className="account-label">Account<\/span><\/Link>/, "the two-row header still says Account; the pinned row shows the icon");
  const start = storefrontCss.indexOf("/* ===== PINNED HEADER (>=1024px) =====");
  assert.ok(start > 0, "the pinned header rules have their own block");
  const pinned = storefrontCss.slice(start);
  assert.match(pinned, /@media \(min-width: 1024px\) \{\s*\.site-header \{\s*position: relative;\s*\}\s*\.site-header\.no-pin \{\s*position: sticky;/, "on desktop the header scrolls away, unless the pinned row can't hold the links");
  assert.match(pinned, /\.site-header\.pinned \{\s*animation: site-header-pin \.3s ease-in-out;/, "it slides in from above");
  assert.match(pinned, /\.site-header\.pinned \.header-inner \.desktop-nav \{\s*flex-wrap: nowrap;/, "the pinned links stay on one line");
  assert.match(pinned, /@media \(prefers-reduced-motion: reduce\) \{\s*\.site-header\.pinned \{\s*animation: none;/);
});

test("storefront responsive rules cover tablet, mobile, and narrow phones", () => {
  assert.match(storefrontCss, /html, body \{ max-width: 100%; overflow-x: clip; \}/, "the page must prevent accidental horizontal overflow");
  assert.match(storefrontCss, /@media \(max-width: 900px\)/, "tablet layouts need a dedicated collapse breakpoint");
  assert.match(storefrontCss, /\.ready-grid, \.showroom-grid, \.newsletter-grid, \.showroom-page-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/, "two-column marketing layouts must stack before phone widths");
  assert.match(storefrontCss, /\.product-grid, \.skeletons \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/, "catalogues must use a stable two-column mobile grid");
  assert.match(storefrontCss, /\.spec-quick \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/s, "product specifications must wrap without horizontal scrolling");
  assert.match(storefrontCss, /@media \(max-width: 480px\)/, "small phones need compact controls and single-column footer rules");
  assert.match(storefrontCss, /\.campaign-hero-copy \.button \{ width: 100%; \}/, "campaign actions must remain tappable on narrow screens");
  assert.match(storefrontCss, /env\(safe-area-inset-bottom\)/, "fixed mobile surfaces must respect device safe areas");
  assert.match(storefrontCss, /@media \(prefers-reduced-motion: reduce\)/, "responsive polish must preserve reduced-motion behavior");
});

test("homepage sections share one smaller gap while other pages keep theirs", () => {
  const globalsCss = read("src/app/globals.css");
  assert.match(read("src/app/page.tsx"), /<main id="top" className="home-page">/, "the homepage's main element carries the class that sets its spacing");
  assert.match(globalsCss, /\.section \{\s*padding-block: var\(--section-space, 64px\);\s*\}/, "sections read the spacing value and fall back to 64px elsewhere");
  assert.match(globalsCss, /@media \(min-width: 768px\) \{\s*\.section \{\s*padding-block: var\(--section-space, 96px\);/, "from 768px other pages keep 96px");
  assert.match(storefrontCss, /\.home-page \{\s*--section-space: clamp\(40px, 5vw, 64px\);\s*\}/, "the homepage gap scales from 40px to 64px");
  assert.match(storefrontCss, /\.home-page \.quiz-band \+ \.section-oatmeal \{\s*padding-top: calc\(var\(--section-space\) \/ 2\);/, "neighbours with the same background get half the gap on top");
  assert.doesNotMatch(storefrontCss, /\.home-page \.section \{/, "a .home-page .section padding rule would override the value strip's, gifting's and reviews' own padding");
});

test("SQLite keeps the existing persistent local path outside Vercel", () => {
  const workingDirectory = resolve("storage-fixture");
  const expected = join(workingDirectory, "data", "gemoire-admin.db");
  assert.equal(sqliteDatabasePath({}, workingDirectory), expected);
  assert.equal(sqliteDatabasePath({ NODE_ENV: "production" }, workingDirectory), expected);
  assert.equal(sqliteDatabasePath({ VERCEL: "0" }, workingDirectory), expected);
});

test("Vercel SQLite uses temporary storage instead of the read-only application", () => {
  const workingDirectory = resolve("application-fixture");
  const temporaryDirectory = resolve("temporary-fixture");
  const expected = join(temporaryDirectory, "gemoire-jewels", "gemoire-admin.db");
  assert.equal(sqliteDatabasePath({ VERCEL: "1" }, workingDirectory, temporaryDirectory), expected);
  assert.equal(sqliteDatabasePath({ VERCEL: "1", GEMOIRE_DATA_DIR: "  " }, workingDirectory, temporaryDirectory), expected);
  assert.match(repository, /const filename = sqliteDatabasePath\(\)/);
  assert.match(repository, /new Database\(filename\)/);
  assert.doesNotMatch(repository, /path\.join\(process\.cwd\(\), "data"\)/);
});

test("SQLite supports an explicit persistent data directory", () => {
  const workingDirectory = resolve("application-fixture");
  const persistentDirectory = resolve("persistent-fixture");
  assert.equal(
    sqliteDatabasePath({ GEMOIRE_DATA_DIR: `  ${persistentDirectory}  ` }, workingDirectory),
    join(persistentDirectory, "gemoire-admin.db")
  );
  assert.equal(
    sqliteDatabasePath({ GEMOIRE_DATA_DIR: "custom-data" }, workingDirectory),
    join(workingDirectory, "custom-data", "gemoire-admin.db")
  );
});

for (const vercel of [false, true]) {
  test(`SQLite ${vercel ? "Vercel" : "local"} storage preserves committed rows and transaction rollback`, () => {
    const fixture = mkdtempSync(join(tmpdir(), "gemoire-sqlite-test-"));
    let database;
    try {
      const workingDirectory = join(fixture, "application");
      const temporaryDirectory = join(fixture, "temporary");
      mkdirSync(workingDirectory, { recursive: true });
      if (vercel) writeFileSync(join(workingDirectory, "data"), "Application data directory must not be written.");
      const filename = sqliteDatabasePath(vercel ? { VERCEL: "1" } : {}, workingDirectory, temporaryDirectory);
      mkdirSync(dirname(filename), { recursive: true });
      database = new Database(filename);
      database.pragma("journal_mode = WAL");
      database.exec("CREATE TABLE records (id TEXT PRIMARY KEY, value TEXT NOT NULL)");
      const insert = database.prepare("INSERT INTO records (id, value) VALUES (?, ?)");
      database.transaction(() => insert.run("saved", "Persisted value"))();
      assert.throws(database.transaction(() => {
        insert.run("rolled-back", "Must not persist");
        throw new Error("Abort transaction");
      }), /Abort transaction/);
      database.close();
      database = new Database(filename);
      assert.deepEqual(database.prepare("SELECT id, value FROM records").all(), [{ id: "saved", value: "Persisted value" }]);
      if (vercel) assert.equal(readFileSync(join(workingDirectory, "data"), "utf8"), "Application data directory must not be written.");
    } finally {
      database?.close();
      rmSync(fixture, { recursive: true, force: true });
    }
  });
}

test("metal selections survive card-to-product navigation and reject unknown query values", () => {
  for (const { name } of metalOptions) {
    const url = new URL(productHref("aaria-classic", name), "http://localhost:3000");
    assert.equal(url.pathname, "/products/aaria-classic");
    assert.equal(parseMetal(url.searchParams.get("metal")), name);
    assert.equal(parseMetal([name, "invalid"]), name);
  }
  assert.equal(parseMetal("Silver"), undefined);
  assert.equal(parseMetal(undefined), undefined);
  assert.equal(parseMetal(["invalid", "Platinum"]), undefined);
});

test("metal and diamond price changes preserve the USD configurator quote", () => {
  const product = { usdPrice: 2269 };
  assert.equal(productPrice(product, "18ct Yellow Gold", "1.20ct"), 2269);
  assert.equal(productPrice(product, "18ct White Gold", "1.20ct"), 2269);
  assert.equal(productPrice(product, "18ct Rose Gold", "1.20ct"), 2328);
  assert.equal(productPrice(product, "Platinum", "1.20ct"), 2451);
  assert.equal(productPrice(product, "Platinum", "2.00ct"), 3264);
  assert.equal(product.usdPrice, 2269);
});

test("shape links accept all ten silhouettes and safely normalize URL filters", () => {
  assert.equal(new Set(diamondShapes).size, 10);
  for (const shape of diamondShapes) assert.equal(parseShape(shape.toLowerCase()), shape);
  assert.equal(parseShape(["Oval", "Pear"]), "Oval");
  assert.equal(parseShape(undefined), undefined);
  assert.equal(parseShape("<script>"), undefined);
});

test("collection subcategory strips match the client's list and only point at things that exist", () => {
  const expected = {
    engagement: ["Shop by Diamond Shape", ["Round", "Oval", "Pear", "Marquise", "Heart", "Cushion", "Radiant", "Asscher", "Princess", "Emerald"]],
    wedding: ["Shop by Style", ["Eternity Rings", "Half Eternity Rings", "Open Cuff Bands", "Curved Bands"]],
    earrings: ["Shop by Style", ["Stud", "Dangle", "Hoop", "Bridal"]],
    necklaces: ["Shop by Style", ["Tennis Necklace"]],
    bracelets: ["Shop by Style", ["Tennis Bracelet", "Solitaire Chain Bracelet"]],
  };
  assert.deepEqual(Object.keys(collectionSubcategories).sort(), Object.keys(expected).sort(), "strips exist for exactly these five collections (no pendants)");
  for (const [slug, [heading, names]] of Object.entries(expected)) {
    const group = collectionSubcategories[slug];
    assert.equal(group.heading, heading);
    assert.ok(["contain", "cover"].includes(group.imageFit), `${slug} imageFit`);
    assert.deepEqual(group.items.map(item => item.name), names, `${slug} tiles, in the client's order`);
    for (const item of group.items) {
      const label = `${slug} / ${item.name}`;
      if (item.href !== undefined) {
        assert.ok(item.href.startsWith("/collections/"), `${label}: links are stored as site paths`);
        const link = new URL(item.href, "http://localhost:3000");
        const shapes = link.searchParams.getAll("shape");
        if (link.pathname === `/collections/${slug}`) assert.deepEqual([...new Set(link.searchParams.keys())].filter(key => key !== "shape"), [], `${label}: a link back to its own page can only filter by shape`);
        for (const shape of shapes) assert.equal(parseShape(shape), shape, `${label}: ?shape=${shape} must be a shape the collection page can filter by`);
      }
      if (item.image === undefined) continue;
      if (item.image.startsWith("/")) {
        const file = join(root, "public", item.image);
        // readdirSync, because existsSync ignores letter case on Windows and macOS but the server may not
        assert.ok(existsSync(file) && readdirSync(dirname(file)).includes(basename(file)), `${label}: ${item.image} is missing from public/ (check the exact spelling and case)`);
        assert.ok(!["/images/diamonds/", "/images/ring-styles/"].some(folder => item.image.startsWith(folder)), `${label}: those folders hold mislabelled artwork`);
      } else {
        assert.ok(item.image.startsWith("https://"), `${label}: an image is a /public path or an https URL`);
      }
    }
  }
});

test("homepage shape picker never loads the mislabelled artwork folders", () => {
  const shapePicker = read("src/components/marketing/split-screen-shape-hero.tsx");
  for (const folder of ["/images/diamonds/", "/images/ring-styles/"]) assert.ok(!shapePicker.includes(folder), `the homepage shape picker must not reference ${folder}: that folder holds mislabelled artwork`);
});

test("every site image slot has a unique key, an upload size and a default that exists", () => {
  const slots = [...siteImageSlots, ...subcategorySlots(collectionSubcategories)];
  assert.ok(slots.length >= 55, "the registry lists the storefront's images");
  assert.equal(new Set(slots.map(slot => slot.key)).size, slots.length, "slot keys are unique");
  for (const slot of slots) {
    assert.match(slot.key, /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/, slot.key);
    assert.ok(siteImageGroups.includes(slot.group), slot.key + ": group");
    assert.ok(slot.label.trim() && slot.where.trim(), slot.key + ": the admin needs a name and where it is shown");
    assert.ok(["cover", "contain"].includes(slot.fit), slot.key + ": fit");
    for (const side of [slot.width, slot.height]) assert.ok(Number.isInteger(side) && side >= 400 && side <= 3000, slot.key + ": upload size " + slot.width + " x " + slot.height);
    if (slot.src === "") continue; // no artwork in the repo yet: the admin uploads one
    assert.ok(isAllowedImageSrc(slot.src), slot.key + ": default " + slot.src);
    if (slot.src.startsWith("/")) {
      const file = join(root, "public", slot.src);
      // readdirSync, because existsSync ignores letter case on Windows and macOS but the server may not
      assert.ok(existsSync(file) && readdirSync(dirname(file)).includes(basename(file)), slot.key + ": " + slot.src + " is missing from public/");
      assert.ok(!slot.src.startsWith("/images/diamonds/"), slot.key + ": that folder holds mislabelled artwork");
    } else {
      assert.ok(slot.src.startsWith("https://images.unsplash.com/photo-"), slot.key + ": a remote default must be on a host next/image may resize");
    }
  }

  // Every tile of every collection strip is a slot, and the image in the data file is that slot's default.
  const byKey = new Map(slots.map(slot => [slot.key, slot]));
  for (const [collection, group] of Object.entries(collectionSubcategories)) {
    for (const item of group.items) {
      const slot = byKey.get(subcategoryImageKey(collection, item.name));
      assert.ok(slot, collection + " / " + item.name + " has no slot");
      assert.equal(slot.src, item.image ?? "", collection + " / " + item.name + ": the default is the image in the data file");
    }
  }
  // The engagement strip and the homepage shape picker show the same ring per shape.
  for (const shape of diamondShapes) assert.equal(subcategoryImageKey("engagement", shape), shapeImageKey(shape));
  assert.equal(byKey.get("shape.heart").src, "", "there is no heart artwork in the repo");
});

test("storefront pages read their pictures from the site image registry", () => {
  const keys = new Set([...siteImageSlots, ...subcategorySlots(collectionSubcategories)].map(slot => slot.key));
  const files = {
    home: read("src/app/page.tsx"),
    hero: read("src/components/marketing/hero.tsx"),
    styleGrid: read("src/components/marketing/style-grid.tsx"),
    craftsmanship: read("src/components/marketing/craftsmanship-section.tsx"),
    brandStory: read("src/components/marketing/brand-story-section.tsx"),
    collectionTiles: read("src/components/marketing/collection-tiles.tsx"),
    gifting: read("src/components/marketing/gifting-specials.tsx"),
    videos: read("src/components/marketing/video-gallery.tsx"),
    shapePicker: read("src/components/marketing/split-screen-shape-hero.tsx"),
    showroomPage: read("src/app/showroom/page.tsx"),
    showroomClient: read("src/app/showroom/showroom-client.tsx"),
    ringSizing: read("src/app/ring-sizing/page.tsx"),
    ringStyles: read("src/app/ring-styles/page.tsx"),
    layout: read("src/app/layout.tsx"),
  };
  for (const [name, source] of Object.entries(files)) {
    assert.doesNotMatch(source, /images\.unsplash\.com|src="\/images\//, name + ": a picture written into the page cannot be changed in Admin → Site images. Add a slot to src/lib/site-images.ts and read it");
  }

  const used = [];
  // Keys written out in full: siteImage("…"), images["…"], and image: "…" in a list that is read with siteImage(item.image).
  for (const source of Object.values(files)) {
    for (const match of source.matchAll(/siteImage\("([^"]+)"\)|images\["([^"]+)"\]|^\s+image: "([^"]+)",$/gm)) used.push(match[1] ?? match[2] ?? match[3]);
  }
  // Keys built from a list in the same file.
  assert.match(files.styleGrid, /siteImage\(`home\.category\.\$\{category\.slug\}`\)/);
  for (const match of files.styleGrid.matchAll(/slug: "([a-z-]+)"/g)) used.push("home.category." + match[1]);
  assert.match(files.ringStyles, /siteImage\(`ring-styles\.\$\{style\.id\}`\)/);
  for (const match of files.ringStyles.matchAll(/^\s+id: "([a-z-]+)",$/gm)) used.push("ring-styles." + match[1]);
  assert.match(files.home, /\[1, 2, 3, 4, 5\]\.map\(number => images\[`home\.video\.\$\{number\}`\]/);
  const videoTiles = [...files.videos.matchAll(/\{ id: "vg-\d"/g)].length;
  assert.equal(videoTiles, 5, "the homepage passes one poster per video tile");
  for (let number = 1; number <= videoTiles; number += 1) used.push("home.video." + number);

  assert.ok(used.length >= 35, "found the keys the pages use (" + used.length + ")");
  for (const key of used) assert.ok(keys.has(key), '"' + key + '" is read by a page but is not a slot in src/lib/site-images.ts');
  // Every fixed slot is shown somewhere, apart from the shape rings, which the two shape rows read by shape name.
  // and the shape filter tiles, which the collection page reads the same way.
  for (const slot of siteImageSlots) if (!/^shape(?:-tile)?\./.test(slot.key)) assert.ok(used.includes(slot.key), slot.key + " is a slot that no page reads");
  assert.match(files.home, /images\[shapeImageKey\(shape\)\]/, "the homepage shape picker gets each shape's slot");
  const collectionPage = read("src/app/collections/[slug]/page.tsx");
  assert.match(collectionPage, /for \(const shape of diamondShapes\) \{ const src = siteImage\(shapeTileImageKey\(shape\)\)\.src; if \(src\) shapeImages\[shape\] = src; \}/, "the shape filter row reads each shape's tile slot");
  assert.match(collectionPage, /<CollectionClient [^>]*shapeImages=\{shapeImages\}/, "and hands the pictures to the row");
  for (const shape of diamondShapes) {
    const slot = siteImageSlots.find(candidate => candidate.key === shapeTileImageKey(shape));
    assert.ok(slot, shape + " has no shape filter tile slot");
    assert.equal(slot.src, "", shape + ": a tile without an upload keeps its line icon, so the slot starts empty");
    assert.equal(slot.alt, undefined, shape + ": the tile picture is decorative, the button is named by the shape under it");
    assert.equal(slot.fit, "contain");
  }
  const selector = read("src/components/commerce/shape-selector.tsx");
  assert.match(selector, /\{image \? <ShapeTilePicture shape=\{shape\} image=\{image\} key=\{image\}\/> : <ShapeIcon shape=\{shape\}\/>\}/, "a shape without a picture shows its line icon");
  assert.match(selector, /if \(broken\) return <ShapeIcon shape=\{shape\}\/>;/, "a picture that does not load falls back to the line icon");
  assert.match(read("src/app/collections/[slug]/page.tsx"), /siteImage\(subcategoryImageKey\(slug, item\.name\)\)/, "collection strips read each tile's slot");
  assert.match(files.showroomPage, /export const dynamic = "force-dynamic";/, "a statically built page would keep showing the old photo");
});

test("the homepage has no Gemoire Specials offer cards", () => {
  // Removed on request. Older branches still have it in page.tsx, so a merge could bring it back.
  assert.doesNotMatch(read("src/app/page.tsx"), /GemoireSpecials/);
  assert.match(read("src/app/page.tsx"), /<BrandStorySection\/><CollectionTiles\/>/, "Who we are is followed by the collection tiles");
  assert.equal(existsSync(resolve(root, "src/components/marketing/gemoire-specials.tsx")), false);
  assert.doesNotMatch(storefrontCss, /\.specials\b/, "no styles left for the removed section (.gifting-specials is a different section)");
});

test("a slot shows the admin's image only when its address is safe, and falls back to the default", () => {
  const hero = siteImageSlots.find(slot => slot.key === "home.hero");
  const story = siteImageSlots.find(slot => slot.key === "home.story.1");
  const media = "/media/0123456789abcdef01234567.webp";
  assert.deepEqual(resolveSiteImage(hero, undefined), { src: hero.src, alt: hero.alt });
  assert.deepEqual(resolveSiteImage(hero, { src: media, alt: "  A new ring  " }), { src: media, alt: "A new ring" });
  assert.deepEqual(resolveSiteImage(hero, { alt: "Only the words changed" }), { src: hero.src, alt: "Only the words changed" });
  assert.deepEqual(resolveSiteImage(hero, { src: media, alt: "   " }), { src: media, alt: hero.alt }, "an empty alt falls back to the default");
  assert.deepEqual(resolveSiteImage(story, { src: media, alt: "ignored" }), { src: media, alt: "" }, "a decorative image keeps an empty alt");

  for (const src of [media, "/images/shapes/round.png", "https://cdn.example.com/a/b.jpg?w=1"]) assert.equal(isAllowedImageSrc(src), true, src);
  for (const src of ["", " ", "data:image/png;base64,AAAA", "javascript:alert(1)", "http://example.com/a.jpg", "//example.com/a.jpg", "/images/../../etc/passwd", "/a b.jpg", "https://exa mple.com/a.jpg", "/a\\b.jpg", 'https://example.com/"onerror="x', "blob:https://example.com/1", "x".repeat(2100), null, undefined, 5, {}]) {
    assert.equal(isAllowedImageSrc(src), false, String(src).slice(0, 40));
    assert.equal(resolveSiteImage(hero, { src }).src, hero.src, "an unsafe stored address is never shown");
  }

  assert.equal(mediaIdFromSrc(media), "0123456789abcdef01234567.webp");
  for (const src of ["/media/0123456789abcdef01234567.svg", "/media/0123456789abcdef0123456.webp", "/media/0123456789ABCDEF01234567.webp", "/media/../0123456789abcdef01234567.webp", "/media/0123456789abcdef01234567.webp/x", "https://x.com/media/0123456789abcdef01234567.webp"]) assert.equal(mediaIdFromSrc(src), undefined, src);
  assert.equal(isMediaId("0123456789abcdef01234567.jpg"), true);
  assert.equal(isMediaId("../secret"), false);

  // next/image throws for a host that is not in next.config.ts, so such an image must be served as it is.
  const config = read("next.config.ts");
  for (const src of [media, "/images/shapes/round.png", "https://images.unsplash.com/photo-1", "https://cdn.builder.io/x.png"]) assert.equal(imageNeedsUnoptimized(src), false, src);
  for (const src of ["https://cdn.example.com/a.jpg", "https://images.unsplash.com.evil.com/a.jpg", "//images.unsplash.com/a.jpg"]) assert.equal(imageNeedsUnoptimized(src), true, src);
  for (const host of ["images.unsplash.com", "cdn.builder.io"]) assert.ok(config.includes('hostname: "' + host + '"'), host + " must stay in images.remotePatterns, or imageNeedsUnoptimized has to stop resizing it");

  const all = resolveSiteImages(siteImageSlots, { "home.hero": { src: media }, constructor: { src: media }, "no.such.slot": { src: media } });
  assert.equal(all["home.hero"].src, media);
  assert.deepEqual(Object.keys(all), siteImageSlots.map(slot => slot.key), "only real slots are resolved");
});

test("uploads are reduced to the size a slot needs and the admin is told when a photo does not fit", () => {
  const hero = { width: 2400, height: 1200, fit: "cover" };
  assert.deepEqual(uploadDimensions(6000, 3000, hero), { width: 2400, height: 1200 }, "the same shape shrinks to the recommended size");
  assert.deepEqual(uploadDimensions(6000, 4000, hero), { width: 2400, height: 1600 }, "a taller photo keeps its shape and still covers the frame");
  assert.deepEqual(uploadDimensions(3000, 6000, hero), { width: 2400, height: 4800 }, "a portrait photo is not cropped by the upload");
  assert.deepEqual(uploadDimensions(2400, 1200, hero), { width: 2400, height: 1200 });
  assert.deepEqual(uploadDimensions(1200, 600, hero), { width: 1200, height: 600 }, "a small photo is never enlarged");
  assert.deepEqual(uploadDimensions(2000, 3000, hero), { width: 2000, height: 3000 }, "a photo narrower than the frame is left alone");

  assert.equal(sizeVerdict(2400, 1200, hero).tone, "ok");
  assert.equal(sizeVerdict(2400, 1400, hero).tone, "ok", "a little cropping is not worth a warning");
  assert.match(sizeVerdict(1000, 500, hero).message, /^1000 × 500 px: smaller than recommended/);
  assert.equal(sizeVerdict(1000, 500, hero).tone, "warn");
  assert.match(sizeVerdict(2400, 4800, hero).message, /top and bottom will be cropped/);
  assert.match(sizeVerdict(4800, 1200, hero).message, /left and right will be cropped/);
  assert.equal(sizeVerdict(1600, 600, { width: 800, height: 600, fit: "contain" }).tone, "ok", "a contained image is never cropped");

  assert.equal(sizeLabel(2400, 1200), "2400 × 1200 px (2:1, wide)");
  assert.equal(sizeLabel(800, 800), "800 × 800 px (1:1, square)");
  assert.equal(sizeLabel(1200, 1600), "1200 × 1600 px (3:4, tall)");
  assert.deepEqual([PRODUCT_IMAGE_SIZE, BLOG_COVER_SIZE], [{ width: 1600, height: 1600 }, { width: 1600, height: 900 }]);
});

test("an upload is identified by its bytes: only a real JPG, PNG or WebP of a sane size is accepted", () => {
  const text = value => [...value].map(character => character.charCodeAt(0));
  const be32 = value => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const be16 = value => [(value >>> 8) & 255, value & 255];
  const le16 = value => [value & 255, (value >>> 8) & 255];
  const le24 = value => [value & 255, (value >>> 8) & 255, (value >>> 16) & 255];
  const pad = (bytes, length) => Uint8Array.from([...bytes, ...new Array(Math.max(0, length - bytes.length)).fill(0)]);

  const png = (width, height) => pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), ...text("IHDR"), ...be32(width), ...be32(height), 8, 6, 0, 0, 0], 40);
  const jpeg = (width, height) => pad([0xff, 0xd8, 0xff, 0xe0, ...be16(16), ...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xdb, ...be16(4), 0, 0, 0xff, 0xc2, ...be16(17), 8, ...be16(height), ...be16(width), 3], 60);
  const riff = chunk => pad([...text("RIFF"), ...le24(100), 0, ...text("WEBP"), ...chunk], 40);
  const webpExtended = (width, height) => riff([...text("VP8X"), 10, 0, 0, 0, 0x10, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);
  const webpLossy = (width, height) => riff([...text("VP8 "), 50, 0, 0, 0, 0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, ...le16(width), ...le16(height)]);
  const lossless = (width, height) => { const bits = ((width - 1) | ((height - 1) << 14)) >>> 0; return riff([...text("VP8L"), 50, 0, 0, 0, 0x2f, bits & 255, (bits >>> 8) & 255, (bits >>> 16) & 255, (bits >>> 24) & 255]); };

  assert.deepEqual(imageInfo(png(2400, 1200)), { type: "png", mime: "image/png", width: 2400, height: 1200 });
  assert.deepEqual(imageInfo(jpeg(1600, 900)), { type: "jpg", mime: "image/jpeg", width: 1600, height: 900 });
  assert.deepEqual(imageInfo(webpExtended(2400, 1200)), { type: "webp", mime: "image/webp", width: 2400, height: 1200 });
  assert.deepEqual(imageInfo(webpLossy(800, 600)), { type: "webp", mime: "image/webp", width: 800, height: 600 });
  assert.deepEqual(imageInfo(lossless(1500, 2000)), { type: "webp", mime: "image/webp", width: 1500, height: 2000 });

  const refused = {
    "an SVG, which can carry script": Uint8Array.from(text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>')),
    "HTML": Uint8Array.from(text("<!doctype html><html><body><script>alert(1)</script></body></html>")),
    "a GIF": pad([...text("GIF89a"), 1, 0, 1, 0], 40),
    "an empty file": new Uint8Array(0),
    "a PNG cut off before its size": png(10, 10).subarray(0, 20),
    "a JPEG with no frame": pad([0xff, 0xd8, 0xff, 0xd9], 30),
    "a PNG wider than the limit": png(MAX_IMAGE_SIDE + 1, 100),
    "a PNG with no height": png(100, 0),
    "a WebP wider than the limit": webpExtended(MAX_IMAGE_SIDE + 1, 100),
  };
  for (const [what, bytes] of Object.entries(refused)) assert.equal(imageInfo(bytes), null, what);
  assert.equal(imageInfo(png(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))?.width, MAX_IMAGE_SIDE);
});

test("image uploads need an admin session, are stored by content and are served as images only", () => {
  const upload = read("src/app/api/admin/media/route.ts");
  const serve = read("src/app/media/[id]/route.ts");
  const slotsRoute = read("src/app/api/admin/site-images/route.ts");
  const client = read("src/components/admin/image-upload.ts");

  assert.ok(upload.indexOf("getAdminSession()") > -1 && upload.indexOf("getAdminSession()") < upload.indexOf("request.arrayBuffer()"), "the session is checked before the body is read");
  assert.match(upload, /const info = imageInfo\(bytes\);\s*if \(!info\) return NextResponse\.json\(\{ error: "Upload a JPG, PNG or WebP image\." \}, \{ status: 400 \}\);/, "the file type comes from the bytes");
  assert.doesNotMatch(upload, /headers\.get\("content-type"\)/i, "the Content-Type header is never trusted");
  assert.match(upload, /bytes\.byteLength > MAX_UPLOAD_BYTES/);
  assert.match(upload, /createHash\("sha256"\)\.update\(bytes\)/, "the address is a hash of the file, so it can be cached for good");
  assert.ok(MAX_UPLOAD_BYTES <= 4_400_000, "a Vercel function refuses a request body over 4.5 MB");

  assert.match(serve, /isMediaId\(id\) \? adminRepository\.getMedia\(id\) : undefined/);
  assert.match(serve, /"X-Content-Type-Options": "nosniff"/);
  assert.match(serve, /"Cache-Control": "public, max-age=31536000, immutable"/);
  assert.match(serve, /"Content-Type": media\.mime/);

  assert.equal([...slotsRoute.matchAll(/if \(!await getAdminSession\(\)\) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/g)].length, 2, "reading and changing slots both need a session");
  assert.match(slotsRoute, /if \(!isAllowedImageSrc\(src\)\) return/);
  assert.match(slotsRoute, /if \(src\.startsWith\("\/media\/"\) && !media\) return/, "a slot cannot point at an upload that does not exist");

  assert.match(repository, /CREATE TABLE IF NOT EXISTS media_store/);
  assert.doesNotMatch(read("src/app/api/admin/[resource]/route.ts"), /media|site-images/, "uploads and slots are not reachable through the generic admin resource route");
  assert.match(repository, /DELETE FROM entity_store; DELETE FROM meta_store; DELETE FROM media_store;/, "Reset clears uploads together with the records that point at them");

  assert.match(client, /uploadDimensions\(original\.width, original\.height, target\)/, "a photo is resized in the browser before it is sent");
  assert.match(client, /imageOrientation: "from-image"/, "a phone photo keeps its rotation");
  const productEditor = read("src/components/admin/connected-product-editor.tsx");
  assert.doesNotMatch(productEditor, /readAsDataURL|FileReader/, "a product photo is uploaded, not stored inside the product as a data: URL");
  assert.match(productEditor, /uploadImage\(file, PRODUCT_IMAGE_SIZE\)/);
  // Since Admin → Blog posts was laid out like Shopify's, the cover is uploaded from the post's own page.
  assert.match(read("src/components/admin/blog/blog-post-editor.tsx"), /uploadImage\(file, BLOG_COVER_SIZE\)/);

  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Site images", href: "\/admin\/site-images", icon: "image" \}/);
  assert.equal(existsSync(resolve(root, "src/app/admin/site-images/page.tsx")), true);
  const screen = read("src/components/admin/site-images-screen.tsx");
  assert.match(screen, /sizeLabel\(slot\.width, slot\.height\)/, "every card states the size to upload");
});

// MP4 bytes built by hand: a box is a 4-byte big-endian size, a 4-byte type and its content.
const mp4 = (() => {
  const be32 = value => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  const be64 = value => [...be32(Math.floor(value / 2 ** 32)), ...be32(value % 2 ** 32)];
  const text = value => [...value].map(character => character.charCodeAt(0));
  const zeros = length => new Array(length).fill(0);
  const box = (type, ...parts) => { const body = parts.flatMap(part => Array.from(part)); return [...be32(8 + body.length), ...text(type), ...body]; };
  const largeBox = (type, ...parts) => { const body = parts.flatMap(part => Array.from(part)); return [...be32(1), ...text(type), ...be64(16 + body.length), ...body]; };
  const ftyp = (brand = "isom") => box("ftyp", text(brand), be32(512), text("isomiso2avc1mp41"));
  const mvhd = (timescale, units, version = 0) => version === 1 ? box("mvhd", [1, 0, 0, 0], zeros(16), be32(timescale), be64(units), zeros(80)) : box("mvhd", [0, 0, 0, 0], zeros(8), be32(timescale), be32(units), zeros(80));
  // An upright phone video is stored on its side with a matrix that turns it by 90°.
  const matrix = turned => (turned ? [0, 65536, 0, -65536, 0, 0, 0, 0, 1073741824] : [65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824]).flatMap(be32);
  const tkhd = (width, height, turned = false, version = 0) => box("tkhd", [version, 0, 0, 3], zeros(version === 1 ? 32 : 20), zeros(16), matrix(turned), be32(width * 65536), be32(height * 65536));
  const trak = ({ handler = "vide", codec = "avc1", width = 1080, height = 1920, turned = false, tkhdVersion = 0 } = {}) => box("trak", tkhd(width, height, turned, tkhdVersion), box("mdia", box("hdlr", zeros(8), text(handler), zeros(13)), box("minf", box("stbl", box("stsd", zeros(4), be32(1), box(codec, zeros(6), [0, 1], zeros(16), [width >> 8, width & 255, height >> 8, height & 255], zeros(50)))))));
  const moov = ({ seconds = 30, version = 0, tracks = [trak()] } = {}) => box("moov", mvhd(600, seconds * 600, version), ...tracks);
  const mdat = length => box("mdat", zeros(length));
  const file = (...parts) => Uint8Array.from(parts.flat());
  return { box, largeBox, ftyp, moov, trak, mdat, file, be32, text, zeros };
})();

test("an uploaded video is read from its own bytes: an MP4 with H.264, its size as the viewer sees it, and its length", async () => {
  const { VIDEO_REFUSALS, inspectVideo, inspectVideoBytes, startsLikeMp4 } = await import("../src/lib/video-info.ts");
  const { box, largeBox, ftyp, moov, trak, mdat, file, be32, text, zeros } = mp4;
  const ok = async bytes => { const result = await inspectVideoBytes(bytes); assert.equal(result.ok, true, JSON.stringify(result)); return result.info; };
  const refused = async (bytes, reason) => { const result = await inspectVideoBytes(bytes); assert.deepEqual([result.ok, result.reason], [false, reason]); return result.message; };

  assert.deepEqual(await ok(file(ftyp(), moov(), mdat(100))), { codec: "avc1", width: 1080, height: 1920, duration: 30 }, "an H.264 file's size and length");
  assert.equal((await ok(file(ftyp(), moov({ version: 1, seconds: 45 }), mdat(10)))).duration, 45, "a version 1 mvhd has 64-bit times");
  assert.deepEqual(await ok(file(ftyp(), moov({ tracks: [trak({ width: 1920, height: 1080, turned: true })] }))).then(info => [info.width, info.height]), [1080, 1920], "a 90° matrix swaps the sides, so an upright phone video is reported as tall");
  assert.deepEqual(await ok(file(ftyp(), moov({ tracks: [trak({ width: 1920, height: 1080, tkhdVersion: 1 })] }))).then(info => [info.width, info.height]), [1920, 1080], "a version 1 tkhd");
  assert.equal((await ok(file(ftyp(), mdat(5000), moov({ seconds: 12 })))).duration, 12, "moov is found after mdat");
  assert.equal((await ok(file(ftyp(), largeBox("mdat", zeros(300)), moov({ seconds: 7 })))).duration, 7, "a 64-bit box size");
  assert.equal((await ok(file(ftyp(), moov({ seconds: 0 })))).duration, null, "a duration of 0 (a fragmented recording) is a length unknown, and accepted");
  assert.deepEqual(await ok(file(ftyp(), moov({ tracks: [trak({ handler: "soun", codec: "mp4a" }), trak({ codec: "avc3", width: 1080, height: 1080 })] }))).then(info => [info.codec, info.width]), ["avc3", 1080], "the picture track is the one whose handler is vide");

  assert.equal(await refused(file(ftyp(), moov({ tracks: [trak({ codec: "hvc1" })] })), "hevc"), "This video is HEVC (H.265), which many browsers cannot play. Export it as an MP4 with H.264 and upload it again.");
  assert.equal(await refused(file(ftyp(), moov({ tracks: [trak({ codec: "hev1" })] })), "hevc"), VIDEO_REFUSALS.hevc);
  assert.equal(await refused(file(ftyp("qt  "), moov()), "quicktime"), "This is a QuickTime file. Export it as an MP4 with H.264 and upload it again.");
  assert.equal(await refused(Uint8Array.from(text("This is a text file, not a video. ".repeat(4))), "not-mp4"), "Upload an MP4 video.");
  assert.equal(await refused(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...zeros(60)]), "not-mp4"), "Upload an MP4 video.", "a WebM");
  await refused(file(ftyp(), moov({ tracks: [trak({ codec: "av01" })] })), "other-codec");
  await refused(file(ftyp(), moov({ tracks: [trak({ handler: "soun", codec: "mp4a" })] })), "no-picture");
  await refused(file(ftyp(), moov({ tracks: [trak({ width: 5000, height: 2000 })] })), "size");
  await refused(file(ftyp(), moov({ tracks: [trak({ width: 8, height: 8 })] })), "size");
  await refused(file(ftyp(), moov({ seconds: 181 })), "too-long");
  assert.equal(new Set(Object.values(VIDEO_REFUSALS)).size, Object.keys(VIDEO_REFUSALS).length, "every refusal has its own message");

  const whole = file(ftyp(), mdat(400), moov());
  await refused(whole.subarray(0, whole.length - 30), "unreadable");
  await refused(file(ftyp(), [0, 0, 0, 4, ...text("free")], moov()), "unreadable", "a box smaller than its header");
  await refused(file(ftyp(), be32(9_000), text("mdat"), zeros(50)), "unreadable", "a box that runs past the end of the file");
  await refused(file(ftyp(), box("moov", box("trak", be32(3), text("tkhd")))), "unreadable", "a child box smaller than its header");
  // A good moov whose last box (udta) says it is 400 bytes long when 16 are left in the moov.
  const overrunBody = [...moov().slice(8), ...be32(400), ...text("udta"), ...zeros(8)];
  await refused(file(ftyp(), be32(8 + overrunBody.length), text("moov"), overrunBody), "unreadable", "a box that runs past the end of its parent");
  // A file that says its moov is 9 MB: it is refused before it is read. The bytes are really there, so only the limit refuses it.
  const claimed = new Uint8Array(9_000_100);
  claimed.set(file(ftyp(), be32(9_000_008), text("moov")));
  assert.equal((await inspectVideoBytes(claimed)).reason, "unreadable", "a moov over 8 MB is not read");

  // The walker reads box headers and the description, never the video data.
  const big = file(ftyp(), mdat(1_000_000), moov());
  let bytesRead = 0;
  assert.equal((await inspectVideo((offset, length) => { const part = big.subarray(offset, offset + length); bytesRead += part.length; return part; }, big.length)).ok, true);
  assert.ok(bytesRead < 2_000, `read ${bytesRead} bytes of a 1 MB file`);

  assert.equal(startsLikeMp4(file(ftyp())), true);
  assert.equal(startsLikeMp4(Uint8Array.from(text("not a video at all"))), false);
});

test("a video is uploaded in parts under the request limit and served by byte range, at most 4 MB at a time", async () => {
  const { MAX_RANGE_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, MAX_VIDEO_SIDE, VIDEO_PART_BYTES, rangeAnswer } = await import("../src/lib/video-info.ts");
  assert.ok(VIDEO_PART_BYTES < 4_400_000 && MAX_RANGE_BYTES < 4_400_000, "a Vercel function refuses a request or plain response body over 4.5 MB");
  assert.deepEqual([MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, MAX_VIDEO_SIDE], [50_000_000, 180, 4096]);
  const size = 30_000_000;
  const part = (start, end) => ({ kind: "part", start, end });
  assert.deepEqual(rangeAnswer("bytes=0-", size), part(0, MAX_RANGE_BYTES - 1), "an open range is answered with the first 4 MB");
  assert.deepEqual(rangeAnswer("bytes=0-1", size), part(0, 1));
  assert.deepEqual(rangeAnswer("bytes=1000-1999", size), part(1000, 1999), "a range in the middle");
  assert.deepEqual(rangeAnswer("bytes=-500", size), part(size - 500, size - 1), "a suffix range is the last bytes");
  assert.deepEqual(rangeAnswer("bytes=-500", 100), part(0, 99));
  assert.deepEqual(rangeAnswer("bytes=10-29999999", size), part(10, 10 + MAX_RANGE_BYTES - 1), "a range longer than the cap is cut to it");
  assert.deepEqual(rangeAnswer("bytes=0-99999999", 5000), part(0, 4999));
  assert.deepEqual(rangeAnswer(`bytes=${size}-`, size), { kind: "unsatisfiable" }, "a start at the end");
  assert.deepEqual(rangeAnswer(`bytes=${size + 5}-${size + 9}`, size), { kind: "unsatisfiable" }, "a start past the end");
  assert.deepEqual(rangeAnswer("bytes=-0", size), { kind: "unsatisfiable" });
  for (const header of [null, "", "bytes=0-1,5-6", "bytes=5-2", "bytes=-", "nonsense", "items=0-1", "bytes=a-b", "bytes=0-1 , 3-4"]) assert.deepEqual(rangeAnswer(header, size), { kind: "whole" }, `${header} is answered as if there were no Range header`);
});

test("the six homepage video spots, what a video address may be, and what the admin is told about an upload", async () => {
  const { PRODUCT_VIDEO_SIZE, SHARE_IMAGE_LABEL, SHARE_IMAGE_SIZE, VIDEO_NOT_FOUND_MESSAGE, VIDEO_PAGE_MESSAGE, productVideoError, resolveSiteVideos, siteVideoLabel, siteVideoSlots, storedVideoSrcProblem, videoSizeLabel, videoSrcProblem, videoTargetFacts, videoVerdict } = await import("../src/lib/site-videos.ts");
  assert.equal(siteVideoSlots.length, 6);
  assert.equal(new Set(siteVideoSlots.map(slot => slot.key)).size, 6, "unique keys");
  const imageKeys = new Set(siteImageSlots.map(slot => slot.key));
  for (const slot of siteVideoSlots) {
    assert.ok(imageKeys.has(slot.key), `${slot.key}: its cover photo is the site image with the same key`);
    assert.ok(slot.width > 0 && slot.height > 0 && slot.seconds > 0 && slot.megabytes > 0 && slot.tip && slot.where, `${slot.key} states a size, a length, a weight and a tip`);
  }
  const tile = siteVideoSlots.find(slot => slot.key === "home.video.4");
  const film = siteVideoSlots.find(slot => slot.key === "home.craftsmanship");
  assert.deepEqual([tile.width, tile.height, tile.fit, tile.seconds, tile.megabytes], [1080, 1920, "cover", 30, 15]);
  assert.deepEqual([film.width, film.height, film.fit, film.seconds, film.megabytes], [1920, 1080, "cover", 60, 20]);
  assert.deepEqual([PRODUCT_VIDEO_SIZE.width, PRODUCT_VIDEO_SIZE.height, PRODUCT_VIDEO_SIZE.fit, PRODUCT_VIDEO_SIZE.seconds, PRODUCT_VIDEO_SIZE.megabytes], [1080, 1080, "contain", 30, 15]);
  assert.deepEqual([SHARE_IMAGE_SIZE.width, SHARE_IMAGE_SIZE.height, SHARE_IMAGE_LABEL], [1200, 630, "1200 × 630 px (1.91:1, wide)"]);
  assert.equal(siteVideoLabel(tile, siteImageSlots), "Video row · The atelier", "a tile's title is written once, in the site image slot");
  assert.equal(siteVideoLabel(film, siteImageSlots), "Our Craftsmanship film");
  assert.deepEqual(videoTargetFacts(tile), { size: "1080 × 1920 px (9:16, tall)", format: "MP4 (H.264)", length: "up to 30 seconds", weight: "under 15 MB" });
  assert.equal(videoSizeLabel(1920, 1080), "1920 × 1080 px (16:9, wide)");

  const id = "0123456789abcdef01234567.mp4";
  for (const src of [`/media/${id}`, "/videos/film.mp4", "https://cdn.example.com/film.mp4", "https://notyoutube.com/v.mp4"]) assert.equal(videoSrcProblem(src), null, src);
  for (const src of ["https://youtube.com/watch?v=x", "https://www.youtube.com/watch?v=x", "https://m.youtube.com/watch?v=x", "https://youtu.be/x", "https://vimeo.com/1", "https://www.vimeo.com/1", "https://www.instagram.com/reel/x", "https://instagram.com/p/x", "https://facebook.com/watch?v=1", "https://m.facebook.com/x", "https://www.tiktok.com/@a/video/1", "https://tiktok.com/x", "https://WWW.YouTube.com/watch?v=x"]) assert.equal(videoSrcProblem(src), VIDEO_PAGE_MESSAGE, src);
  for (const src of ["javascript:alert(1)", "data:video/mp4;base64,AAAA", "http://cdn.example.com/a.mp4", "//cdn.example.com/a.mp4", "/a/../b.mp4", " /a.mp4", "", "/a\".mp4", "/a b.mp4", "https://", 42, null]) assert.notEqual(videoSrcProblem(src), null, String(src));
  assert.equal(storedVideoSrcProblem(`/media/${id}`, () => false), VIDEO_NOT_FOUND_MESSAGE, "an upload address has to be a stored video");
  assert.equal(storedVideoSrcProblem(`/media/${id}`, candidate => candidate === id), null);
  assert.equal(storedVideoSrcProblem("/media/0123456789abcdef01234567.webp", () => true), VIDEO_NOT_FOUND_MESSAGE, "an image upload is not a video");
  assert.equal(productVideoError(undefined, () => false), null);
  assert.equal(productVideoError(null, () => false), null);
  assert.equal(productVideoError({ src: "https://www.youtube.com/watch?v=x" }, () => true), VIDEO_PAGE_MESSAGE);
  assert.notEqual(productVideoError({ src: "https://cdn.example.com/a.mp4", width: "wide" }, () => true), null);
  assert.notEqual(productVideoError("https://cdn.example.com/a.mp4", () => true), null);
  assert.equal(productVideoError({ src: `/media/${id}`, width: 1080, height: 1080, duration: 12.5 }, () => true), null);
  assert.deepEqual(resolveSiteVideos(siteVideoSlots, { "home.video.1": { src: "https://cdn.example.com/a.mp4" }, "home.video.2": { src: "javascript:alert(1)" } })["home.video.2"], "", "an address that is not allowed is never played");

  const good = videoVerdict({ width: 1080, height: 1920, duration: 20, size: 9_000_000 }, tile);
  assert.deepEqual([good.tone, good.warnings], ["ok", []], "a good file earns no warning");
  assert.equal(good.facts, "1080 × 1920 px, 20 s, 9.0 MB");
  const warning = file => videoVerdict(file, tile).warnings.join(" ");
  assert.match(warning({ width: 360, height: 640, duration: 5, size: 300_000 }), /soft/, "soft: under 60% of the size");
  assert.match(warning({ width: 1920, height: 1080, duration: 5, size: 3_000_000 }), /left and right will be cropped/, "cropped: a wide video in a tall frame that crops");
  assert.match(warning({ width: 1080, height: 1920, duration: 35, size: 3_000_000 }), /Longer than the 30 seconds/, "long");
  assert.match(warning({ width: 1080, height: 1920, duration: 10, size: 17_000_000 }), /Heavier than the 15 MB/, "heavy");
  assert.deepEqual(videoVerdict({ width: 1920, height: 1080, duration: 10, size: 5_000_000 }, PRODUCT_VIDEO_SIZE).warnings, [], "a product video is shown whole, so no shape is cropped");
  assert.equal(videoVerdict({ width: 1080, height: 1920, duration: null, size: 1_000_000 }, tile).facts, "1080 × 1920 px, length unknown, 1.0 MB");
});

test("video uploads need an admin session, are checked from their bytes, are refused on temporary storage, and are served by byte range", async () => {
  const { usesTemporaryStorage, videoDirectory } = await import("../src/lib/sqlite-storage.ts");
  const start = read("src/app/api/admin/video-uploads/route.ts");
  const part = read("src/app/api/admin/video-uploads/[uploadId]/route.ts");
  const finish = read("src/app/api/admin/video-uploads/[uploadId]/complete/route.ts");
  const store = read("src/lib/video-store.ts");
  const serve = read("src/app/media/[id]/route.ts");
  const slotsRoute = read("src/app/api/admin/site-videos/route.ts");
  const session = 'if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });';
  const firstBodyRead = source => source.search(/request\.(?:clone\(\)\.)?(?:arrayBuffer|json|text|formData|blob|body)\b/);
  assert.ok(start.includes(session) && firstBodyRead(start) > start.indexOf(session), "start: the session is checked before the body is read");
  assert.ok(part.includes(session) && firstBodyRead(part) > part.indexOf(session), "a part: the session is checked before the body is read");
  assert.ok(finish.includes(session) && finish.indexOf(session) < finish.indexOf("finishVideoUpload(") && firstBodyRead(finish) === -1, "finish: the session is checked first, and there is no body");
  for (const [name, source] of [["start", start], ["part", part], ["finish", finish], ["store", store]]) {
    assert.doesNotMatch(source, /headers\.get\(["']content-type["']\)|\.name\b|\.type\b/i, `${name}: what a file is never comes from its Content-Type or its name`);
  }
  assert.match(part, /if \(Number\(request\.headers\.get\("content-length"\)\) > VIDEO_PART_BYTES\) return/, "a part over the size is refused before it is read");
  assert.match(store, /if \(offset === 0 && !startsLikeMp4\(bytes\)\) \{\s*await discard\(id\);\s*return answer\(400, \{ error: "Upload an MP4 video\." \}\);/, "nothing that does not start with ftyp is kept past its first part");
  assert.equal([...store.matchAll(/if \(usesTemporaryStorage\(\)\) return answer\(503, \{ error: TEMPORARY_STORAGE_NOTICE \}\);/g)].length, 3, "start, parts and finish are refused where storage is temporary");
  assert.match(store, /check = await inspectVideo\(/, "the whole file is checked before it is kept");
  assert.match(store, /for await \(const chunk of fs\.createReadStream\(file\)\) hash\.update/, "the hash is worked out by streaming the file");
  assert.doesNotMatch(store, /readFile\(|readFileSync\(/, "a video is never loaded whole into memory");
  assert.match(store, /function uploadPath\(id: string\) \{\s*if \(!isUploadId\(id\)\) throw/, "an upload id is checked before it is put in a path");
  assert.match(store, /function videoPath\(id: string\) \{\s*if \(!isVideoId\(id\)\) throw/, "a video id is checked before it is put in a path");
  assert.match(store, /"Accept-Ranges": "bytes"/);
  assert.match(store, /status: 206, headers: \{ \.\.\.headers, "Content-Range": `bytes \$\{range\.start\}-\$\{range\.end\}\/\$\{size\}`/);
  assert.match(store, /status: 416, headers: \{ \.\.\.headers, "Content-Range": `bytes \*\/\$\{size\}` \}/);
  assert.match(store, /"X-Content-Type-Options": "nosniff"/);
  assert.match(serve, /if \(isVideoId\(id\)\) return serveVideo\(request, id\);\s*const media = isMediaId\(id\) \? adminRepository\.getMedia\(id\) : undefined;/, "videos are served beside images, which are served as before");
  assert.equal([...slotsRoute.matchAll(/if \(!await getAdminSession\(\)\) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/g)].length, 2, "reading and changing video spots both need a session");
  assert.match(slotsRoute, /storedVideoSrcProblem\(src, id => Boolean\(adminRepository\.getVideo\(id\)\)\)/, "a spot cannot point at an upload that does not exist, or at a page");

  assert.match(repository, /DELETE FROM entity_store; DELETE FROM meta_store; DELETE FROM media_store;(?: DELETE FROM media_folders;)?"\); db\.exec\("DELETE FROM video_store; DELETE FROM video_upload_store;"\); fs\.rmSync\(videoDirectory\(\), \{ recursive: true, force: true \}\);/, "Reset clears stored videos, their files and unfinished uploads");
  assert.match(read(".gitignore"), /^\/data\/videos\/$/m, "uploaded videos never show up in git status");
  assert.equal(usesTemporaryStorage({ VERCEL: "1" }), true);
  assert.equal(usesTemporaryStorage({ VERCEL: "1", GEMOIRE_DATA_DIR: "/mnt/data" }), false);
  assert.equal(usesTemporaryStorage({}), false);
  assert.equal(videoDirectory({ GEMOIRE_DATA_DIR: "store" }, "/srv/app", "/tmp"), resolve("/srv/app", "store", "videos"), "the videos folder is beside the database file");

  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Site images", href: "\/admin\/site-images", icon: "image" \}, \{ label: "Site videos", href: "\/admin\/site-videos", icon: "video" \}/);
  const screen = read("src/components/admin/site-videos-screen.tsx");
  assert.match(screen, /const facts = videoTargetFacts\(slot\);/, "every card states the size, format, length and weight to upload");
  assert.match(screen, /role="progressbar"/);
  assert.match(screen, /Cover photo: <Link href="\/admin\/site-images"/);
  assert.match(screen, /<TemporaryStorageNotice temporary=\{temporary\}/);
  assert.match(read("src/components/admin/site-images-screen.tsx"), /<TemporaryStorageNotice /);
  assert.match(read("src/components/admin/video-upload.ts"), /file\.slice\(offset, Math\.min\(offset \+ partBytes, file\.size\)\)/, "the file is sent in parts");
});

test("the homepage plays the videos set in Site videos, and the film waits until it is on screen", () => {
  const home = read("src/app/page.tsx");
  const gallery = read("src/components/marketing/video-gallery.tsx");
  const section = read("src/components/marketing/craftsmanship-section.tsx");
  const film = read("src/components/marketing/craftsmanship-film.tsx");
  assert.match(home, /const tileVideos = \[1, 2, 3, 4, 5\]\.map\(number => siteVideos\[`home\.video\.\$\{number\}`\] \?\? ""\);/);
  assert.match(home, /<VideoGallery posters=\{videoPosters\} videos=\{tileVideos\}\/>/);
  assert.doesNotMatch(gallery, /src: "/, "the video row has no address of its own");
  assert.match(gallery, /const src = videos\[index\] \?\? "";/);
  assert.doesNotMatch(section, /productionVideoSrc/, "the film has no address of its own");
  assert.match(section, /const film = siteVideo\("home\.craftsmanship"\);/);
  assert.match(film, /<video ref=\{videoRef\} className="showroom-video" src=\{src\} poster=\{poster \|\| undefined\} muted loop playsInline controls preload="none"/, "nothing is downloaded before the film is on screen, and it plays without sound");
  assert.doesNotMatch(film, /autoPlay/, "the component starts and stops the film itself");
  assert.match(film, /entry\.isIntersecting && entry\.intersectionRatio >= \.5\) void video\.play\(\)/, "it starts when half of it is on screen");
  assert.match(film, /else video\.pause\(\);/);
  assert.match(film, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\) return;/, "no autoplay for a visitor who asks for reduced motion");
});

test("a product may have one video, checked when it is saved and shown as the last thumbnail only when chosen", () => {
  const adminRoute = read("src/app/api/admin/[resource]/route.ts");
  const detail = read("src/components/commerce/product-detail.tsx");
  const editor = read("src/components/admin/connected-product-editor.tsx");
  assert.match(types, /video\?: \{ src: string; width\?: number; height\?: number; duration\?: number \| null \};/);
  assert.match(read("src/data/products.ts"), /video\?: \{ src: string \};/);
  assert.match(repository, /video: product\.video && !videoSrcProblem\(product\.video\.src\) \? \{ src: product\.video\.src \} : undefined/, "only an address that may be played reaches the page");
  assert.match(adminRoute, /const videoError = productVideoError\(value\.video, id => Boolean\(adminRepository\.getVideo\(id\)\)\);\s*if \(videoError\) return videoError;/, "a product cannot be saved with a video address that fails the check");

  assert.match(detail, /\{videoChosen && video \? <video key=\{video\.src\} src=\{video\.src\} poster=\{gallery\[0\]\?\.src\} controls playsInline muted loop autoPlay preload="metadata" aria-label=\{`Video of \$\{product\.name\}`\} onError=\{\(\) => \{ setVideoFailed\(true\); setVideoChosen\(false\); setImage\(0\); \}\}\/> :/, "the <video> is in the page only while its thumbnail is chosen, muted and looping; one that cannot be played takes the gallery back to the first photo");
  assert.equal(detail.split("<video ").length - 1, 1, "no other video element on the product page");
  assert.match(detail, /const video = product\.video && !videoFailed \? product\.video : undefined;/, "a video that failed loses its thumbnail");
  assert.match(detail, /gallery\.length \+ \(video \? 1 : 0\) > 1 \? <div className="thumbs"/, "the thumbnail row shows when photos and video are more than one");
  assert.ok(detail.indexOf('aria-label="Play product video"') > detail.indexOf("{gallery.map((item, index) => <button"), "the video is the last thumbnail");
  assert.match(detail, /const chooseImage = \(index: number\) => \{ setImage\(index\); setVideoChosen\(false\); \};/, "choosing a photo removes the video");
  assert.doesNotMatch(detail, /<Image src=\{video/, "a video address is never given to next/image");
  const css = storefrontCss.replace(/\r\n/g, "\n");
  assert.match(css, /\.pdp-primary video \{\n  background: var\(--cullen-oatmeal\);\n  display: block;\n  height: 100%;\n  object-fit: contain;\n  width: 100%;\n\}/, "the whole video is shown in the square, on the page's own colour");

  assert.match(editor, /Product video \(optional\)/);
  assert.match(editor, /Video size: \{productVideoFacts\.size\}/, "the editor states the size to upload");
  assert.match(editor, /const uploaded = await uploadVideo\(file, setVideoProgress\);/);
  assert.match(editor, /Save the product to publish it\.`\);\s*\} catch \(error\) \{\s*setNotice\(error instanceof Error \? error\.message : "That video could not be uploaded\."\)/, "uploading does not save the product");
  assert.match(editor, /video: video\?\.src\.trim\(\) \? \{ \.\.\.video, src: video\.src\.trim\(\) \} : undefined/, "the video is saved with the product");
  assert.match(editor, /<TemporaryStorageNotice className="mt-2" \/>|<TemporaryStorageNotice className="mt-2"\/>/);
});

test("share pictures are uploaded as JPEG at 1200 × 630 from the product, SEO and collection screens", () => {
  const client = read("src/components/admin/image-upload.ts");
  const share = read("src/components/admin/share-image-upload.tsx");
  const editor = read("src/components/admin/connected-product-editor.tsx");
  const seo = read("src/components/admin/connected-admin-screens.tsx");
  const collections = read("src/components/admin/collections/collection-editor.tsx");
  assert.match(client, /export async function uploadImage\(file: File, target: ImageTarget, library\?: \{ folderId: string \| null \}, format: ImageFormat = "webp"\)/, "the format is an option; every existing call still stores WebP");
  assert.match(client, /if \(format === "jpeg"\) \{ context\.fillStyle = "#ffffff"; context\.fillRect\(0, 0, size\.width, size\.height\); \}\s*context\.drawImage\(/, "a transparent PNG gets a white background, not black, before it is drawn");
  assert.match(client, /jpeg = await toBlob\(canvas, "image\/jpeg", quality\);/);
  assert.match(client, /const keepable = format === "webp" \|\| file\.type === "image\/jpeg";/, "a small file is kept as it is only when it is already a JPEG");
  assert.match(share, /await uploadImage\(file, SHARE_IMAGE_SIZE, undefined, "jpeg"\)/, "share pictures are stored as JPEG at the share size");
  assert.match(share, /Share picture size: \{SHARE_IMAGE_LABEL\}/, "the size is stated next to the field");
  assert.match(editor, /<ShareImageUpload onUploaded=\{setOgImage\} \/>/, "product: Open Graph image");
  assert.match(editor, /uploadImage\(file, PRODUCT_IMAGE_SIZE\)/, "product photos still upload as before");
  assert.match(seo, /<ShareImageUpload onUploaded=\{src => patchCurrent\(\{ ogImage: src \}\)\}\/>/, "SEO: each page's Open Graph image");
  assert.match(seo, /<ShareImageUpload onUploaded=\{src => setSite\(currentSite => currentSite \? \{ \.\.\.currentSite, defaultOg: \{ \.\.\.currentSite\.defaultOg, image: src \} \} : currentSite\)\}\/>/, "SEO: the site-wide default");
  assert.match(collections, /const uploaded = await uploadImage\(file, COLLECTION_IMAGE_SIZE\);\s*set\("coverImage", uploaded\.src\);/, "collections: the cover image has its own upload in the collection editor");
});

test("metal swatches cannot be stretched by a global button min-height", () => {
  // globals.css keeps min-height: 48px on every admin <button>, and the admin editor's Card preview renders the real ProductCard.
  const rules = [...storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const swatchRules = rules.filter(([, selectors]) => selectors.split(",").some(selector => /\.metal-swatch\s*$/.test(selector)));
  assert.ok(swatchRules.length > 0, "storefront.css styles .metal-swatch");
  assert.ok(swatchRules.some(([, , body]) => body.split(";").some(declaration => /^\s*min-height:\s*0(px)?\s*$/.test(declaration))), "a .metal-swatch rule must declare min-height: 0, or an element-level button min-height stretches the round swatch into a pill");
});

test("metals are 10K, 14K and 18K gold in three tones, silver and platinum, and the old names still read", () => {
  assert.deepEqual(metalOptions.map(option => option.name), ["10K Yellow Gold", "10K Rose Gold", "10K White Gold", "14K Yellow Gold", "14K Rose Gold", "14K White Gold", "18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Silver (925)", "Platinum (950)"]);
  assert.deepEqual(Object.values(purityLabels), ["10K Gold", "14K Gold", "18K Gold", "Silver (925)", "Platinum (950)"]);
  assert.ok(metalOptions.every(option => (option.purity === "Silver" || option.purity === "Platinum") === !option.tone), "only gold has a tone");
  for (const [old, name] of [["18ct Yellow Gold", "18K Yellow Gold"], ["18ct Rose Gold", "18K Rose Gold"], ["18ct White Gold", "18K White Gold"], ["Platinum", "Platinum (950)"]]) {
    assert.equal(parseMetal(old), name, `an old ${old} record or link still opens ${name}`);
  }
  for (const value of ["18k rose gold", "Silver", "925 Silver", "constructor", "__proto__", "toString", ""]) assert.equal(parseMetal(value), undefined, value);
  assert.equal(metalSurcharge("Platinum (950)"), 182);
  assert.equal(metalSurcharge("18K Rose Gold"), 59);
  assert.equal(metalSurcharge("14K Rose Gold"), 0);
});

test("a product offers the metals the admin ticked at the admin's price differences, and older records keep the four original metals", () => {
  assert.deepEqual(metalChoices({ metal: ["Platinum"] }), [
    { name: "Platinum (950)", usdAdjustment: 182 }, { name: "18K Yellow Gold", usdAdjustment: 0 }, { name: "18K Rose Gold", usdAdjustment: 59 }, { name: "18K White Gold", usdAdjustment: 0 },
  ], "an older record opens on its first saved metal and still offers all four, at today's prices");
  assert.equal(metalChoices({ metal: ["18ct Rose Gold", "18ct White Gold"] })[0].name, "18K Rose Gold");
  assert.equal(metalChoices({ metal: [] })[0].name, "18K Yellow Gold");
  const saved = metalChoices({ metal: ["14K White Gold", "10K Yellow Gold", "Platinum (950)", "14K White Gold"], metalPrices: { "14K White Gold": -300, "10K Yellow Gold": -650, "Platinum (950)": 400 } });
  assert.deepEqual(saved, [{ name: "14K White Gold", usdAdjustment: -300 }, { name: "10K Yellow Gold", usdAdjustment: -650 }, { name: "Platinum (950)", usdAdjustment: 400 }]);
  assert.deepEqual(metalChoices({ metal: ["14K White Gold", "Silver (925)"], metalPrices: { "14K White Gold": 0 } }).map(choice => choice.name), ["14K White Gold"], "a metal without a price is not offered");
  const product = { usdPrice: 2000, metals: saved };
  assert.equal(productPrice(product, "14K White Gold", "1.00ct"), 1700);
  assert.equal(productPrice(product, "10K Yellow Gold", "2.00ct"), 2163, "the old 2.00ct step still applies to a product without diamond sizes");
  assert.equal(productPrice({ ...product, diamondSizes: [{ carat: "1.00ct", usdPrice: 2000 }, { carat: "2.00ct", usdPrice: 4800 }] }, "Platinum (950)", "2.00ct"), 5200, "a size price gets the metal's difference");
  assert.deepEqual(caratChoices({ carat: "1.20ct" }), ["1.20ct", "1.50ct", "2.00ct"]);
  assert.deepEqual(caratChoices({ carat: "1.50ct" }), ["1.50ct", "2.00ct"]);
  assert.deepEqual(caratChoices({ carat: "1.70ct", diamondSizes: [{ carat: "0.50ct", usdPrice: 1 }, { carat: "1.70ct", usdPrice: 2 }] }), ["0.50ct", "1.70ct"]);
});

test("the admin cannot save metal settings that would offer a metal without a price", () => {
  const valid = { priceUsd: 2000, metal: ["18K Yellow Gold", "14K Yellow Gold", "Platinum (950)"], metalPrices: { "18K Yellow Gold": 0, "14K Yellow Gold": -400, "Platinum (950)": 182 } };
  assert.equal(metalError(valid), null);
  assert.equal(metalError({ priceUsd: 2000, metal: ["18ct Yellow Gold", "Platinum"] }), null, "older records without prices still save");
  for (const [change, message] of [
    [{ metal: [] }, /Choose at least one metal/],
    [{ metal: "18K Yellow Gold" }, /Choose at least one metal/],
    [{ metal: ["18K Yellow Gold", "Gold"] }, /Gold is not one of the metals/],
    [{ metal: ["18K Yellow Gold", "18ct Yellow Gold"] }, /18K Yellow Gold is listed twice/],
    [{ metalPrices: undefined }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: [] }, /list of metals and amounts/],
    [{ metalPrices: { ...valid.metalPrices, "Silver (925)": -900 } }, /Silver \(925\) has a price but is not one of the metals/],
    [{ metalPrices: { "18K Yellow Gold": 0, "Platinum (950)": 182 } }, /Enter a price difference for 14K Yellow Gold\. Use 0/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": "-400" } }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": Number.NaN } }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: { ...valid.metalPrices, "Platinum (950)": 2_000_000 } }, /Enter a price difference for Platinum \(950\)/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": -2000 } }, /14K Yellow Gold takes off more than the piece costs\. Its price difference must be above -2000/],
    [{ diamondSizeOptions: true, diamondSizePrices: { "0.50ct": 300 } }, /14K Yellow Gold takes off more than the piece costs\. Its price difference must be above -300/],
  ]) {
    assert.match(metalError({ ...valid, ...change }) ?? "", message, JSON.stringify(change));
  }
  assert.equal(metalError({ ...valid, diamondSizeOptions: false, diamondSizePrices: { "0.50ct": 300 } }), null, "size prices count only while sizes are on");
  assert.match(read("src/app/api/admin/[resource]/route.ts"), /const metalsError = metalError\(value\);\s*if \(metalsError\) return metalsError;/, "the admin API must run the same check as the editor");
});

test("the product card shows one swatch per colour, and checkout prices every line on the server", () => {
  const card = names => cardMetalOptions(names.map(name => ({ name, usdAdjustment: 0 }))).map(option => option.name);
  assert.deepEqual(card(["Platinum (950)", "18K Yellow Gold", "18K Rose Gold", "18K White Gold"]), ["18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"], "an older product keeps today's four swatches");
  assert.deepEqual(card(["14K Rose Gold", "10K Yellow Gold", "10K Rose Gold", "14K Yellow Gold", "18K White Gold", "Silver (925)"]), ["14K Yellow Gold", "14K Rose Gold", "18K White Gold", "Silver (925)"], "a colour stands for the opening purity where the product comes in it");
  assert.match(repository, /const offer = toStorefrontProduct\(product\);/);
  assert.match(repository, /price: productPrice\(offer, metal, carat\)/, "checkout must price every line with the function the page uses");
  assert.doesNotMatch(repository, /requestedPrice/, "the browser's price must not be trusted");
  assert.match(repository, /!offer\.metals\.some\(choice => choice\.name === metal\) \|\| !caratChoices\(offer\)\.includes\(carat\)/, "a metal or carat the product does not offer is refused");
  assert.doesNotMatch(read("src/app/collections/[slug]/collection-client.tsx"), /18ct/, "the collection metal filter must match the new names");
});

test("the chosen metal swatch keeps its ring after a mouse click", () => {
  // globals.css removes the outline of anything focused by the mouse, and the chosen swatch's ring is an outline.
  const rules = [...storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(rules.some(([, selectors, body]) => selectors.split(",").some(selector => /\.metal-swatch\.active:focus:not\(:focus-visible\)\s*$/.test(selector)) && /outline:\s*1\.5px solid/.test(body)), "storefront.css must put back the chosen swatch's outline that :focus:not(:focus-visible) removes");
});

test("demo seed fulfils the catalogue and operational data contract", () => {
  const designsSource = repository.match(/const designs = \[(.*?)\];/s)?.[1] ?? "";
  const designCount = [...designsSource.matchAll(/"[^"]+"/g)].length;

  assert.equal(designCount, 40, "expected 40 seeded products");
  assert.match(repository, /Array\.from\(\{ length: 80 \}/, "expected 80 customers");
  assert.match(repository, /Array\.from\(\{ length: 60 \}/, "expected 60 orders or subscribers");
  assert.match(repository, /Array\.from\(\{ length: 16 \}/, "expected 16 reviews");
  assert.match(repository, /const faqs: Faq\[\] = \[/, "expected FAQ seed");
  assert.match(repository, /const blog: BlogPost\[\] = \[/, "expected blog seed");
  assert.match(repository, /const bookings: Booking\[\] = \[/, "expected booking seed");
  assert.match(repository, /synchronizeAllProductReviewSummaries/, "product ratings must be derived from published reviews");
});

test("shared types define the single admin and storefront model", () => {
  for (const model of [
    "AdminProduct",
    "Order",
    "Invoice",
    "CreditNote",
    "Customer",
    "Discount",
    "Review",
    "Faq",
    "BlogPost",
    "Subscriber",
    "Booking",
    "CraftStage",
    "QuizQuestion",
    "QuizOutcome",
    "SeoPage",
    "SeoSite",
    "RedirectRule",
    "StoreSettings",
  ]) {
    assert.match(types, new RegExp(`export (?:type|interface) ${model}\\b`), `${model} is missing`);
  }
});

test("checkout is server-quoted and atomically creates its dependent records", () => {
  assert.match(repository, /createStorefrontOrder\(input[^\n]*\{\r?\n[^\n]*\r?\n\s*const db = database\(\);\r?\n\s*return db\.transaction\(\(\) => \{/, "checkout must use a SQLite transaction");
  assert.match(repository, /const priced = priceBagFor\(db, discountMembership, \{ lines: pricingLines\(input\.items, products\), codes: input\.codes, email: input\.customer\.email \}\);/, "checkout must price the discounts again in the repository, with the checkout email");
  assert.match(repository, /recordDiscountUse\(db, priced\.applied\);/, "each discount on the order is used once more, in the same transaction");
  assert.match(repository, /priced\.discountTotal < toCents\(input\.expectedDiscount\)\) throw new DiscountsChangedError/, "no order when the bag would now get less than the shopper saw");
  assert.match(repository, /createStorefrontOrder/, "storefront order creation is missing");
  assert.match(repository, /put\(db, "orders", order\)/, "order persistence is missing");
  assert.match(repository, /put\(db, "invoices", invoice\)/, "invoice persistence is missing");
  assert.match(repository, /put\(db, "craft",/, "craft persistence is missing");
});

test("store payment state controls invoice creation and pending-order messaging", () => {
  const checkout = read("src/app/checkout/page.tsx");
  const settingsRoute = read("src/app/api/storefront/settings/route.ts");

  assert.match(repository, /const paymentCaptured = input\.admin \? input\.admin\.paid : settings\.paymentEnabled/, "checkout must read the live payment toggle");
  assert.match(repository, /paymentStatus: paymentCaptured \? "Paid" : "Pending"/, "disabled payments must create pending orders");
  assert.match(repository, /if \(invoice\) put\(db, "invoices", invoice\)/, "pending orders must not persist an invoice");
  assert.match(repository, /billingSnapshot: invoiceBillingSnapshot\(settings\)/, "new invoices must snapshot billing settings");
  assert.match(repository, /const gstAmount = order\.gstAmount/, "payment confirmation must preserve the accepted tax quote");
  assert.match(repository, /paymentWasCaptured && existingInvoice/, "paid orders with missing invoices must remain repairable");
  assert.match(repository, /!paymentWasCaptured && customer/, "customer spend must only advance when payment is first captured");
  assert.match(repository, /order\.paymentStatus !== "Pending"/, "seeded pending orders must not count as captured customer spend");
  assert.match(repository, /const splitGst = appliedSnapshot\.splitGst/, "repaired invoices must use their snapshotted tax split");
  assert.match(settingsRoute, /paymentEnabled: settings\.paymentEnabled/, "storefront settings must expose the payment state");
  assert.match(checkout, /awaiting manual payment confirmation/, "checkout must explain pending payment state");
  assert.match(types, /billingSnapshot\?: InvoiceBillingSnapshot/, "invoice snapshot type is missing");
});

test("all requested admin destinations are implemented as App Router pages", () => {
  const pages = [
    "admin/page.tsx",
    "admin/activity/page.tsx",
    "admin/orders/page.tsx",
    "admin/invoices/page.tsx",
    "admin/customers/page.tsx",
    "admin/products/page.tsx",
    "admin/products/new/page.tsx",
    "admin/collections/page.tsx",
    "admin/inventory/page.tsx",
    "admin/discounts/page.tsx",
    "admin/newsletter/page.tsx",
    "admin/welcome-offer/page.tsx",
    "admin/instagram/page.tsx",
    "admin/seo/page.tsx",
    "admin/site-videos/page.tsx",
    "admin/faqs/page.tsx",
    "admin/blog/page.tsx",
    "admin/reviews/page.tsx",
    "admin/craft-tracker/page.tsx",
    "admin/quiz-builder/page.tsx",
    "admin/bookings/page.tsx",
    "admin/reports/page.tsx",
    "admin/settings/page.tsx",
  ];

  for (const page of pages) {
    assert.equal(existsSync(resolve(root, "src/app", page)), true, `${page} is missing`);
  }
});

test("storefront integration routes cover checkout, navigation, settings and content", () => {
  const routes = [
    "api/catalog/route.ts",
    "api/currency/rates/route.ts",
    "api/checkout/route.ts",
    "api/discounts/quote/route.ts",
    "api/storefront/bookings/route.ts",
    "api/storefront/latest-invoice/route.ts",
    "api/storefront/navigation/route.ts",
    "api/storefront/newsletter/route.ts",
    "api/storefront/quiz/route.ts",
    "api/storefront/settings/route.ts",
    "api/storefront/welcome-offer/route.ts",
    "api/test-redirect/route.ts",
    "sitemap.ts",
    "robots.txt/route.ts",
  ];

  for (const route of routes) {
    assert.equal(existsSync(resolve(root, "src/app", route)), true, `${route} is missing`);
  }

  const siteConfig = read("src/shared/site-config.ts");
  const structuredData = read("src/components/seo/storefront-structured-data.tsx");
  const productDetail = read("src/components/commerce/product-detail.tsx");
  const adminSidebar = read("src/components/admin/sidebar.tsx");
  const adminTopbar = read("src/components/admin/topbar.tsx");
  assert.match(siteConfig, /NEXT_PUBLIC_SITE_URL/, "canonical routes need a production-configurable origin");
  assert.match(structuredData, /jsonLdForPath/, "public routes need repository-backed structured data");
  assert.doesNotMatch(productDetail, /\bar-button\b|pdp-ar-dialog|View on your hand/, "the AR try-on was removed from product pages");
  assert.match(adminSidebar, /useDialogFocus\(panelRef, onClose, open\)/, "mobile navigation must trap and restore focus");
  assert.match(adminTopbar, /aria-expanded=\{menuOpen\}/, "mobile navigation must expose open state");
  assert.equal(existsSync(resolve(root, "src/app/api/admin/seo-source/route.ts")), true, "rendered SEO source route is missing");
});

test("you may also like offers up to twelve active pieces, from the product's own collection first, then of the same type", async () => {
  const { RELATED_PRODUCT_LIMIT, relatedProducts } = await import("../src/lib/related-products.ts");
  assert.equal(RELATED_PRODUCT_LIMIT, 12, "five show at a time and the arrows slide through the rest");
  const piece = (id, collectionIds, jewelryType = "ring", status = "active") => ({ id, collectionIds, jewelryType, status });
  const product = piece("this-ring", ["aaria"]);
  const products = [
    piece("necklace", [], "necklace"),
    piece("kavya-ring", ["kavya"]),
    piece("this-ring", ["aaria"]),
    piece("aaria-draft", ["aaria"], "ring", "draft"),
    piece("aaria-earring", ["aaria"], "earring"),
    piece("loose-ring", []),
    piece("aaria-ring", ["aaria"]),
    piece("aaria-archived", ["aaria"], "ring", "archived"),
  ];
  assert.deepEqual(relatedProducts(product, products).map(item => item.id), ["aaria-earring", "aaria-ring", "kavya-ring", "loose-ring", "necklace"], "own collection, then the same type, then the rest, each in saved order, never drafts, archived pieces or the product itself");
  assert.deepEqual(relatedProducts(product, products, 3).map(item => item.id), ["aaria-earring", "aaria-ring", "kavya-ring"]);
  assert.deepEqual(relatedProducts(piece("stone", [], "loose-stone"), [piece("ring", []), piece("other-stone", ["mira"], "loose-stone")]).map(item => item.id), ["other-stone", "ring"], "two pieces in no collection do not share a collection");
  assert.equal(relatedProducts(product, Array.from({ length: 20 }, (_, index) => piece(`ring-${index}`, ["aaria"]))).length, 12);
});

test("you may also like is one sliding row, five cards across on a wide screen, with an arrow on each side", () => {
  const page = read("src/app/products/[slug]/page.tsx");
  const carousel = read("src/components/commerce/related-carousel.tsx");
  assert.match(page, /const related = relatedProducts\(adminProduct, adminRepository\.listProducts\(\)\)\.map\(toStorefrontProduct\);/);
  assert.match(page, /\{related\.length \? <section className="section section-oatmeal">[^\n]*<h2>You may also like<\/h2><\/div><RelatedCarousel products=\{related\}\/><\/div><\/section> : null\}/);
  assert.doesNotMatch(page, /product-grid|\.slice\(0, 4\)/, "the pieces are no longer a wrapping grid of four");
  assert.match(carousel, /\{products\.map\(product => <ProductCard product=\{product\} key=\{product\.slug\}\/>\)\}/, "the cards are the site's own product cards");
  assert.match(carousel, /className="related-arrow related-arrow-prev" aria-label="Previous products" aria-controls=\{trackId\} disabled=\{!canPrev\} onClick=\{\(\) => slide\(-1\)\}/);
  assert.match(carousel, /className="related-arrow related-arrow-next" aria-label="Next products" aria-controls=\{trackId\} disabled=\{!canNext\} onClick=\{\(\) => slide\(1\)\}/);
  assert.match(carousel, /track\.scrollBy\(\{ left: direction \* inView \* step/, "an arrow moves the row by the cards in view");
  // The rules of one selector, outside any @media block or inside the blocks for one query.
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector, media = "") => {
    const scope = media
      ? css.split(`@media (${media}) {`).slice(1).map(part => part.slice(0, part.search(/\n\}\n/))).join("\n")
      : css.replace(/@media[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g, "");
    const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&");
    const found = scope.match(new RegExp(`(?:^|\\n)\\s*${escaped} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}${media ? ` in @media (${media})` : ""}`);
    return found[1];
  };
  assert.match(rule(".related-carousel"), /--per-view: 5;/, "five cards across on a wide screen");
  assert.match(rule(".related-carousel", "max-width: 1180px"), /--per-view: 4;/);
  assert.match(rule(".related-carousel", "max-width: 1023px"), /--per-view: 3;/);
  assert.match(rule(".related-carousel", "max-width: 599px"), /--per-view: 2;/, "a phone card is as wide as in the two-up collection grid");
  assert.match(rule(".related-carousel", "max-width: 359px"), /--per-view: 1;/);
  assert.match(rule(".related-carousel", "max-width: 767px"), /--arrow: 36px;/, "a 44px arrow would pass the screen edge where the page has 20px at each side");
  const track = rule(".related-track");
  for (const declaration of ["display: flex;", "overflow-x: auto;", "scroll-snap-type: x mandatory;", "scrollbar-width: none;"]) assert.ok(track.includes(declaration), `.related-track needs ${declaration}`);
  assert.doesNotMatch(track, /flex-wrap: wrap|display: grid/, "one row, never a second line");
  assert.match(rule(".related-track > .product-card"), /flex: 0 0 var\(--card\);\s*scroll-snap-align: start;/);
  assert.match(rule(".related-arrow-prev"), /left: 0;/);
  assert.match(rule(".related-arrow-next"), /left: 100%;/);
  assert.match(css, /\n\.product-info h3 \{\s*flex: 1 1 100%;/, "five across, the name needs the whole width of the card (every card's name has it)");
  assert.match(rule(".related-track .card-rating .stars-extra"), /display: none;/, "the rating beside the swatches shows one star in the narrower row");
  assert.match(rule(".related-arrow"), /top: calc\(var\(--card\) \* 2 \/ 3\);[\s\S]*translate: -50% -50%;/, "each arrow is centred on an edge of the row, level with the middle of the images");
  assert.doesNotMatch(css, /\.related-arrow[^{}]*\{[^}]*display: none/, "the arrows show at every width, phones included");
});

test("saved SEO redirects resolve on real storefront paths", () => {
  const rootCatchAlls = readdirSync(resolve(root, "src/app"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\[\.\.\.[^\]]+\]$/.test(entry.name));
  assert.equal(rootCatchAlls.length, 1, "only one root catch-all route may exist");
  const redirectPage = read("src/app/[...legacy]/page.tsx");
  assert.match(redirectPage, /adminRepository\.resolveRedirect\(source\)/);
  assert.match(redirectPage, /permanentRedirect\(rule\.to\)/);
  assert.match(redirectPage, /redirect\(rule\.to\)/);
  assert.match(redirectPage, /notFound\(\)/);
});

test("the product page opens on the product description, then the specifications", () => {
  const productDetail = read("src/components/commerce/product-detail.tsx");
  assert.doesNotMatch(productDetail, /The Details/, "the client renamed The Details to Product Specifications");
  const description = productDetail.indexOf("<summary>Product Description</summary>");
  const specifications = productDetail.indexOf("<summary>Product Specifications</summary>");
  assert.ok(description > -1 && specifications > description, "Product Description must come first");
  assert.match(productDetail, /<details open><summary>Product Description<\/summary><RichProductCopy value=\{product\.description\}\/><\/details>/, "the description is the section that opens");
  assert.match(productDetail, /<details><summary>Product Specifications<\/summary><div className="details-table">/, "the specifications start closed, under the description");
  assert.equal(productDetail.match(/value=\{product\.description\}/g)?.length, 1, "the description is shown once");
});

test("rich product copy keeps bold, italic and links inside their sentence", async () => {
  const { richTextToPlainText, sanitizeLimitedRichText } = await import("../src/lib/safe-rich-text.ts");
  assert.equal(
    sanitizeLimitedRichText("<h3>The design</h3>\nA <strong>slim</strong> band.\r\n\r\nSee our <a href=\"/ring-sizing\">sizes</a>.\n\n<h3>Care</h3>\nPolish <em>gently</em>."),
    "<h3>The design</h3>A <strong>slim</strong> band.<br /><br />See our <a href=\"/ring-sizing\" rel=\"noreferrer\">sizes</a>.<h3>Care</h3>Polish <em>gently</em>.",
  );
  assert.equal(sanitizeLimitedRichText("&lt;h3&gt;\n<script>x</script>"), "&amp;lt;h3&amp;gt;<br />&lt;script&gt;x&lt;/script&gt;", "only real headings lose their line breaks");
  assert.equal(richTextToPlainText("<h3>The design</h3>A <strong>slim</strong> band, <em>IGI certified</em>. See <a href=\"/ring-sizing\">sizes</a>.\n<abbr>IGI</abbr>"), "The design A slim band, IGI certified. See sizes. IGI", "Google's copy of the description has no space before a full stop");
  assert.doesNotMatch(read("src/lib/safe-rich-text.ts"), /\(\?<[=!]/, "safe-rich-text.ts runs in the browser too, and Safari before 16.4 cannot parse a regex lookbehind");
  const rule = storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "").match(/(?:^|\n)\.product-rich-copy\s*\{([^}]*)\}/);
  assert.ok(rule, ".product-rich-copy must keep its own rule");
  assert.doesNotMatch(rule[1], /display:\s*(?:grid|flex)/, "a grid or flex container puts every bold word and link on a row of its own");
});

test("an order's subtotal, discount, GST, shipping and total are worked out by one function", () => {
  // orderTotals in src/lib/admin-repository.ts: the checkout, the draft editor's preview and the Shop Pay button use it.
  const totals = repository.slice(repository.indexOf("function orderTotals("), repository.indexOf("const discountMembership"));
  assert.match(totals, /const gstAmount = Math\.round\(taxableSubtotal \* settings\.billing\.gstRate \/ 100\);/, "GST is worked out after the discount");
  assert.match(totals, /const shipping = priced\.freeShipping \|\| taxableSubtotal >= settings\.freeShippingThreshold \? 0 : 16;/, "the free-shipping threshold applies after the discount");
  const create = repository.slice(repository.indexOf("createStorefrontOrder("), repository.indexOf("markOrderPaid("));
  assert.match(create, /orderTotals\(priced, settings\)/, "the normal checkout uses the shared function");
  assert.doesNotMatch(create, /gstRate \/ 100|\? 0 : 16|sum \+ item\.price \* item\.quantity/, "and works out no amount of its own");
  assert.match(repository, /function shopPayTotals\(price: number, settings: StoreSettings\) \{\s*return orderTotals\(\{ subtotal: toCents\(price\), discountTotal: 0, freeShipping: false \}, settings\);/, "and so does Shop Pay, with no discount");
});

test("Shop Pay is off unless every setting is present and well formed, and never on a temporary database", async () => {
  const { SHOP_PAY_SDK_URL, publicShopPaySettings, shopPaySettings } = await import("../src/lib/shop-pay.ts");
  const full = { SHOP_PAY_SHOP_ID: "12345", SHOP_PAY_CLIENT_ID: "0a1b2c3d-4e5f-6789-abcd-ef0123456789", SHOPIFY_STORE_DOMAIN: "gemoire-test.myshopify.com", SHOPIFY_STOREFRONT_PRIVATE_TOKEN: "test-private-0123456789", SHOPIFY_ADMIN_TOKEN: "test-admin-0123456789" };
  const on = shopPaySettings(full);
  assert.ok(on, "on with every setting");
  assert.equal(on.shopId, 12345);
  assert.equal(on.storefront.kind, "private");
  assert.equal(on.admin.kind, "token");
  assert.equal(on.storefrontEndpoint, "https://gemoire-test.myshopify.com/api/2026-10/graphql.json");
  assert.equal(on.adminEndpoint, "https://gemoire-test.myshopify.com/admin/api/2026-10/graphql.json");
  assert.equal(on.adminTokenEndpoint, "https://gemoire-test.myshopify.com/admin/oauth/access_token");
  assert.equal(on.sdkUrl, SHOP_PAY_SDK_URL);
  assert.equal(on.debug, false);
  assert.deepEqual(Object.keys(publicShopPaySettings(on)).sort(), ["clientId", "debug", "sdkUrl", "shopId"], "the browser gets the two public ids, never a token");
  for (const key of Object.keys(full)) assert.equal(shopPaySettings({ ...full, [key]: undefined }), null, `off without ${key}`);
  for (const [key, value] of [["SHOP_PAY_SHOP_ID", "12a"], ["SHOP_PAY_SHOP_ID", "0"], ["SHOP_PAY_CLIENT_ID", "not-a-uuid"], ["SHOPIFY_STORE_DOMAIN", "gemoire.com"], ["SHOPIFY_STORE_DOMAIN", "https://gemoire-test.myshopify.com"], ["SHOPIFY_STOREFRONT_PRIVATE_TOKEN", "short"], ["SHOPIFY_ADMIN_TOKEN", "has a space in it"], ["SHOPIFY_API_VERSION", "latest"]]) {
    assert.equal(shopPaySettings({ ...full, [key]: value }), null, `off with ${key}=${value}`);
  }
  assert.equal(shopPaySettings({ ...full, SHOPIFY_STOREFRONT_PRIVATE_TOKEN: undefined, SHOPIFY_STOREFRONT_PUBLIC_TOKEN: "test-public-0123456789" })?.storefront.kind, "public");
  assert.equal(shopPaySettings({ ...full, SHOPIFY_STOREFRONT_PUBLIC_TOKEN: "test-public-0123456789" })?.storefront.kind, "private", "the private Storefront token wins");
  assert.equal(shopPaySettings({ ...full, SHOPIFY_ADMIN_TOKEN: undefined, SHOPIFY_APP_CLIENT_ID: "test-app-client", SHOPIFY_APP_CLIENT_SECRET: "test-app-secret" })?.admin.kind, "client");
  assert.equal(shopPaySettings({ ...full, SHOPIFY_ADMIN_TOKEN: undefined, SHOPIFY_APP_CLIENT_ID: "test-app-client" }), null, "an app id without its secret is no Admin access");
  assert.equal(shopPaySettings({ ...full, VERCEL: "1" }), null, "off on Vercel's temporary database");
  assert.ok(shopPaySettings({ ...full, VERCEL: "1", GEMOIRE_DATA_DIR: "/mnt/data" }), "on with a durable data directory");
  const stand = { SHOP_PAY_API_ORIGIN: "http://127.0.0.1:4010", SHOP_PAY_SDK_URL: "http://127.0.0.1:4010/sdk.js", SHOP_PAY_DEBUG: "1" };
  const local = shopPaySettings({ ...full, ...stand });
  assert.equal(local?.storefrontEndpoint, "http://127.0.0.1:4010/api/2026-10/graphql.json");
  assert.equal(local?.adminTokenEndpoint, "http://127.0.0.1:4010/admin/oauth/access_token");
  assert.equal(local?.sdkUrl, "http://127.0.0.1:4010/sdk.js");
  assert.equal(local?.debug, true);
  const deployed = shopPaySettings({ ...full, ...stand, VERCEL: "1", GEMOIRE_DATA_DIR: "/mnt/data" });
  assert.equal(deployed?.storefrontEndpoint, "https://gemoire-test.myshopify.com/api/2026-10/graphql.json", "a deployed site sends the tokens to Shopify only");
  assert.equal(deployed?.adminEndpoint, "https://gemoire-test.myshopify.com/admin/api/2026-10/graphql.json");
  assert.equal(deployed?.sdkUrl, SHOP_PAY_SDK_URL);
  assert.equal(deployed?.debug, false);
  assert.equal(shopPaySettings({ ...full, SHOP_PAY_API_ORIGIN: "ftp://127.0.0.1" }), null, "a test origin that is not http(s) turns Shop Pay off instead of falling back");
});

test("a Shop Pay payment request is the server's quote, in the browser's shape and in the mutation's shape", async () => {
  const { INSURED_DELIVERY, LINE_ITEM_INPUT_FIELDS, PAYMENT_REQUEST_INPUT_FIELDS, browserPaymentRequest, paymentRequestInput, webImage } = await import("../src/lib/shop-pay.ts");
  // Kavya Emerald Halo in platinum at 18% GST, above the free-shipping threshold: $2,831 + $510 GST, no shipping.
  const totals = { subtotal: 2831, gstAmount: 510, shipping: 0 };
  const quote = { label: "Kavya Emerald Halo · 1.40ct · Platinum (950) · Solitaire · Ring size 12 (India)", sku: "GM-TEST-1", image: { url: "https://images.unsplash.com/photo-1", alt: "Ring" }, price: totals.subtotal, gst: totals.gstAmount, shipping: totals.shipping };
  const amount = money => Number(money.amount);
  const sum = list => list.reduce((total, money) => total + amount(money), 0);
  const moneyRules = (request, label) => {
    assert.equal(amount(request.subtotal), sum(request.lineItems.map(item => item.finalLinePrice)), `${label}: the subtotal is the sum of the final line prices`);
    const shipping = request.totalShippingPrice ? amount(request.totalShippingPrice.finalTotal) : 0;
    assert.equal(amount(request.total), amount(request.subtotal) - sum((request.discounts ?? []).map(discount => discount.amount)) + shipping + amount(request.totalTax), `${label}: the total is subtotal minus discounts plus shipping plus tax`);
    const monies = JSON.stringify(request).match(/"amount":"?-?[\d.]+/g) ?? [];
    assert.ok(monies.length > 4 && monies.every(text => !text.includes("-")), `${label}: no amount is negative`);
    assert.ok(!/"currencyCode":"(?!USD")/.test(JSON.stringify(request)), `${label}: every amount is in US dollars`);
  };
  const opening = browserPaymentRequest(quote, "opening");
  moneyRules(opening, "opening");
  assert.deepEqual([opening.deliveryMethods, opening.shippingLines, opening.discountCodes], [[], [], []], "no delivery before an address, no discount codes");
  assert.equal(opening.total.amount, 3341, "Kavya Emerald Halo in platinum costs what its normal order costs");
  assert.equal(browserPaymentRequest({ ...quote, shipping: 16 }, "opening").total.amount, 3341, "no shipping in the total before there is an address");
  assert.deepEqual([opening.presentmentCurrency, opening.locale], ["USD", "en"]);
  assert.deepEqual(opening.lineItems[0].image, { url: "https://images.unsplash.com/photo-1", alt: "Ring" });
  const delivery = browserPaymentRequest({ ...quote, shipping: 16 }, "delivery");
  moneyRules(delivery, "delivery");
  assert.deepEqual(delivery.deliveryMethods, [{ code: INSURED_DELIVERY.code, label: "Insured delivery", amount: { amount: 16, currencyCode: "USD" }, deliveryExpectationLabel: "Made to order" }], "one method, shipping only");
  assert.deepEqual(delivery.shippingLines, [{ code: "insured", label: "Insured delivery", amount: { amount: 16, currencyCode: "USD" } }]);
  assert.equal(delivery.total.amount, 2831 + 510 + 16);
  const input = paymentRequestInput(quote, "one-time-payment-token");
  moneyRules(input, "mutation");
  assert.deepEqual([...PAYMENT_REQUEST_INPUT_FIELDS].sort(), ["discountCodes", "discounts", "lineItems", "locale", "paymentMethod", "presentmentCurrency", "selectedDeliveryMethodType", "shippingLines", "subtotal", "total", "totalShippingPrice", "totalTax"]);
  assert.deepEqual(Object.keys(input).filter(key => !PAYMENT_REQUEST_INPUT_FIELDS.includes(key)), [], "the mutation's input has no field outside ShopPayPaymentRequestInput");
  for (const item of input.lineItems) assert.deepEqual(Object.keys(item).filter(key => !LINE_ITEM_INPUT_FIELDS.includes(key)), [], "nor does a line item");
  assert.equal(input.total.amount, "3341.00", "a Decimal goes to Shopify as a string with two decimals");
  assert.equal(input.paymentMethod, "one-time-payment-token");
  assert.equal(input.selectedDeliveryMethodType, "SHIPPING");
  assert.deepEqual([input.lineItems.length, input.lineItems[0].quantity, input.lineItems[0].requiresShipping, input.lineItems[0].sku], [1, 1, true, "GM-TEST-1"]);
  assert.equal(paymentRequestInput({ ...quote, price: 0.1 + 0.2, gst: 0, shipping: 0 }, "t").total.amount, "0.30", "amounts are rounded to cents");
  assert.equal(webImage("data:image/png;base64,AAAA"), undefined, "an uploaded picture is a data: URL and is not sent");
  assert.equal(webImage("/uploads/ring.jpg"), undefined);
  assert.equal(webImage("https://images.unsplash.com/photo-1"), "https://images.unsplash.com/photo-1");
  assert.equal("image" in paymentRequestInput({ ...quote, image: undefined }, "t").lineItems[0], false);
});

test("a Shop Pay attempt has its own idempotency key, and the customer's details come from the Shop Pay window", async () => {
  const { contactFromShopPay, isSourceIdentifier, newSourceIdentifier, shopPayIdempotencyKey } = await import("../src/lib/shop-pay.ts");
  const source = newSourceIdentifier();
  assert.ok(isSourceIdentifier(source) && source !== newSourceIdentifier(), "a source identifier nobody can guess or repeat");
  assert.equal(isSourceIdentifier("gm-sp-1' OR '1"), false);
  const first = await shopPayIdempotencyKey(source, "card-token-1");
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(await shopPayIdempotencyKey(source, "card-token-1"), first, "a retry of the same attempt sends the same key");
  assert.notEqual(await shopPayIdempotencyKey(source, "card-token-2"), first, "another card is another attempt");
  assert.notEqual(await shopPayIdempotencyKey(newSourceIdentifier(), "card-token-1"), first);
  assert.ok(!first.includes("card-token-1"), "the key does not carry the payment token");
  const contact = contactFromShopPay({ email: " Maya.Rao@Example.com ", firstName: "M", lastName: "R" }, { firstName: "Maya", lastName: "Rao", address1: "1 Test Street", city: "Melbourne", provinceCode: "VIC", postalCode: "3000", countryCode: "AU" });
  assert.deepEqual(contact, { name: "Maya Rao", email: "maya.rao@example.com", address: "1 Test Street, Melbourne, VIC, 3000, AU" });
  assert.equal(contactFromShopPay({ email: "not an email" }, {}).email, undefined, "no order without an email address");
});

test("a Shop Pay receipt counts as paid only when Shopify completed it for this session, amount and currency", async () => {
  const { receiptVerdict, sessionVerdict } = await import("../src/lib/shop-pay.ts");
  const expected = { sourceIdentifier: "gm-sp-00000000-0000-4000-8000-000000000000", totalUsd: 3341 };
  const receipt = (state, change = {}) => ({ token: `r-${state}`, sourceIdentifier: expected.sourceIdentifier, processingStatus: { state }, paymentRequest: { total: { amount: "3341.0", currencyCode: "USD" } }, order: { id: "gid://shopify/Order/1", transactions: [{ kind: "AUTHORIZATION", status: "SUCCESS" }] }, ...change });
  assert.equal(receiptVerdict(receipt("COMPLETED"), expected), "paid");
  assert.equal(receiptVerdict(receipt("COMPLETED", { order: { id: "o", transactions: [{ kind: "SALE", status: "SUCCESS" }] } }), expected), "paid");
  for (const state of ["READY", "PROCESSING", "ACTION_REQUIRED", undefined, "SOMETHING_NEW"]) assert.equal(receiptVerdict(receipt(state), expected), "processing", `${state} is not paid`);
  assert.equal(receiptVerdict(receipt("FAILED"), expected), "failed");
  assert.equal(receiptVerdict(receipt("COMPLETED", { sourceIdentifier: "gm-sp-another" }), expected), "mismatch", "another session's receipt");
  assert.equal(receiptVerdict(receipt("COMPLETED", { paymentRequest: { total: { amount: "3340.99", currencyCode: "USD" } } }), expected), "mismatch", "another total");
  assert.equal(receiptVerdict(receipt("COMPLETED", { paymentRequest: { total: { amount: "3341.00", currencyCode: "INR" } } }), expected), "mismatch", "another currency");
  assert.equal(receiptVerdict(receipt("COMPLETED", { paymentRequest: null }), expected), "mismatch");
  assert.equal(receiptVerdict(receipt("COMPLETED", { order: null }), expected), "processing", "Shopify's order is not there yet");
  assert.equal(receiptVerdict(receipt("COMPLETED", { order: { id: "o", transactions: [{ kind: "AUTHORIZATION", status: "FAILURE" }] } }), expected), "processing", "no successful transaction yet");
  assert.equal(receiptVerdict(receipt("COMPLETED", { order: { id: "o", transactions: [{ kind: "VOID", status: "SUCCESS" }] } }), expected), "processing");
  assert.equal(sessionVerdict([], expected), "none");
  assert.equal(sessionVerdict([receipt("FAILED"), receipt("FAILED")], expected), "failed");
  assert.equal(sessionVerdict([receipt("FAILED"), receipt("COMPLETED")], expected), "paid", "a declined card, then a good one");
  assert.equal(sessionVerdict([receipt("FAILED"), receipt("PROCESSING")], expected), "processing");
  assert.equal(sessionVerdict([receipt("PROCESSING"), receipt("COMPLETED", { paymentRequest: { total: { amount: "1", currencyCode: "USD" } } })], expected), "mismatch");
});

test("a Shop Pay order costs what a normal order costs, starts Pending, and is paid or cancelled only on Shopify's word", () => {
  const server = read("src/lib/shop-pay-server.ts");
  const adminRoute = read("src/app/api/admin/[resource]/route.ts");
  assert.match(repository, /function shopPayTotals\(price: number, settings: StoreSettings\) \{\s*return orderTotals\(\{ subtotal: toCents\(price\), discountTotal: 0, freeShipping: false \}, settings\);/, "the totals function the normal checkout uses");
  const place = repository.slice(repository.indexOf("placeShopPayOrder("), repository.indexOf("cancelShopPayOrder("));
  assert.match(place, /selectStorefrontProducts\(\[\{ \.\.\.session\.selection, quantity: 1 \}\]\)/, "the stored selection, checked and priced like a bag line");
  assert.match(place, /shopPayTotals\(line\.price, settings\)/);
  assert.doesNotMatch(place, /gstRate \/ 100|\? 0 : 16|paymentEnabled/, "no arithmetic of its own, and Pending whatever the mock gateway's switch says");
  assert.match(place, /status: "Pending", paymentStatus: "Pending", paymentMethod: SHOP_PAY_PAYMENT_METHOD,/);
  assert.match(place, /if \(session\.orderId\) \{[\s\S]*?return \{ order: existing, product, created: false \};/, "a second card in the same session uses the same order");
  assert.match(repository, /priceShopPaySelection\(selection: ShopPaySelection\): ShopPayPriced \{\s*const \[line\] = selectStorefrontProducts\(\[\{ \.\.\.selection, quantity: 1 \}\]\);\s*return \{ product: line\.product, price: line\.price, variant: line\.variant, totals: shopPayTotals\(line\.price, currentSettings\(\)\) \};/);
  assert.match(server, /price: totals\.subtotal,\s*gst: totals\.gstAmount,\s*shipping: totals\.shipping,/, "the quote is the server's totals");
  assert.doesNotMatch(server, /body\.(?:price|total|amount|usdPrice|subtotal|paymentRequest)\b/, "no amount, and no payment request, from the browser");
  assert.match(server, /idempotencyKey: await shopPayIdempotencyKey\(session\.id, paymentMethod\), orderName: order\.code/, "the key from the session and the payment token, the order's code as its name");
  assert.ok(server.indexOf("placeShopPayOrder(") < server.indexOf("submitShopPaySession(shopifyFetch"), "the order exists before any money moves");
  assert.match(server, /if \(result && "receipt" in result\) return accepted\(result\.receipt\.token\);/, "no errors back to the window once Shopify returned a receipt");
  assert.match(server, /SUBMITTED_BEFORE_CODES\.includes\(code\)/, "a key or session already used is checked against Shopify before it counts as refused");
  assert.equal(server.split("confirmShopPayOrderPaid(").length - 1, 1);
  assert.match(server, /const verdict = sessionVerdict\(receipts, expected\);\s*if \(verdict === "paid"\) \{/, "paid only on the receipt verdict");
  assert.match(server, /if \(verdict !== "failed"\) return \{ body: \{ cancelled: false/, "nothing is cancelled while a receipt is completed, processing, ready or waiting for the customer");
  assert.match(repository, /cancelShopPayOrder\(orderId: string\) \{[\s\S]*?if \(!order\?\.shopPay \|\| order\.paymentStatus !== "Pending" \|\| order\.status === "Cancelled"\) return \{ cancelled: false \};[\s\S]*?const held = orderStock\(db, order\);[\s\S]*?changeStock\(db, \{ event: "Order cancelled, pieces put back"[^\n]*available: line\.quantity, committed: -line\.quantity[\s\S]*?orderCount: Math\.max\(0, customer\.orderCount - 1\)/, "a cancel puts the committed piece back into Available, with the history, and the order count back, and never touches a paid order");
  assert.match(repository, /placeShopPayOrder\([\s\S]*?changeStock\(db, \{ event: "Order placed", actor: CHECKOUT_ACTOR, orderId: order\.id, orderCode: order\.code \}, \[\{ productId: line\.product\.id, metal: line\.metal, available: -1, committed: 1 \}\]\);[\s\S]*?cancelShopPayOrder\(/, "the piece is committed with the history, like a checkout order");
  assert.doesNotMatch(repository.slice(repository.indexOf("placeShopPayOrder("), repository.indexOf("confirmShopPayOrderPaid(")), /stock: (?:line\.)?product\.stock/, "never writes product.stock directly");
  assert.match(repository, /if \(order\.shopPay && order\.paymentStatus !== "Paid" && !options\.shopPayConfirmed\) throw new Error/, "markOrderPaid refuses an unconfirmed Shop Pay order");
  assert.match(adminRoute, /if \(order\?\.shopPay && order\.paymentStatus !== "Paid"\) return NextResponse\.json\(await confirmShopPayOrderForAdmin\(order\)\);/, "the admin's mark paid asks Shopify for a Shop Pay order");
  assert.match(adminRoute, /if \(existing\.shopPay\) body\.value = \{ \.\.\.body\.value, shopPay: existing\.shopPay \};/);
});

test("Shop Pay keeps its tokens on the server and out of the log, and the product page is as it was while it is off", () => {
  const lib = read("src/lib/shop-pay.ts");
  const server = read("src/lib/shop-pay-server.ts");
  const button = read("src/components/commerce/shop-pay-button.tsx");
  const page = read("src/app/products/[slug]/page.tsx");
  const detail = read("src/components/commerce/product-detail.tsx");
  const routes = ["session", "quote", "submit", "complete", "cancel"].map(action => [action, read(`src/app/api/shop-pay/${action}/route.ts`)]);
  for (const source of [lib, server, button, page, detail, ...routes.map(([, route]) => route)]) assert.doesNotMatch(source, /NEXT_PUBLIC_/, "no Shop Pay setting is read from a NEXT_PUBLIC_ variable");
  assert.doesNotMatch(lib.replace(/^\/\/.*$/gm, ""), /^import /m, "no runtime imports, so these tests can load it");
  for (const [action, route] of routes) {
    assert.match(route, new RegExp(`return handleShopPayRoute\\("${action}", request\\);`));
    assert.doesNotMatch(route, /console\./);
  }
  assert.match(server, /const settings = shopPaySettings\(process\.env\);\s*if \(!settings\) return NextResponse\.json\(\{ error: "Not found" \}, \{ status: 404 \}\);/, "every route answers 404 while Shop Pay is off");
  assert.doesNotMatch(lib, /console\./);
  assert.equal(server.split("console.").length - 1, 1, "one place writes to the log");
  assert.match(server, /function logShopPayProblem\(message: string, detail: \{ sourceIdentifier\?: string; orderCode\?: string; state\?: string \} = \{\}\) \{\s*console\.error\(/);
  for (const call of server.match(/logShopPayProblem\([^\n]*/g).slice(1)) assert.doesNotMatch(call, /token|secret|paymentMethod|idempotencyKey|settings\./i, `nothing secret in ${call.slice(0, 60)}`);
  assert.match(lib, /const safeText = \(value: unknown\) => String\(value \?\? ""\)\.replace\(\/\(\?=\[A-Za-z_\+\/=-\]\*\\d\)\[A-Za-z0-9_\+\/=-\]\{24,\}\/g, "\[masked\]"\)/, "Shopify's messages are masked before they can reach a log");
  assert.match(repository, /const SHOP_PAY_SESSIONS = "shopPaySessions";/);
  assert.doesNotMatch(types, /"shopPaySessions"/, "sessions are not an EntityName, so the admin's generic routes cannot reach them");
  assert.match(button, /^import type \{ ShopPayPublicSettings, ShopPaySelection \} from "@\/lib\/shop-pay";$/m, "the button imports types only");
  assert.doesNotMatch(button, /shop-pay-server|admin-repository/);
  assert.match(button, /createButton\(\{ buyWith: true \}\)\.render\(`#\$\{slotId\}`\)/, "the only Shop Pay button is the one Shopify's script draws");
  assert.doesNotMatch(button, /#5a31f4|shop-logo|>Buy with Shop</i, "no look-alike button and no Shop logo of our own");
  assert.match(button, /discountCodeField: false/);
  assert.match(button, /AbortSignal\.timeout\(12_000\)/, "every event is answered inside Shop Pay's 15 seconds");
  assert.match(page, /const shopPay = shopPayForProductPage\(slug, initialMetal\);/);
  assert.match(page, /<ProductDetail [^\n]*? shopPay=\{shopPay\}[^\n]*?\/>/);
  assert.match(server, /export function shopPayForProductPage\(slug: string, metal\?: Metal\) \{\s*const settings = shopPaySettings\(process\.env\);\s*if \(!settings\) return undefined;/, "nothing goes to the page while Shop Pay is off");
  assert.match(detail, /\{soldOut \|\| shopPay \? null : <button type="button" className="pdp-shop"[^\n]*?<\/button>\}<\/div>\{shopPay && !soldOut \? <ShopPayButton settings=\{shopPay\.settings\} openingRequest=\{shopPay\.openingRequest\} selection=\{shopPaySelection\} blockedReason=\{shopPayBlocked\}\/> : null\}<ShareProduct /, "in place of the stand-in Buy with Shop button, straight under the buttons and before the share row; while it is off the stand-in stays");
  assert.match(detail, /const shopPayBlocked = isRing && !ringSize \? "[^"]+" : engravingProblem \? /, "off for the two reasons Add to cart stops");
  const css = storefrontCss.replace(/\r\n/g, "\n");
  assert.match(css, /\.shop-pay\[data-state="gone"\] \{\n  display: none;\n\}/, "no gap when Shopify removes the button");
  assert.match(css, /\.shop-pay-slot \{\n  --shop-pay-button-height: 48px;\n  --shop-pay-button-border-radius: 5px;\n  min-height: 48px;\n\}/, "the height and corners of the Buy with Shop button it replaces, reserved while the script loads");
});

test("payment, shipping and refund mutations keep linked records in sync", () => {
  const adminRoute = read("src/app/api/admin/[resource]/route.ts");
  assert.match(repository, /markOrderPaid/, "paid-order mutation is missing");
  assert.match(repository, /markShipped/, "shipping mutation is missing");
  assert.match(repository, /refundInvoice/, "refund mutation is missing");
  assert.match(repository, /creditNoteId/, "invoice-credit-note linkage is missing");
  assert.match(repository, /trackingCode/, "shipment tracking generation is missing");
  assert.match(repository, /Only a cancelled order can be refunded/, "repository must enforce the refund eligibility rule");
  assert.match(adminRoute, /Use the payment or refund action/, "generic order writes must not bypass invoice invariants");
});

// ── Discounts (src/lib/discounts.ts) ──
// A small catalogue: Aaria rings pA and pB, an Aaria ring pC, hoops pH (a built-in Earrings page), and the
// built-in Engagement Rings page holding the rings.
const loadDiscounts = () => import("../src/lib/discounts.ts");
const DISCOUNT_NOW = Date.parse("2026-12-10T12:00:00.000Z");
const DISCOUNT_NOW_ISO = new Date(DISCOUNT_NOW).toISOString();
const discountCollections = { pA: ["aaria"], pB: ["aaria"], pC: ["aaria"], pH: [], pa: [], pb: [] };
const discountBuiltIn = { engagement: ["pA", "pB", "pC"], earrings: ["pH"] };
const discountCovers = (items, productId) => items.kind === "products"
  ? items.productIds.includes(productId)
  : items.collections.some(ref => "builtIn" in ref ? (discountBuiltIn[ref.builtIn] ?? []).includes(productId) : (discountCollections[productId] ?? []).includes(ref.id));
const discountRecord = (overrides = {}) => ({
  id: "d1", type: "amount-off-order", method: "code", code: "SAVE10", title: "", value: { kind: "percentage", percent: 10 },
  eligibility: { kind: "all" }, minimum: { kind: "none" }, usageLimit: null, oncePerCustomer: false,
  combinesWith: { product: false, order: false, shipping: false }, startsAt: "2026-12-01T00:00:00.000Z", endsAt: null,
  tags: [], used: 0, createdAt: "2026-12-01T00:00:00.000Z", editedAt: "2026-12-01T00:00:00.000Z", baseCurrency: "USD", ...overrides,
});
const bagLines = (...lines) => lines.map(([productId, unitCents, quantity = 1], index) => ({ key: `line-${index}`, productId, unitCents, quantity }));
const aaria = { kind: "collections", collections: [{ id: "aaria" }] };
const builtIn = slug => ({ kind: "collections", collections: [{ builtIn: slug }] });
const productsList = (...productIds) => ({ kind: "products", productIds });
async function priceWith(discounts, lines, codes = [], extra = {}) {
  const { priceBag } = await loadDiscounts();
  return priceBag({ lines, discounts, codes, customer: null, customerUses: () => 0, now: DISCOUNT_NOW, covers: discountCovers, ...extra });
}
const codeStatus = (price, code) => price.codes.find(item => item.code === code)?.status;
const appliedIds = price => price.applied.map(item => item.id);

test("a discount's fields are checked at their limits, and an automatic discount drops the fields only codes have", async () => {
  const { checkDiscount } = await loadDiscounts();
  const context = {
    id: "new-1", takenCodes: new Set(["TAKEN"]), now: DISCOUNT_NOW_ISO,
    productExists: id => ["pA", "pB", "pH"].includes(id),
    collectionExists: ref => "builtIn" in ref ? ["engagement", "earrings"].includes(ref.builtIn) : ref.id === "aaria",
    customerExists: id => id === "c1",
  };
  const base = { type: "amount-off-products", method: "code", code: "aaria15", value: { kind: "percentage", percent: 15 }, appliesTo: aaria, startsAt: "2026-12-10T10:00:00.000Z", endsAt: null };
  const check = (changes, stored) => checkDiscount({ ...base, ...changes }, stored ? { ...context, stored } : context);
  const fields = (changes, stored) => Object.keys(check(changes, stored).errors ?? {});

  const saved = check({}).discount;
  assert.equal(saved.code, "AARIA15", "a code is stored in capitals");
  assert.deepEqual([saved.id, saved.used, saved.createdAt, saved.editedAt, saved.endsAt], ["new-1", 0, DISCOUNT_NOW_ISO, DISCOUNT_NOW_ISO, null]);
  assert.deepEqual(saved.combinesWith, { product: false, order: false, shipping: false }, "nothing combines unless it is ticked");

  for (const [code, ok] of [["ab", false], ["abc", true], ["A".repeat(40), true], ["A".repeat(41), false], ["BAD CODE", false], ["A%B", false], ["taken", false], ["a-b_c", true]]) {
    assert.deepEqual(fields({ code }), ok ? [] : ["code"], `code ${code}`);
  }
  for (const [percent, ok] of [[0, false], [0.01, true], [12.34, true], [12.345, false], [100, true], [100.01, false], ["10", false]]) {
    assert.deepEqual(fields({ value: { kind: "percentage", percent } }), ok ? [] : ["value"], `percent ${percent}`);
  }
  for (const [amount, ok] of [[0, false], [0.01, true], [1_000_000, true], [1_000_000.01, false], [5.555, false]]) {
    assert.deepEqual(fields({ value: { kind: "fixed", amount, oncePerOrder: false } }), ok ? [] : ["value"], `amount ${amount}`);
  }
  assert.deepEqual(fields({ appliesTo: productsList() }), ["appliesTo"], "at least one product");
  assert.deepEqual(fields({ appliesTo: productsList("pA", "gone") }), ["appliesTo"], "every product must exist");
  assert.deepEqual(fields({ appliesTo: productsList(...Array.from({ length: 101 }, (_, index) => `p${index}`)) }), ["appliesTo"], "100 at most");
  assert.deepEqual(check({ appliesTo: productsList("pA", "pA", "pB") }).discount.appliesTo.productIds, ["pA", "pB"], "each once");
  assert.deepEqual(fields({ appliesTo: { kind: "collections", collections: [{ builtIn: "engagement" }, { id: "aaria" }] } }), []);
  assert.deepEqual(fields({ appliesTo: { kind: "collections", collections: [{ id: "engagement" }] } }), ["appliesTo"], "a built-in page is named by its slug, not as a record");
  for (const [usageLimit, ok] of [[0, false], [1, true], [1_000_000, true], [1_000_001, false], [2.5, false], [null, true]]) {
    assert.deepEqual(fields({ usageLimit }), ok ? [] : ["usageLimit"], `usage limit ${usageLimit}`);
  }
  assert.deepEqual(fields({ eligibility: { kind: "segments", tags: Array.from({ length: 21 }, (_, index) => `tag${index}`) } }), ["eligibility"], "20 segments at most");
  assert.deepEqual(fields({ eligibility: { kind: "segments", tags: ["x".repeat(41)] } }), ["eligibility"], "a segment has 40 characters at most");
  assert.deepEqual(check({ eligibility: { kind: "segments", tags: ["VIP", "vip", " Repeat "] } }).discount.eligibility.tags, ["VIP", "Repeat"]);
  assert.deepEqual(fields({ eligibility: { kind: "customers", customerIds: ["c1", "c9"] } }), ["eligibility"], "every customer must exist");
  assert.deepEqual(fields({ minimum: { kind: "quantity", quantity: 101 } }), ["minimum"]);
  assert.deepEqual(fields({ minimum: { kind: "amount", amount: 500 } }), []);
  assert.deepEqual(fields({ tags: Array.from({ length: 21 }, (_, index) => `t${index}`) }), ["tags"], "20 admin tags at most");
  assert.deepEqual(fields({ endsAt: "2026-12-10T10:00:00.000Z" }), ["endsAt"], "the end must be after the start");
  assert.deepEqual(fields({ endsAt: "2026-12-10T10:01:00.000Z" }), []);
  assert.deepEqual(fields({ startsAt: "not a date" }), ["startsAt"]);

  const bxgy = { type: "buy-x-get-y", buys: { requirement: "quantity", quantity: 1, items: builtIn("engagement") }, gets: { quantity: 1, items: builtIn("earrings"), maxUsesPerOrder: null, value: { kind: "free" } } };
  assert.deepEqual(fields(bxgy), []);
  assert.deepEqual(fields({ ...bxgy, buys: { ...bxgy.buys, quantity: 0 } }), ["buysQuantity"]);
  assert.deepEqual(fields({ ...bxgy, buys: { requirement: "amount", amount: 0, items: aaria } }), ["buysAmount"]);
  assert.deepEqual(fields({ ...bxgy, gets: { ...bxgy.gets, quantity: 101 } }), ["getsQuantity"]);
  assert.deepEqual(fields({ ...bxgy, gets: { ...bxgy.gets, maxUsesPerOrder: 0 } }), ["maxUsesPerOrder"]);
  assert.deepEqual(fields({ ...bxgy, gets: { ...bxgy.gets, value: { kind: "percentage", percent: 101 } } }), ["getsValue"]);
  assert.equal(check({ ...bxgy, minimum: { kind: "amount", amount: 50 } }).discount.minimum.kind, "none", "buy X get Y has no minimum");

  const automatic = check({ type: "amount-off-order", method: "automatic", title: "  Winter   sale ", code: "IGNORED", appliesTo: undefined, usageLimit: 5, oncePerCustomer: true }).discount;
  assert.deepEqual([automatic.code, automatic.title, automatic.usageLimit, automatic.oncePerCustomer], ["", "Winter sale", null, false], "an automatic discount has a title and no usage fields");
  assert.deepEqual(fields({ method: "automatic", title: "" }), ["title"]);
  assert.deepEqual(fields({ method: "automatic", title: "x".repeat(81) }), ["title"]);
  assert.equal(check({ type: "free-shipping", value: { kind: "percentage", percent: 10 } }).discount.value, undefined, "free shipping has no value");

  // An edit: the type and the method are fixed, and used and createdAt come from the stored record.
  const stored = { ...saved, id: "d7", code: "OLD CODE!", used: 34, createdAt: "2026-01-01T00:00:00.000Z" };
  assert.deepEqual(fields({ type: "amount-off-order" }, stored), ["type"]);
  assert.deepEqual(fields({ method: "automatic", title: "x" }, stored), ["method"]);
  const edited = check({ code: "old code!", used: 999, createdAt: "2030-01-01T00:00:00.000Z" }, stored).discount;
  assert.deepEqual([edited.code, edited.used, edited.createdAt], ["OLD CODE!", 34, "2026-01-01T00:00:00.000Z"], "an old code keeps its characters, and used is never taken from the request");
  assert.deepEqual(fields({ code: "NEW CODE!" }, stored), ["code"], "a changed code follows the new rules");
});

test("a discount is Scheduled before its start, Active from it, and Expired from its end", async () => {
  const { discountStatus, discountEndDay } = await loadDiscounts();
  const record = { startsAt: "2026-12-10T12:00:00.000Z", endsAt: "2026-12-11T00:00:00.000Z" };
  assert.equal(discountStatus(record, Date.parse(record.startsAt) - 1), "scheduled");
  assert.equal(discountStatus(record, Date.parse(record.startsAt)), "active");
  assert.equal(discountStatus(record, Date.parse(record.endsAt) - 1), "active");
  assert.equal(discountStatus(record, Date.parse(record.endsAt)), "expired");
  assert.equal(discountStatus({ ...record, endsAt: null }, Date.parse("2099-01-01")), "active", "no end date never expires");
  assert.equal(discountEndDay("2027-01-01T00:00:00.000Z"), "2026-12-31", "the last day is the day before a midnight end");
  assert.equal(discountEndDay("2026-12-31T18:29:00.000Z"), "2026-12-31");
  assert.equal(discountEndDay(null), null);
});

test("discounts from before this change are moved once, and run through the date they showed", async () => {
  const { isLegacyDiscount, migrateLegacyDiscount } = await loadDiscounts();
  const context = { now: DISCOUNT_NOW_ISO, products: [{ id: "prod-1", slug: "aaria-pear-poise" }], collections: [{ id: "aaria", slug: "aaria" }, { id: "ready-to-ship", slug: "ready-to-ship" }], isBuiltInSlug: slug => slug === "ready-to-ship" || slug === "engagement" };
  const old = { id: "disc-1", code: "GEMOIRE-10", type: "percentage", value: 10, scope: "sitewide", expiresAt: "2026-12-31", usageCount: 34, usageCap: 100, status: "active" };
  const moved = migrateLegacyDiscount(old, context);
  assert.deepEqual(
    { type: moved.type, method: moved.method, code: moved.code, value: moved.value, used: moved.used, usageLimit: moved.usageLimit, endsAt: moved.endsAt, startsAt: moved.startsAt, eligibility: moved.eligibility, minimum: moved.minimum, oncePerCustomer: moved.oncePerCustomer, combinesWith: moved.combinesWith, tags: moved.tags },
    { type: "amount-off-order", method: "code", code: "GEMOIRE-10", value: { kind: "percentage", percent: 10 }, used: 34, usageLimit: 100, endsAt: "2027-01-01T00:00:00.000Z", startsAt: DISCOUNT_NOW_ISO, eligibility: { kind: "all" }, minimum: { kind: "none" }, oncePerCustomer: false, combinesWith: { product: false, order: false, shipping: false }, tags: [] },
  );
  const shipping = migrateLegacyDiscount({ ...old, id: "disc-2", code: "SHIPWITHCARE", type: "shipping", value: 0, expiresAt: "2027-01-31", usageCount: 18, usageCap: 50 }, context);
  assert.deepEqual([shipping.type, shipping.value, shipping.used, shipping.usageLimit, shipping.endsAt], ["free-shipping", undefined, 18, 50, "2027-02-01T00:00:00.000Z"]);
  const fixedProduct = migrateLegacyDiscount({ ...old, type: "fixed", value: 50, scope: "product", scopeId: "aaria-pear-poise" }, context);
  assert.deepEqual([fixedProduct.type, fixedProduct.value, fixedProduct.appliesTo], ["amount-off-products", { kind: "fixed", amount: 50, oncePerOrder: true }, productsList("prod-1")], "a slug becomes the product's id, and a fixed amount stays once per order");
  assert.deepEqual(migrateLegacyDiscount({ ...old, scope: "category", scopeId: "ready-to-ship" }, context).appliesTo, builtIn("ready-to-ship"), "the built-in page's own record becomes the page");
  assert.deepEqual(migrateLegacyDiscount({ ...old, scope: "category", scopeId: "aaria" }, context).appliesTo, aaria);
  assert.equal(migrateLegacyDiscount({ ...old, status: "expired" }, context).endsAt, DISCOUNT_NOW_ISO, "a stored expired code ends at the move");
  assert.equal(migrateLegacyDiscount({ ...old, status: "scheduled" }, context).endsAt, DISCOUNT_NOW_ISO, "so does one stored as scheduled, which checkout refused");
  assert.equal(isLegacyDiscount(old), true);
  assert.equal(isLegacyDiscount(moved), false, "a record in the new shape is left alone");
});

test("amount off products: a percentage per line, a fixed amount per piece or once per order to the cent, and a minimum on covered lines only", async () => {
  const { percentOf, shareByTotals, quoteInUsd } = await loadDiscounts();
  assert.deepEqual([percentOf(10, 15), percentOf(10, 5), percentOf(30, 5), percentOf(29, 5), percentOf(246914, 15)], [2, 1, 2, 1, 37037], "rounded half up");
  assert.deepEqual(shareByTotals(1, [1, 1]), [1, 0], "a tie goes to the earlier line");
  assert.deepEqual(shareByTotals(5, [1, 1, 1]), [2, 2, 1]);
  const lines = bagLines(["pA", 200000], ["pB", 123457, 2], ["pH", 339900]);
  const percent = await priceWith([discountRecord({ type: "amount-off-products", value: { kind: "percentage", percent: 15 }, appliesTo: aaria })], lines, ["save10"]);
  assert.deepEqual(percent.lines.map(line => line.discount), [30000, 37037, 0]);
  assert.equal(percent.discountTotal, 67037);
  const each = await priceWith([discountRecord({ type: "amount-off-products", value: { kind: "fixed", amount: 1500, oncePerOrder: false }, appliesTo: aaria })], lines, ["SAVE10"]);
  assert.deepEqual(each.lines.map(line => line.discount), [150000, 246914, 0], "never more than a piece's price");
  // The cap counts when discounts are weighed against each other: $1,500 off each of two $1,234.57 pieces is $2,469.14,
  // less than $2,500 off the order.
  const eachOnB = discountRecord({ id: "each", code: "EACH", type: "amount-off-products", value: { kind: "fixed", amount: 1500, oncePerOrder: false }, appliesTo: productsList("pB") });
  const flat2500 = discountRecord({ id: "flat", code: "FLAT", value: { kind: "fixed", amount: 2500, oncePerOrder: true } });
  assert.deepEqual(appliedIds(await priceWith([eachOnB, flat2500], lines, ["EACH", "FLAT"])), ["flat"]);
  const once = await priceWith([discountRecord({ type: "amount-off-products", value: { kind: "fixed", amount: 100, oncePerOrder: true }, appliesTo: aaria })], lines, ["SAVE10"]);
  assert.deepEqual(once.lines.map(line => line.discount), [4475, 5525, 0], "$100 shared by the covered lines' totals, adding up exactly");
  const minimum = await priceWith([discountRecord({ type: "amount-off-products", value: { kind: "percentage", percent: 15 }, appliesTo: aaria, minimum: { kind: "amount", amount: 5000 } })], lines, ["SAVE10"]);
  assert.deepEqual(minimum.codes, [{ code: "SAVE10", status: "minimum", missingCents: 53086 }], "only the Aaria lines count towards the minimum, though the bag is over $5,000");
  assert.deepEqual(quoteInUsd(minimum).codes, [{ code: "SAVE10", status: "minimum", missingAmount: 530.86 }]);
  const pieces = await priceWith([discountRecord({ type: "amount-off-products", value: { kind: "percentage", percent: 15 }, appliesTo: aaria, minimum: { kind: "quantity", quantity: 4 } })], lines, ["SAVE10"]);
  assert.deepEqual(pieces.codes, [{ code: "SAVE10", status: "minimum", missingPieces: 1 }]);
});

test("amount off order is worked out on the subtotal less the product discounts, and order discounts share one base", async () => {
  const lines = bagLines(["pA", 200000], ["pH", 339900]);
  const product = discountRecord({ id: "p15", code: "AARIA15", type: "amount-off-products", value: { kind: "percentage", percent: 15 }, appliesTo: aaria, combinesWith: { product: false, order: true, shipping: false } });
  const order = discountRecord({ id: "o10", code: "TEN", combinesWith: { product: true, order: false, shipping: false } });
  const both = await priceWith([product, order], lines, ["TEN", "AARIA15"]);
  assert.deepEqual(both.applied.map(item => [item.id, item.amount]), [["o10", 50990], ["p15", 30000]], "10% of $5,099 after $300 off the ring");
  assert.deepEqual([both.subtotal, both.discountTotal, both.total], [539900, 80990, 458910]);
  const ten = discountRecord({ id: "o10", code: "TEN", combinesWith: { product: false, order: true, shipping: false } });
  const flat = discountRecord({ id: "o200", code: "FLAT", value: { kind: "fixed", amount: 200, oncePerOrder: true }, combinesWith: { product: false, order: true, shipping: false } });
  assert.equal((await priceWith([ten, flat], lines, ["TEN", "FLAT"])).discountTotal, 53990 + 20000, "each on the same base");
  const big = discountRecord({ id: "o90", code: "NINETY", value: { kind: "percentage", percent: 90 }, combinesWith: { product: false, order: true, shipping: false } });
  const half = discountRecord({ id: "o50", code: "HALF", value: { kind: "percentage", percent: 50 }, combinesWith: { product: false, order: true, shipping: false } });
  const capped = await priceWith([big, half], lines, ["HALF", "NINETY"]);
  assert.deepEqual(capped.applied.map(item => [item.id, item.amount]), [["o90", 485910], ["o50", 53990]], "the one kept last gives way");
  assert.deepEqual([capped.discountTotal, capped.total], [539900, 0], "never below 0");
});

test("buy X get Y discounts the cheapest pieces it gets, takes pieces only one side holds first, and stops at its limits", async () => {
  const { buyXGetYAmounts } = await loadDiscounts();
  const bxgy = (buys, gets) => ({ buys, gets: { maxUsesPerOrder: null, value: { kind: "free" }, quantity: 1, ...gets } });
  const amounts = (discount, lines) => buyXGetYAmounts(discount, lines, discountCovers);
  const sameSet = bxgy({ requirement: "quantity", quantity: 1, items: aaria }, { items: aaria });
  assert.deepEqual(amounts(sameSet, bagLines(["pA", 200000], ["pB", 100000])), { lineAmounts: [0, 100000], uses: 1 }, "buy 1 get 1: the cheaper piece is free");
  assert.deepEqual(amounts(sameSet, bagLines(["pA", 200000], ["pB", 100000, 2])), { lineAmounts: [0, 100000], uses: 1 }, "the third piece has nothing left to be bought with");
  assert.deepEqual(amounts(sameSet, bagLines(["pA", 200000, 2], ["pB", 100000, 2])), { lineAmounts: [0, 200000], uses: 2 });
  const half = { ...sameSet, gets: { ...sameSet.gets, value: { kind: "percentage", percent: 50 } } };
  assert.deepEqual(amounts(half, bagLines(["pA", 200000], ["pB", 100000], ["pC", 50001])).lineAmounts, [0, 0, 25001], "50% of the cheapest, rounded half up");
  const ringAndHoops = bxgy({ requirement: "quantity", quantity: 1, items: builtIn("engagement") }, { items: builtIn("earrings"), value: { kind: "percentage", percent: 50 } });
  const ringsAndHoops = bagLines(["pA", 200000, 2], ["pH", 339900, 2]);
  assert.deepEqual(amounts(ringAndHoops, ringsAndHoops), { lineAmounts: [0, 339900], uses: 2 });
  assert.deepEqual(amounts({ ...ringAndHoops, gets: { ...ringAndHoops.gets, maxUsesPerOrder: 1 } }, ringsAndHoops), { lineAmounts: [0, 169950], uses: 1 }, "at most 1 use per order");
  // B inside Y, and Y inside B: taking a shared piece first would miss the one use there is.
  assert.deepEqual(amounts(bxgy({ requirement: "quantity", quantity: 1, items: productsList("pa") }, { items: productsList("pa", "pb") }), bagLines(["pa", 3000], ["pb", 5000])), { lineAmounts: [0, 5000], uses: 1 });
  assert.deepEqual(amounts(bxgy({ requirement: "quantity", quantity: 1, items: productsList("pa", "pb") }, { items: productsList("pb") }), bagLines(["pb", 5000], ["pa", 3000])), { lineAmounts: [5000, 0], uses: 1 });
  assert.deepEqual(amounts(bxgy({ requirement: "quantity", quantity: 1, items: productsList("pa", "pb") }, { items: productsList("pb") }), bagLines(["pa", 3000, 2], ["pb", 5000, 2])), { lineAmounts: [0, 10000], uses: 2 }, "the dearer pb is not spent as a buy while a cheaper pa can be");
  const spend = bxgy({ requirement: "amount", amount: 2500, items: aaria }, { items: builtIn("earrings") });
  assert.deepEqual(amounts(spend, bagLines(["pA", 200000], ["pB", 100000], ["pH", 339900])), { lineAmounts: [0, 0, 339900], uses: 1 }, "$3,000 of Aaria reaches the $2,500");
  assert.deepEqual(amounts(spend, bagLines(["pA", 200000], ["pH", 339900])).uses, 0, "$2,000 does not");
  const each = bxgy({ requirement: "quantity", quantity: 1, items: aaria }, { items: builtIn("earrings"), value: { kind: "amount-off-each", amount: 5000 } });
  assert.deepEqual(amounts(each, bagLines(["pA", 200000], ["pH", 339900])).lineAmounts, [0, 339900], "never more than the piece");
  assert.deepEqual(amounts({ ...each, gets: { ...each.gets, quantity: 2 } }, bagLines(["pA", 200000], ["pH", 339900])).uses, 0, "too few pieces to get");
  const price = await priceWith([discountRecord({ type: "buy-x-get-y", method: "automatic", code: "", title: "Ring and hoops", value: undefined, ...ringAndHoops })], bagLines(["pA", 200000]));
  assert.deepEqual([price.applied, price.codes], [[], []], "an automatic discount the bag does not qualify for is left out without a word");
});

test("discounts that can't be combined: the one that saves more is kept, codes first on a tie, one product discount per line", async () => {
  const { canCombine } = await loadDiscounts();
  const ofKind = (type, combinesWith) => ({ type, combinesWith: { product: false, order: false, shipping: false, ...combinesWith } });
  assert.equal(canCombine(ofKind("amount-off-products", { order: true }), ofKind("amount-off-order", { product: true })), true);
  assert.equal(canCombine(ofKind("amount-off-products", { order: true }), ofKind("amount-off-order", {})), false, "both sides must allow it");
  assert.equal(canCombine(ofKind("amount-off-order", { product: true }), ofKind("amount-off-products", {})), false);
  assert.equal(canCombine(ofKind("buy-x-get-y", { product: true }), ofKind("amount-off-products", { product: true })), true, "two product discounts both tick product");
  const lines = bagLines(["pA", 200000], ["pH", 339900]);
  const ten = discountRecord({ id: "o10", code: "TEN" });
  const flat = discountRecord({ id: "o1000", code: "FLAT", value: { kind: "fixed", amount: 1000, oncePerOrder: true } });
  for (const codes of [["TEN", "FLAT"], ["FLAT", "TEN"]]) {
    const price = await priceWith([ten, flat], lines, codes);
    assert.deepEqual(appliedIds(price), ["o1000"], "$1,000 saves more than 10% of $5,399");
    assert.deepEqual(price.codes.find(item => item.code === "TEN"), { code: "TEN", status: "combination", against: "FLAT" });
  }
  const a = discountRecord({ id: "a", code: "A1", value: { kind: "fixed", amount: 100, oncePerOrder: true } });
  const b = discountRecord({ id: "b", code: "A2", value: { kind: "fixed", amount: 100, oncePerOrder: true } });
  assert.deepEqual(appliedIds(await priceWith([a, b], lines, ["A2", "A1"])), ["b"], "a tie keeps the code added first");
  const autoFirst = discountRecord({ id: "auto1", method: "automatic", code: "", title: "Early", value: { kind: "fixed", amount: 100, oncePerOrder: true }, startsAt: "2026-11-01T00:00:00.000Z" });
  const autoLater = discountRecord({ id: "auto0", method: "automatic", code: "", title: "Later", value: { kind: "fixed", amount: 100, oncePerOrder: true }, startsAt: "2026-12-01T00:00:00.000Z" });
  assert.deepEqual(appliedIds(await priceWith([autoLater, autoFirst, a], lines, ["A1"])), ["a"], "a code before an automatic discount on a tie");
  assert.deepEqual(appliedIds(await priceWith([autoLater, autoFirst], lines)), ["auto1"], "automatic discounts by their start");
  // One product discount per line: the line takes the one that gives it the most.
  const aariaTen = discountRecord({ id: "aaria10", code: "AARIA10", type: "amount-off-products", appliesTo: aaria, combinesWith: { product: true, order: false, shipping: false } });
  const ringTwenty = discountRecord({ id: "ring20", code: "RING20", type: "amount-off-products", value: { kind: "percentage", percent: 20 }, appliesTo: productsList("pA"), combinesWith: { product: true, order: true, shipping: false } });
  const perLine = await priceWith([aariaTen, ringTwenty], bagLines(["pA", 200000], ["pB", 100000]), ["AARIA10", "RING20"]);
  assert.deepEqual(perLine.lines.map(line => line.discounts.map(item => [item.id, item.amount])), [[["ring20", 40000]], [["aaria10", 10000]]]);
  // A kept discount that ends up giving nothing is dropped, and the choice is made again without it.
  const ringTen = discountRecord({ id: "ring10", code: "RING10", type: "amount-off-products", appliesTo: productsList("pA"), combinesWith: { product: true, order: false, shipping: false } });
  const fifty = discountRecord({ id: "o50", code: "FIFTY", value: { kind: "fixed", amount: 50, oncePerOrder: true }, combinesWith: { product: true, order: false, shipping: false } });
  const rerun = await priceWith([ringTwenty, ringTen, fifty], bagLines(["pA", 200000]), ["RING20", "RING10", "FIFTY"]);
  assert.deepEqual(rerun.applied.map(item => [item.id, item.amount]), [["ring20", 40000], ["o50", 5000]], "RING10 no longer blocks FIFTY once it is dropped");
  assert.deepEqual([codeStatus(rerun, "RING10"), codeStatus(rerun, "FIFTY")], ["no-effect", "applied"]);
  // Free shipping saves nothing in money: it is kept beside a money discount it combines with, and loses to one it does not.
  const ship = discountRecord({ id: "ship", code: "SHIP", type: "free-shipping", value: undefined, combinesWith: { product: false, order: true, shipping: false } });
  const tenShip = discountRecord({ id: "o10", code: "TEN", combinesWith: { product: false, order: false, shipping: true } });
  const together = await priceWith([ship, tenShip], lines, ["SHIP", "TEN"]);
  assert.deepEqual([appliedIds(together), together.freeShipping], [["o10", "ship"], true]);
  const apart = await priceWith([ship, ten], lines, ["SHIP", "TEN"]);
  assert.deepEqual([appliedIds(apart), apart.freeShipping, codeStatus(apart, "SHIP")], [["o10"], false, "combination"]);
});

test("every code that is not applied says why, and the sentence is written in the shopper's currency", async () => {
  const { codeReasonText, quoteInUsd } = await loadDiscounts();
  const lines = bagLines(["pA", 200000], ["pH", 339900]);
  const reason = async (discount, extra = {}) => codeStatus(await priceWith([discount], lines, [discount.code], extra), discount.code);
  assert.equal(codeStatus(await priceWith([], lines, ["nope"]), "NOPE"), "unknown");
  assert.equal(await reason(discountRecord({ code: "LATER", startsAt: "2026-12-12T00:00:00.000Z" })), "scheduled");
  assert.equal(await reason(discountRecord({ code: "OVER", endsAt: DISCOUNT_NOW_ISO })), "expired");
  assert.equal(await reason(discountRecord({ code: "FULL", usageLimit: 5, used: 5 })), "used-up");
  assert.equal(await reason(discountRecord({ code: "FULL", usageLimit: 5, used: 4 })), "applied");
  assert.equal(await reason(discountRecord({ code: "OTHER", type: "amount-off-products", appliesTo: productsList("pZ") })), "items");
  assert.equal(await reason(discountRecord({ code: "VIP", eligibility: { kind: "segments", tags: ["VIP"] } })), "email-needed");
  const many = ["a1x", "A1X", " a1x ", "B2X", "C3X", "D4X", "E5X", "F6X"];
  const price = await priceWith([], lines, many);
  assert.deepEqual(price.codes.map(item => [item.code, item.status]), [["A1X", "unknown"], ["B2X", "unknown"], ["C3X", "unknown"], ["D4X", "unknown"], ["E5X", "unknown"], ["F6X", "too-many"]], "a code sent twice counts once, and a sixth is refused");
  const words = code => codeReasonText(code, usd => `£${usd.toFixed(2)}`, () => "Dec 12");
  assert.deepEqual([
    words({ status: "unknown" }), words({ status: "scheduled", startsAt: "2026-12-12T00:00:00.000Z" }), words({ status: "expired" }), words({ status: "used-up" }),
    words({ status: "items" }), words(quoteInUsd({ ...price, codes: [{ code: "X", status: "minimum", missingCents: 53086 }] }).codes[0]), words({ status: "minimum", missingPieces: 1 }),
    words({ status: "email-needed" }), words({ status: "customer" }), words({ status: "used-by-customer" }), words({ status: "combination", against: "Ring and hoops" }),
    words({ status: "no-effect" }), words({ status: "too-many" }), words({ status: "applied" }),
  ], [
    "Enter a valid discount code.", "This code starts on Dec 12.", "This code has expired.", "This code has reached its usage limit.",
    "This code isn't valid for the pieces in your bag.", "Add £530.86 more to use this code.", "Add 1 more piece to use this code.",
    "We'll check this code against your email at checkout.", "This code isn't available for this email address.", "You've already used this code.", "Can't be combined with Ring and hoops, which saves you more.",
    "Another discount already gives more on these pieces.", "You can use up to 5 codes in one order.", "",
  ]);
});

test("a code for some customers is checked against the email, segments are tags, and one use per customer counts old orders too", async () => {
  const { ordersUsing } = await loadDiscounts();
  const lines = bagLines(["pA", 200000]);
  const vip = discountRecord({ code: "VIP", eligibility: { kind: "segments", tags: ["vip"] } });
  const status = async (discount, customer, uses = 0) => codeStatus(await priceWith([discount], lines, [discount.code], { customer, customerUses: () => uses }), discount.code);
  assert.equal(await status(vip, { email: "maya@example.com", id: "c1", tags: ["VIP"] }), "applied", "a tag is read without regard to case");
  assert.equal(await status(vip, { email: "maya@example.com", id: "c1", tags: ["Repeat"] }), "customer");
  assert.equal(await status(vip, { email: "new@example.com", tags: [] }), "customer", "an email with no customer record gets the same answer");
  const chosen = discountRecord({ code: "CHOSEN", eligibility: { kind: "customers", customerIds: ["c1"] } });
  assert.equal(await status(chosen, { email: "maya@example.com", id: "c1", tags: [] }), "applied");
  assert.equal(await status(chosen, { email: "zoe@example.com", id: "c2", tags: [] }), "customer");
  const once = discountRecord({ code: "ONCE", oncePerCustomer: true });
  assert.equal(await status(once, null, 1), "applied", "without an email it is checked at checkout");
  assert.equal(await status(once, { email: "maya@example.com", id: "c1", tags: [] }, 1), "used-by-customer");
  const automatic = discountRecord({ method: "automatic", code: "", title: "VIP evening", eligibility: { kind: "segments", tags: ["VIP"] } });
  assert.deepEqual(appliedIds(await priceWith([automatic], lines)), [], "an automatic discount for some customers waits for the email");
  assert.deepEqual(appliedIds(await priceWith([automatic], lines, [], { customer: { email: "maya@example.com", id: "c1", tags: ["VIP"] } })), ["d1"]);
  const orders = [{ discounts: [{ id: "d1" }] }, { discountCode: "save10" }, { discounts: [] }, { discountCode: "OTHER" }];
  assert.equal(ordersUsing(discountRecord(), orders), 2, "its id on a new order, or its code on an order from before");
});

test("the summary column, the list line and the combinations card describe each discount in words", async () => {
  const d = await loadDiscounts();
  const formatDate = iso => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const twoCollections = { kind: "collections", collections: [{ id: "aaria" }, { builtIn: "engagement" }] };
  assert.deepEqual(d.discountDetails(discountRecord({ type: "amount-off-products", appliesTo: twoCollections, startsAt: DISCOUNT_NOW_ISO }), DISCOUNT_NOW_ISO, formatDate),
    ["10% off 2 collections", "All customers", "No minimum purchase requirement", "No usage limits", "Can't combine with other discounts", "Active from today"]);
  assert.deepEqual(d.discountValueLines(discountRecord({ type: "amount-off-products", value: { kind: "fixed", amount: 25, oncePerOrder: false }, appliesTo: productsList("pA", "pB", "pC") })), ["$25.00 off each item in 3 products"]);
  assert.deepEqual(d.discountValueLines(discountRecord({ type: "amount-off-products", value: { kind: "fixed", amount: 25, oncePerOrder: true }, appliesTo: aaria })), ["$25.00 off once per order on 1 collection"]);
  assert.deepEqual(d.discountDetails(discountRecord({ minimum: { kind: "amount", amount: 500 }, usageLimit: 100, oncePerCustomer: true, combinesWith: { product: true, order: false, shipping: true }, startsAt: "2026-12-08T10:00:00.000Z", endsAt: "2026-12-31T10:00:00.000Z" }), DISCOUNT_NOW_ISO, formatDate),
    ["10% off entire order", "All customers", "Minimum purchase of $500.00", "Limit of 100 uses, one per customer", "Combines with product and shipping discounts", "Active from Dec 8 until Dec 31"]);
  const bxgy = discountRecord({ type: "buy-x-get-y", method: "automatic", code: "", title: "Pair", value: undefined, eligibility: { kind: "segments", tags: ["VIP", "Repeat"] }, buys: { requirement: "quantity", quantity: 2, items: aaria }, gets: { quantity: 1, items: productsList("pH", "pB"), maxUsesPerOrder: 1, value: { kind: "free" } } });
  assert.deepEqual(d.discountDetails(bxgy, DISCOUNT_NOW_ISO, formatDate), ["Buy 2 items from 1 collection", "Get 1 item free from 2 products", "Up to 1 use per order", "For 2 customer segments", "Can't combine with other discounts", "Active from Dec 1"], "no minimum and no uses on an automatic buy X get Y");
  assert.deepEqual(d.discountValueLines(discountRecord({ type: "free-shipping", value: undefined })), ["Free shipping"]);
  assert.equal(d.eligibilityText({ kind: "customers", customerIds: ["c1", "c2", "c3"] }), "For 3 customers");
  assert.equal(d.usesText({ usageLimit: null, oncePerCustomer: true }), "One use per customer");
  assert.equal(d.combinationsSentence({ product: false, order: false, shipping: false }), "This discount won't combine with other product, order, or shipping discounts in the customer's cart.");
  assert.equal(d.combinationsSentence({ product: false, order: true, shipping: true }), "This discount can be combined with order discounts and shipping discounts.");
  assert.deepEqual([d.combinationsColumn({ product: true, order: false, shipping: true }), d.combinationsColumn({ product: false, order: false, shipping: false })], ["Product, shipping", "Doesn't combine"]);
  const others = [discountRecord({ id: "x", combinesWith: { product: true, order: false, shipping: false } }), discountRecord({ id: "y", combinesWith: { product: false, order: false, shipping: false } }), discountRecord({ id: "self", combinesWith: { product: true, order: false, shipping: false } })];
  assert.equal(d.combiningCountText("product", "order", others, "self"), "1 order discount combines with product discounts.", "it counts other order discounts that tick product");
  assert.equal(d.combiningCountText("product", "shipping", others, "self"), "No shipping discounts combine with product discounts.");
  assert.equal(d.discountListSummary(discountRecord({ minimum: { kind: "amount", amount: 500 } })), "10% off entire order · Minimum purchase of $500.00");
  const code = d.randomDiscountCode(Uint8Array.from({ length: 12 }, (_, index) => index + 32));
  assert.equal(code, "ABCDEFGHJKLM", "12 characters, a byte read modulo 32");
  assert.match(d.randomDiscountCode(crypto.getRandomValues(new Uint8Array(12))), /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/);
});

test("discounts change only through their own routes, the old records are moved on every open, and the bag is never told another code", () => {
  const store = read("src/lib/discount-store.ts");
  const adminRoute = read("src/app/api/admin/[resource]/route.ts");
  // The generic admin route and the repository's generic writes refuse discounts: only the discount store writes them.
  assert.equal(adminRoute.match(/if \(resource === "discounts"\) return NextResponse\.json\(\{ error: DISCOUNTS_ELSEWHERE \}, \{ status: 400 \}\);/g)?.length, 2, "POST and DELETE");
  assert.equal(repository.match(/if \(kind === "discounts"\) throw new Error\(DISCOUNTS_ELSEWHERE\);/g)?.length, 2, "upsert and remove");
  for (const file of ["src/app/api/admin/discounts/route.ts", "src/app/api/admin/discounts/[id]/route.ts"]) {
    const route = read(file);
    for (const method of ["GET", "POST"]) {
      const handler = route.slice(route.indexOf(`export async function ${method}(`));
      assert.ok(handler.indexOf("getAdminSession()") > 0 && (handler.indexOf("request.json()") < 0 || handler.indexOf("getAdminSession()") < handler.indexOf("request.json()")), `${file} ${method} answers 401 before it reads a body`);
    }
  }
  // A save from a stale page changes nothing, and `used` is only ever counted up by checkout.
  assert.match(store, /if \(seenEditedAt !== stored\.editedAt\) return \{ status: 409, error: STALE_DISCOUNT, discount: stored \};\s+const \{ status: _status, \.\.\.record \} = stored;\s+const check = checkDiscount/);
  assert.equal(store.match(/used: stored\.used \+ 1/g)?.length, 1, "recordDiscountUse is the one place `used` changes");
  // Records from before this change are moved when the database opens, and on every later call of a running server.
  assert.match(repository, /ensureInventory\(global\.__gemoireDb\);\s+ensureDiscounts\(global\.__gemoireDb\);/);
  assert.match(repository, /ensureInventory\(db\);\s+ensureDiscounts\(db\);/);
  // The quote is a POST that answers for the codes it was sent: there is no list of codes for a shopper to read.
  const quote = read("src/app/api/discounts/quote/route.ts");
  assert.doesNotMatch(quote, /export (?:async )?function (?:GET|PUT|PATCH|DELETE)\b/);
  assert.match(read("src/lib/discounts.ts"), /const discount = input\.discounts\.find\(item => item\.method === "code" && item\.code\.toUpperCase\(\) === code\);/, "a code is only looked up by what the shopper typed");
  assert.ok(!existsSync(resolve(root, "src/app/api/discounts/validate/route.ts")), "the one-code route is gone");
});

test("welcome offer settings are cleaned before they are saved, and a database from before the feature reads as the defaults", async () => {
  const { WELCOME_OFFER_DEFAULTS, normalizeWelcomeOffer } = await import("../src/lib/welcome-offer.ts");
  assert.deepEqual(WELCOME_OFFER_DEFAULTS, { enabled: false, discountId: "", heading: "A little something for your first piece", text: "Scratch the card to reveal your welcome offer.", delaySeconds: 40, exitIntent: true, askPhone: true, showAgainDays: 5 }, "it starts switched off, with no code chosen");
  assert.deepEqual(normalizeWelcomeOffer(undefined, WELCOME_OFFER_DEFAULTS), WELCOME_OFFER_DEFAULTS, "a missing key reads as the defaults");
  assert.deepEqual(normalizeWelcomeOffer({}, WELCOME_OFFER_DEFAULTS), WELCOME_OFFER_DEFAULTS);
  const clean = input => normalizeWelcomeOffer(input, WELCOME_OFFER_DEFAULTS);
  assert.equal(clean({ delaySeconds: 4 }).delaySeconds, 5);
  assert.equal(clean({ delaySeconds: 601 }).delaySeconds, 600);
  assert.equal(clean({ delaySeconds: 12.6 }).delaySeconds, 13, "a whole number of seconds");
  assert.equal(clean({ showAgainDays: 0 }).showAgainDays, 1);
  assert.equal(clean({ showAgainDays: 91 }).showAgainDays, 90);
  assert.equal(clean({ heading: "h".repeat(61) }).heading, "h".repeat(60));
  assert.equal(clean({ text: "t".repeat(141) }).text.length, 140);
  assert.equal(clean({ text: "   " }).text, WELCOME_OFFER_DEFAULTS.text, "an empty text becomes the default");
  assert.equal(clean({ heading: "" }).heading, WELCOME_OFFER_DEFAULTS.heading);
  assert.equal(clean({ heading: "  Welcome\n to   GEMOIRE " }).heading, "Welcome to GEMOIRE", "one line of plain text");
  const current = { ...WELCOME_OFFER_DEFAULTS, enabled: true, discountId: "discount-1", heading: "Mine", delaySeconds: 20, askPhone: false };
  assert.deepEqual(normalizeWelcomeOffer({ enabled: "yes", discountId: 7, heading: null, delaySeconds: "30", askPhone: 0, showAgainDays: Number.NaN }, current), current, "a wrong type keeps the current value");
  assert.deepEqual(Object.keys(normalizeWelcomeOffer({ code: "LEAK", extra: 1 }, current)).sort(), Object.keys(WELCOME_OFFER_DEFAULTS).sort(), "nothing but the eight settings is saved");

  assert.match(repository, /welcomeOffer: WELCOME_OFFER_DEFAULTS/, "the seed has the defaults");
  assert.match(repository, /welcomeOffer: normalizeWelcomeOffer\(stored\.welcomeOffer, settingsSeed\.welcomeOffer\)/, "settings saved before this feature have no welcomeOffer key");
  assert.match(types, /welcomeOffer: WelcomeOfferSettings;/);
});

test("the welcome offer is live only with a code that checkout would accept, and says why when it is not", async () => {
  const { WELCOME_OFFER_DEFAULTS, canBeWelcomeOffer, discountIsUsable, discountProblem, offerText, welcomeOfferConfig, welcomeOfferState, welcomePrize } = await import("../src/lib/welcome-offer.ts");
  const now = Date.parse("2026-12-04T10:00:00Z");
  const code = { id: "discount-1", type: "amount-off-order", method: "code", code: "WELCOME10", title: "", value: { kind: "percentage", percent: 10 }, eligibility: { kind: "all" }, minimum: { kind: "none" }, usageLimit: 100, oncePerCustomer: false, combinesWith: { product: false, order: false, shipping: false }, startsAt: "2026-12-01T00:00:00.000Z", endsAt: "2028-01-01T00:00:00.000Z", tags: [], used: 3, createdAt: "2026-12-01T00:00:00.000Z", editedAt: "2026-12-01T00:00:00.000Z", baseCurrency: "USD" };
  assert.equal(discountIsUsable(code, now), true, "active and in date");
  assert.equal(discountProblem({ ...code, startsAt: "2026-12-05T00:00:00.000Z" }, now), "scheduled");
  assert.equal(discountProblem({ ...code, endsAt: "2026-12-04T00:00:00.000Z" }, now), "expired", "it ended at midnight");
  assert.equal(discountProblem({ ...code, used: 100 }, now), "used-up", "used === usageLimit");
  assert.equal(discountProblem({ ...code, usageLimit: null, used: 5000 }, now), null, "no usage limit");
  // The end is the moment checkout stops taking the code: both read the dates with discountStatus.
  assert.equal(discountIsUsable({ ...code, endsAt: "2026-12-04T10:00:00.000Z" }, now), false);
  assert.equal(discountIsUsable({ ...code, endsAt: "2026-12-04T10:00:00.001Z" }, now), true);
  assert.match(read("src/lib/welcome-offer.ts"), /import \{ discountStatus \} from "\.\/discounts\.ts";/, "the welcome offer reads the dates with checkout's own rule");
  // Only a code for everyone, off the order, off products or free shipping can be the offer.
  for (const [change, ok] of [[{}, true], [{ type: "amount-off-products" }, true], [{ type: "free-shipping", value: undefined }, true], [{ type: "buy-x-get-y" }, false], [{ method: "automatic", code: "", title: "Auto" }, false], [{ eligibility: { kind: "segments", tags: ["VIP"] } }, false]]) {
    assert.equal(canBeWelcomeOffer({ ...code, ...change }), ok, JSON.stringify(change));
  }

  const on = { ...WELCOME_OFFER_DEFAULTS, enabled: true, discountId: "discount-1" };
  assert.deepEqual(welcomeOfferState(on, [code], now), { discount: code, live: true, problem: null });
  assert.deepEqual(welcomeOfferState({ ...on, enabled: false }, [code], now), { discount: code, live: false, problem: null }, "switched off is not a problem");
  assert.equal(welcomeOfferState({ ...on, discountId: "" }, [code], now).problem, "No discount code is chosen.");
  assert.equal(welcomeOfferState({ ...on, discountId: "gone" }, [code], now).problem, "The chosen discount code no longer exists.");
  const broken = [[{ startsAt: "2026-12-05T00:00:00.000Z" }, "WELCOME10 has not started yet."], [{ endsAt: "2026-12-03T00:00:00.000Z" }, "WELCOME10 has expired."], [{ used: 100 }, "WELCOME10 has reached its usage limit (100 of 100)."], [{ type: "buy-x-get-y" }, "WELCOME10 can no longer be the welcome offer. Choose another code."]];
  for (const [change, problem] of broken) {
    const state = welcomeOfferState(on, [{ ...code, ...change }], now);
    assert.deepEqual([state.live, state.problem], [false, problem]);
  }

  const money = usd => "$" + usd.toFixed(2);
  assert.equal(offerText({ type: "percentage", value: 10 }, money), "10% off");
  assert.equal(offerText({ type: "fixed", value: 50 }, money), "$50.00 off");
  assert.equal(offerText({ type: "shipping", value: 0 }, money), "Free shipping");
  assert.equal(offerText(welcomePrize({ ...code, type: "amount-off-products", value: { kind: "fixed", amount: 50, oncePerOrder: false } }), money), "$50.00 off selected pieces", "an amount off some pieces says so");
  assert.equal(offerText(welcomePrize({ ...code, type: "free-shipping", value: undefined }), money), "Free shipping");

  // What the page is given: the words, the timing and the size of the offer. Never the code or the discount's id.
  const config = welcomeOfferConfig(on, code);
  assert.deepEqual(config, { heading: on.heading, text: on.text, offer: { type: "percentage", value: 10 }, delaySeconds: 40, exitIntent: true, askPhone: true, showAgainDays: 5 });
  assert.doesNotMatch(JSON.stringify(config), /WELCOME10|discount-1/);
});

test("the welcome offer takes an email, then a phone number written one way", async () => {
  const { WELCOME_DIAL_CODES, dialCodeForTimeZone, isValidEmail, isValidPhone, normalizePhone } = await import("../src/lib/welcome-offer.ts");
  assert.equal(normalizePhone("+91", "98765 43210"), "+919876543210");
  assert.equal(normalizePhone("+44", "07911 123456"), "+447911123456", "one leading 0 is dropped");
  assert.equal(normalizePhone("+1", "+61 412 345 678"), "+61412345678", "a number typed with its own + is used as it is");
  assert.equal(normalizePhone("+1", "(415) 555-0132"), "+14155550132");
  assert.equal(normalizePhone("+91", "12345"), undefined);
  assert.equal(normalizePhone("+91", ""), undefined);
  assert.equal(normalizePhone("+91", "98765abc10"), undefined);
  assert.equal(isValidPhone("+919876543210"), true);
  for (const bad of ["12345", "919876543210", "+019876543210", "+1234567", "+1234567890123456", 919876543210, undefined]) assert.equal(isValidPhone(bad), false, String(bad));

  assert.equal(dialCodeForTimeZone("Asia/Kolkata"), "+91");
  assert.equal(dialCodeForTimeZone("Asia/Calcutta"), "+91");
  assert.equal(dialCodeForTimeZone("Australia/Sydney"), "+61");
  assert.equal(dialCodeForTimeZone("Europe/London"), "+44");
  assert.equal(dialCodeForTimeZone("America/New_York"), "+1");
  assert.equal(dialCodeForTimeZone(""), "+1");
  assert.equal(dialCodeForTimeZone("constructor"), "+1");
  assert.deepEqual(WELCOME_DIAL_CODES.map(item => item.code), ["+91", "+1", "+44", "+61", "+971", "+65", "+64", "+49", "+33", "+974", "+966"]);
  for (const zone of ["Asia/Kolkata", "Europe/London", "Australia/Perth", "Asia/Dubai", "Asia/Singapore", "Pacific/Auckland", "Europe/Berlin", "Europe/Paris", "Asia/Qatar", "Asia/Riyadh", "Etc/Unknown"]) {
    assert.ok(WELCOME_DIAL_CODES.some(item => item.code === dialCodeForTimeZone(zone)), zone + " opens on a code that is in the list");
  }

  assert.equal(isValidEmail("first@example.com"), true);
  assert.equal(isValidEmail("abc"), false);
  assert.equal(isValidEmail("a".repeat(250) + "@example.com"), false, "longer than 254 characters");
});

test("the browser remembers where a visitor is in the welcome offer, and the popup opens by itself only for a new visitor", async () => {
  const { WELCOME_HIDDEN_PATHS, newWelcomeVisitor, parseVisitor, shouldAutoOpen, welcomeOfferAllowedOn } = await import("../src/lib/welcome-offer.ts");
  const fresh = { v: 1, status: "new", step: "scratch", scratched: false };
  assert.deepEqual(newWelcomeVisitor(), fresh);
  assert.deepEqual(parseVisitor(null), fresh);
  assert.deepEqual(parseVisitor("{broken"), fresh, "broken JSON");
  assert.deepEqual(parseVisitor(JSON.stringify({ v: 1, status: "won", step: "scratch", scratched: true })), fresh, "an unknown status");
  assert.deepEqual(parseVisitor(JSON.stringify({ v: 1, status: "minimized", step: "pay", scratched: true })), fresh, "an unknown step");
  assert.deepEqual(parseVisitor(JSON.stringify({ v: 2, status: "minimized", step: "email", scratched: true })), fresh, "another version");
  assert.deepEqual(parseVisitor(JSON.stringify({ v: 1, status: "claimed", step: "code", scratched: true })), fresh, "a claim without its code");
  assert.deepEqual(parseVisitor("[1]"), fresh);
  const claimed = { v: 1, status: "claimed", step: "code", scratched: true, subscriberId: "sub-1", code: "WELCOME10" };
  assert.deepEqual(parseVisitor(JSON.stringify({ ...claimed, email: "first@example.com", phone: "+919876543210" })), claimed, "an email or a phone number is never read back from the browser");
  assert.deepEqual(parseVisitor(JSON.stringify({ v: 1, status: "dismissed", step: "email", scratched: true, dismissedAt: 5 })), { v: 1, status: "dismissed", step: "email", scratched: true, dismissedAt: 5 });

  const day = 24 * 60 * 60 * 1000;
  const now = Date.parse("2026-12-04T10:00:00Z");
  assert.equal(shouldAutoOpen(fresh, now, 5), true);
  for (const status of ["minimized", "claimed", "used"]) assert.equal(shouldAutoOpen({ ...fresh, status }, now, 5), false, status);
  assert.equal(shouldAutoOpen({ ...fresh, status: "dismissed", dismissedAt: now - 5 * day + 60000 }, now, 5), false, "one minute before the five days are up");
  assert.equal(shouldAutoOpen({ ...fresh, status: "dismissed", dismissedAt: now - 5 * day }, now, 5), true);
  assert.equal(shouldAutoOpen({ ...fresh, status: "dismissed", dismissedAt: now - 5 * day }, now, 6), false, "the admin's number of days is used");

  assert.deepEqual([...WELCOME_HIDDEN_PATHS].sort(), ["/account", "/admin", "/cart", "/checkout", "/invoice", "/login"]);
  for (const path of ["/admin", "/admin/welcome-offer", "/login", "/cart", "/checkout", "/invoice/INV-GM-2026-0001", "/account"]) assert.equal(welcomeOfferAllowedOn(path), false, path);
  for (const path of ["/", "/collections/engagement", "/products/aaria-classic-solitaire", "/cartier", "/accounting"]) assert.equal(welcomeOfferAllowedOn(path), true, path);
  assert.equal(welcomeOfferAllowedOn(null), false);
});

test("the welcome offer code reaches a visitor only in answer to an email, and the bag applies it by itself", async () => {
  const { SCRATCH_LINE_WIDTH, SCRATCH_UNLOCK_SHARE, WELCOME_EARLIEST_OPEN_MS, WELCOME_SOURCE } = await import("../src/lib/welcome-offer.ts");
  assert.equal(SCRATCH_UNLOCK_SHARE, 0.4);
  assert.equal(SCRATCH_LINE_WIDTH, 48);
  assert.equal(WELCOME_EARLIEST_OPEN_MS, 5000);
  assert.equal(WELCOME_SOURCE, "Welcome offer");

  const layout = read("src/app/layout.tsx");
  const popup = read("src/components/marketing/welcome-offer.tsx");
  const storage = read("src/components/marketing/welcome-offer-storage.ts");
  const route = read("src/app/api/storefront/welcome-offer/route.ts");
  const adminRoute = read("src/app/api/admin/[resource]/route.ts");
  const cartStore = read("src/components/commerce/cart-store.tsx");
  const cartDrawer = read("src/components/commerce/cart-drawer.tsx");
  const checkout = read("src/app/checkout/page.tsx");
  const sidebar = read("src/components/admin/sidebar.tsx");
  const newsletter = read("src/components/admin/repository-marketing-content.tsx");

  // The popup is inside CartProvider, and is handed the words and the size of the offer only.
  assert.match(layout, /<CartProvider>.*<Footer menu=\{footerMenu\}\/><WelcomeOffer config=\{welcomeOffer\} picture=\{welcomePicture\}\/><\/CartProvider>/);
  assert.match(layout, /const welcomeOffer = welcome\.live && welcome\.discount \? welcomeOfferConfig\(welcome\.settings, welcome\.discount\) : null;/, "nothing is passed while the offer is not live");
  assert.doesNotMatch(layout, /discount\.code|discountId/, "the code and the discount's id never reach the page's HTML");

  // The storefront route answers a POST only, and gives the code after the email passed and the offer is live.
  assert.doesNotMatch(route, /export (?:async )?function (?:GET|PUT|PATCH|DELETE)\b/, "there is no way to read the code without posting an email");
  assert.match(route, /export async function POST\(/);
  assert.match(route, /export const dynamic = "force-dynamic";/);
  const emailCheck = route.indexOf("isValidEmail(email)");
  const liveCheck = route.indexOf("if (!live || !discount)");
  const answer = route.indexOf("code: discount.code");
  assert.ok(emailCheck > 0 && emailCheck < liveCheck && liveCheck < answer, "email first, then live, then the code");
  assert.match(route, /\{ error: "This offer has ended\." \}, \{ status: 409 \}/);
  assert.match(route, /source: WELCOME_SOURCE/);
  assert.match(route, /if \(!subscriber\.phone\) adminRepository\.upsert\("subscribers", \{ \.\.\.subscriber, phone: body\.phone \}\)/, "a number already on the record is kept");
  assert.match(types, /export type Subscriber = \{[^}]*\bphone\?: string\b[^}]*\};/, "Subscriber has phone?");

  // The admin's settings need a session, and cannot be switched on without a code that works.
  assert.match(adminRoute, /if \(resource === "welcome-offer"\) return NextResponse\.json\(welcomeOfferAnswer\(\)\);/);
  assert.match(adminRoute, /if \(welcomeOffer\.enabled && !\(discount && discountIsUsable\(discount\)\)\)/);
  assert.match(adminRoute, /Choose an active discount code before switching the offer on\./);
  assert.match(sidebar, /\{ label: "Newsletter", href: "\/admin\/newsletter", icon: "mail" \}, \{ label: "Welcome offer", href: "\/admin\/welcome-offer", icon: "spark" \}/);
  assert.match(newsletter, /\["Email", "Phone", "Added", "Source", "Status"\]/, "the CSV has the phone after the email");

  // The popup renders nothing until it has read storage, keeps off the admin and checkout, and a preview saves nothing.
  assert.match(popup, /if \(!ready \|\| !allowed \|\| !active\) return null;/);
  assert.match(popup, /const allowed = welcomeOfferAllowedOn\(pathname\);/);
  assert.match(popup, /if \(!isPreview\.current\) writeWelcomeVisitor\(next\);/);
  assert.match(popup, /role="dialog" aria-modal="true" aria-labelledby=\{headingId\}/);
  assert.match(popup, /useDialogFocus\(panelRef, close, showDialog\)/);
  assert.match(popup, /Or reveal it for me/, "the card can be revealed without scratching");
  assert.doesNotMatch(popup, /luck/i, "everyone gets the same offer, so nothing suggests a draw");
  assert.match(storage, /window\.dispatchEvent\(new Event\(WELCOME_EVENT\)\)/, "the bag hears a claim made on the same page");
  assert.doesNotMatch(storage, /email|phone/i, "no email and no phone number is kept in the browser");

  // The bag adds the claimed code once, as if it were typed, and the server prices it with every other discount. It
  // stops when the server says the code is over, and stays out once the shopper removed it.
  assert.match(cartStore, /const claimed = claimedWelcomeCode\(\);\s+const code = claimed \? normalizeCode\(claimed\) : "";\s+if \(!code \|\| welcomeAdded\.current === code\) return;/, "added once");
  assert.match(cartStore, /if \(!hasItems \|\| welcomeRemoved\.current\) return;/, "removed by the shopper, it stays out");
  assert.match(cartStore, /fetch\("\/api\/discounts\/quote"/);
  assert.match(cartStore, /const CODE_OVER = new Set\(\["unknown", "expired", "used-up"\]\);/);
  assert.match(cartStore, /if \(!result \|\| !CODE_OVER\.has\(result\.status\)\) return;\s+markWelcomeCodeUsed\(\);/, "the server says it is over: stop applying it");
  assert.match(cartStore, /if \(asked !== question\.current\) return;/, "a late answer is ignored");
  assert.doesNotMatch(cartStore, /promotion/i, "a change to the bag no longer drops the codes");
  assert.match(cartDrawer, /<DiscountSummary \/>/);
  assert.match(checkout, /for \(const discount of result\.order\.discounts \?\? \[\]\) if \(discount\.method === "code"\) markWelcomeCodeUsedIfItIs\(discount\.label\);\s+clear\(\);/, "an order placed with the code spends it");

  // The styles are literal-pixel media queries, above the bag drawer, with nothing moving under reduced motion.
  const css = storefrontCss.slice(storefrontCss.indexOf("/* ===== WELCOME OFFER ====="), storefrontCss.indexOf(".delivery-estimator {"));
  assert.ok(css.length > 2000, "the welcome offer styles are one block");
  assert.match(css, /\.welcome-offer-backdrop \{[^}]*z-index: 95;/);
  assert.match(css, /\.welcome-offer \{[^}]*z-index: 96;/);
  assert.match(css, /\.welcome-offer-tag \{[^}]*z-index: 55;/);
  assert.match(css, /\.welcome-offer-cover \{[^}]*touch-action: none;/, "the page must not scroll under a scratching finger");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s+\.welcome-offer,\s+\.welcome-offer-backdrop \{\s+animation: none;/);
  assert.doesNotMatch(css, /@media[^{]*var\(/, "var() does not work in a media query condition");
});

test("a shared product link is the product's own address, and each share button opens the right place with it", async () => {
  const { productShareTitle, productShareUrl, shareTargets } = await import("../src/lib/share-links.ts");
  assert.equal(productShareUrl("https://gemoire.example/", "kavya-emerald-halo"), "https://gemoire.example/products/kavya-emerald-halo", "no doubled slash and no query");
  assert.equal(productShareUrl("http://localhost:3000", "a b&c"), "http://localhost:3000/products/a%20b%26c");
  assert.equal(productShareTitle("Kavya Emerald Halo"), "Kavya Emerald Halo from GEMOIRE");
  const url = "https://gemoire.example/products/kavya-emerald-halo";
  const title = "Kavya & Co Halo from GEMOIRE";
  const targets = shareTargets({ url, title, image: "https://images.unsplash.com/photo-1?w=900&q=80" });
  assert.deepEqual(targets.map(target => target.id), ["whatsapp", "facebook", "linkedin", "pinterest"], "the order of the buttons; Instagram cannot take a link from a website");
  const byId = Object.fromEntries(targets.map(target => [target.id, new URL(target.href)]));
  assert.equal(byId.whatsapp.origin + byId.whatsapp.pathname, "https://wa.me/");
  assert.equal(byId.whatsapp.searchParams.get("text"), `${title} ${url}`, "the name, then the link, survive the encoding");
  assert.equal(byId.facebook.origin + byId.facebook.pathname, "https://www.facebook.com/sharer/sharer.php");
  assert.equal(byId.facebook.searchParams.get("u"), url);
  assert.equal(byId.linkedin.origin + byId.linkedin.pathname, "https://www.linkedin.com/sharing/share-offsite/");
  assert.equal(byId.linkedin.searchParams.get("url"), url);
  assert.equal(byId.pinterest.origin + byId.pinterest.pathname, "https://www.pinterest.com/pin/create/button/");
  assert.equal(byId.pinterest.searchParams.get("url"), url);
  assert.equal(byId.pinterest.searchParams.get("media"), "https://images.unsplash.com/photo-1?w=900&q=80");
  assert.equal(byId.pinterest.searchParams.get("description"), title);
  for (const target of targets) assert.doesNotMatch(target.href, /[ &]Co |&q=80/, `${target.id}: the name and the picture address are encoded, not pasted in`);
  for (const image of [undefined, "", "data:image/png;base64,AAAA", "/uploads/ring.jpg"]) {
    const pinterest = new URL(shareTargets({ url, title, image }).at(-1).href);
    assert.equal(pinterest.searchParams.has("media"), false, `no picture is sent for ${image}`);
    assert.equal(pinterest.searchParams.get("description"), title);
  }
});

test("the product page has a Share this product row between the Add to cart button and the delivery estimator", () => {
  const detail = read("src/components/commerce/product-detail.tsx");
  const share = read("src/components/commerce/share-product.tsx");
  assert.match(detail, /aria-pressed=\{saved\}[^\n]*<\/button>\}<\/div>[^\n]*<ShareProduct slug=\{product\.slug\} name=\{product\.name\} image=\{gallery\[0\]\?\.src\}\/>\s*<div className="delivery-estimator">/, "after the Add to cart row, before the delivery estimator");
  assert.equal(detail.split("<ShareProduct ").length - 1, 1);
  assert.match(share, /<span className="share-product-label" id=\{labelId\}>Share this product:<\/span>/);
  assert.match(share, /<ul className="share-product-list" aria-labelledby=\{labelId\}>/);
  assert.match(share, /aria-label="Copy link" title="Copy link" onClick=\{copyLink\}/);
  assert.match(share, /await navigator\.clipboard\.writeText\(url\); copied = true; \} catch \{ copied = copyWithSelection\(url\); \}/, "a page that is not on https still copies");
  assert.match(share, /shareTargets\(\{ url, title, image \}\)\.map\(target => <li key=\{target\.id\}><a className="share-product-button" href=\{target\.href\} target="_blank" rel="noopener noreferrer" aria-label=\{`Share on \$\{target\.label\}`\}/, "real links that open in a new tab and hand the new page no window.opener");
  assert.match(share, /useState\(SITE_ORIGIN\)/);
  assert.match(share, /setOrigin\(window\.location\.origin\);/, "the address the shopper is on, not only the configured one");
  assert.match(share, /\{canShare \? <li><button type="button" className="share-product-button" aria-label="More ways to share"/, "the device's share sheet only where the browser has one");
  assert.match(share, /void navigator\.share\(\{ title, text: title, url \}\)\.catch\(\(\) => undefined\);/, "closing the share sheet is not an error");
  assert.match(share, /<li className="share-product-copy"><button [^\n]*<\/button><span className="share-product-status" role="status">\{copyState === "copied" \? "Link copied" : copyState === "failed" \? "Could not copy the link" : ""\}<\/span><\/li>/, "the message hangs from the copy button");
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = selector => {
    const found = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}`);
    return found[1];
  };
  for (const declaration of ["display: flex;", "flex-wrap: wrap;", "margin-top: 14px;"]) assert.ok(rule(".share-product").includes(declaration), `.share-product needs ${declaration}`);
  for (const declaration of ["border-radius: 50%;", "height: 36px;", "width: 36px;", "position: relative;"]) assert.ok(rule(".share-product-button").includes(declaration), `.share-product-button needs ${declaration}`);
  assert.match(rule(".share-product-button::after"), /inset: -5px;/, "a 44px touch area round the 36px button");
  assert.match(rule(".share-product-list"), /gap: 8px;/, "8px apart, so the 44px touch areas meet and do not overlap");
  assert.match(rule(".share-product-button:focus-visible"), /border-radius: 50%;/, "the focus ring stays round");
  assert.match(rule(".share-product-copy"), /position: relative;/);
  for (const declaration of ["position: absolute;", "top: calc(100% + 6px);", "left: 0;", "white-space: nowrap;", "pointer-events: none;"]) assert.ok(rule(".share-product-status").includes(declaration), `.share-product-status needs ${declaration}: the message floats, so the page does not move`);
  assert.match(rule(".share-product-status:empty"), /display: none;/);
  assert.match(css, /@media \(max-width: 359px\) \{\n  \.share-product \{\n    padding-inline: 10px;\n  \}\n\}/, "six buttons and their gaps are 256px, and a 320px phone leaves 250px with the usual padding");
});

test("the product page's buy buttons are Add to cart, Add to Wishlist and Buy with Shop, each the full width", () => {
  const detail = read("src/components/commerce/product-detail.tsx");
  assert.match(detail, /<div className="pdp-buttons"><button type="button" className="button pdp-add" disabled=\{soldOut\} onClick=\{addToBag\}>\{soldOut \? "Sold out" : "Add to cart"\}<\/button>\{soldOut && otherMetalAvailable \? <p className="pdp-sold-out-note"[^\n]*?<\/p> : null\}<button type="button" className=\{`pdp-wishlist \$\{saved \? "saved" : ""\}`\} aria-pressed=\{saved\}[^\n]*\{saved \? "Added to Wishlist" : "Add to Wishlist"\}<\/button>\{soldOut \|\| shopPay \? null : <button type="button" className="pdp-shop" aria-label="Buy with Shop" onClick=\{buyNow\}><span>Buy with<\/span><ShopWordmark\/><\/button>\}<\/div>/, "three buttons in this order");
  assert.doesNotMatch(detail, /Customi[sz]e Now|heart-large/i, "no Customize Now button, and the round heart is gone");
  assert.match(detail, /const ready = !\(isRing && !ringSize\) && !engravingProblem;/, "Buy with Shop stops where Add to cart stops");
  assert.match(detail, /if \(!ready \|\| !inBag\) addToBag\(\);\s*if \(!ready\) return;\s*setOpen\(false\);\s*router\.push\("\/checkout"\);/, "a piece already in the bag is not added twice, and the shopper lands on checkout");
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = selector => {
    const found = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}`);
    return found[1];
  };
  assert.match(rule(".pdp-buttons"), /grid-template-columns: minmax\(0, 1fr\);/, "one button per row");
  for (const declaration of ["border-radius: 5px;", "width: 100%;"]) assert.ok(rule(".pdp-buttons .pdp-add,\n.pdp-wishlist,\n.pdp-shop").includes(declaration), `the three buttons need ${declaration}`);
  assert.match(css, /\n\.pdp-shop \{\n  background: #5a31f4;/, "the Shop purple");
  assert.match(rule(".pdp-wishlist"), /height: 44px;/, "a 44px touch target");
});

test("authentication uses a protected httpOnly session cookie", () => {
  const authRoute = read("src/app/api/auth/login/route.ts");
  const middleware = read("middleware.ts");

  assert.match(authRoute, /adminPasswordMatches\(body\.password\)/, "the password is checked through src/lib/auth-config.ts, not compared with a literal");
  assert.doesNotMatch(authRoute, /[!=]==\s*["']demo123["']/, "the demo password must not be hard-wired into the sign-in check");
  assert.match(authRoute, /httpOnly:\s*true/);
  assert.match(middleware, /\/admin/);
  assert.match(middleware, /login/);
});

test("collection pagination reads the page parameter, counts pages and lists at most five slots", () => {
  assert.equal(PRODUCTS_PER_PAGE % 6, 0, "a full page must end on a full row in the 3-column and the 2-column grid");
  for (const [value, page] of [["1", 1], ["2", 2], ["37", 37], [undefined, 1], [null, 1], ["", 1], ["0", 1], ["-2", 1], ["2.5", 1], ["02", 1], ["2abc", 1], ["abc", 1], [" 2", 1], ["1e3", 1], ["9999999999", 1]]) {
    assert.equal(parsePage(value), page, `parsePage(${JSON.stringify(value)})`);
  }
  for (const [total, pages] of [[0, 1], [1, 1], [12, 1], [13, 2], [24, 2], [25, 3], [45, 4]]) assert.equal(pageCount(total, 12), pages, `pageCount(${total}, 12)`);
  for (const [requested, count, shown] of [[1, 4, 1], [3, 4, 3], [99, 4, 4], [0, 4, 1], [2, 1, 1], [2, 0, 1]]) assert.equal(clampPage(requested, count), shown, `clampPage(${requested}, ${count})`);

  const rows = {
    "1/1": [1], "1/4": [1, 2, 3, 4], "3/5": [1, 2, 3, 4, 5],
    "1/6": [1, 2, 3, "gap", 6], "3/6": [1, 2, 3, "gap", 6], "4/6": [1, "gap", 4, 5, 6],
    "4/7": [1, "gap", 4, "gap", 7], "5/7": [1, "gap", 5, 6, 7],
    "64/128": [1, "gap", 64, "gap", 128], "128/128": [1, "gap", 126, 127, 128],
  };
  for (const [key, expected] of Object.entries(rows)) {
    const [current, count] = key.split("/").map(Number);
    assert.deepEqual(paginationItems(current, count), expected, `paginationItems(${key})`);
  }
  for (let count = 1; count <= 40; count++) {
    for (let current = 1; current <= count; current++) {
      const label = `page ${current} of ${count}`;
      const items = paginationItems(current, count);
      const numbers = items.filter(item => item !== "gap");
      assert.equal(items.length, Math.min(count, 5), `${label}: the row keeps its width from page to page`);
      assert.ok(numbers.includes(current), `${label}: the current page is listed`);
      assert.equal(numbers[0], 1, `${label}: the first page is listed`);
      assert.equal(numbers.at(-1), count, `${label}: the last page is listed`);
      items.forEach((item, index) => {
        if (item !== "gap") return;
        assert.ok(items[index + 1] - items[index - 1] >= 3, `${label}: a gap stands for at least two pages`);
      });
      numbers.forEach((number, index) => { if (index > 0) assert.ok(number > numbers[index - 1], `${label}: pages ascend without repeats`); });
    }
  }
});

test("collection descriptions and FAQs are plain text, belong to a real collection page and never repeat", () => {
  // The built-in collection pages are listed in src/data/built-in-collections.ts. Aaria, Kavya and Mira are the seeded admin collections.
  const builtIn = builtInSlugs;
  assert.ok(builtIn.length >= 16 && builtIn.includes("engagement") && builtIn.includes("fine-jewelry"), "could not read the collection slugs from the built-in table");
  const slugs = new Set([...builtIn, "aaria", "kavya", "mira"]);

  const plain = (text, label) => {
    assert.equal(typeof text, "string", `${label}: must be a string`);
    assert.ok(text.length > 0 && text === text.trim(), `${label}: no empty text and no space at either end`);
    assert.ok(!/[\r\n\t]/.test(text), `${label}: no line breaks or tabs (a new paragraph is a new string)`);
    assert.ok(!/<\/?[a-z!]/i.test(text), `${label}: HTML is shown on the page as typed, so write plain text`);
    assert.ok(!/\]\(/.test(text), `${label}: a Markdown link is shown on the page as typed, so write plain text`);
  };

  const entries = Object.entries(collectionContent);
  assert.ok(entries.length > 0, "at least one collection has copy");
  for (const [slug, content] of entries) {
    assert.ok(slugs.has(slug), `"${slug}" is not a collection page: the key must be the last part of /collections/<slug> (for a new admin collection, add its slug to this test)`);
    assert.deepEqual(Object.keys(content).filter(key => !["heading", "description", "faqs"].includes(key)), [], `${slug}: only heading, description and faqs are read`);
    const description = content.description ?? [];
    const faqs = content.faqs ?? [];
    assert.ok(description.length + faqs.length > 0, `${slug}: an entry needs a description or FAQs`);
    if (content.heading !== undefined) {
      plain(content.heading, `${slug} heading`);
      assert.ok(description.length > 0, `${slug}: the heading belongs to the description, and there is none`);
    }
    description.forEach((paragraph, index) => plain(paragraph, `${slug} paragraph ${index + 1}`));
    faqs.forEach((faq, index) => {
      assert.deepEqual(Object.keys(faq).sort(), ["answer", "question"], `${slug} FAQ ${index + 1}: a question and an answer`);
      plain(faq.question, `${slug} FAQ ${index + 1} question`);
      plain(faq.answer, `${slug} FAQ ${index + 1} answer`);
    });
    const questions = faqs.map(faq => faq.question.toLowerCase());
    assert.equal(new Set(questions).size, questions.length, `${slug}: every question must be different`);
  }
  const pairs = entries.flatMap(([, content]) => (content.faqs ?? []).map(faq => `${faq.question}\n${faq.answer}`.toLowerCase()));
  assert.equal(new Set(pairs).size, pairs.length, "the same question and answer may be marked up as FAQ data on one page only");
});

// ── Collections: conditions, built-in pages, membership and the server rules ──
test("an automatic collection reads nine product fields, and a rule that cannot be read is refused", () => {
  // An older record: metal names from before 10K and 14K, a shape and a setting typed with stray spaces and capitals.
  const ring = { jewelryType: "ring", shape: "radiant ", setting: " Halo", metal: ["18ct Yellow Gold", "18ct White Gold"], priceUsd: 2500, readyToShip: true, badges: ["Bestseller"], name: "Kavya Radiant Bloom", metaobjects: { "meta-ring-design": ["meta-ring-design-halo"] } };
  const cases = [
    ["jewelryType", "is", "ring", true], ["jewelryType", "is", "earring", false], ["jewelryType", "is-not", "ring", false], ["jewelryType", "is-not", "earring", true],
    ["shape", "is", "Radiant", true], ["shape", "is", "Oval", false], ["shape", "is-not", "Radiant", false], ["shape", "is-not", "Oval", true],
    ["setting", "is", "halo", true], ["setting", "is", " HALO ", true], ["setting", "is", "Bezel", false], ["setting", "is-not", "Halo", false], ["setting", "is-not", "Bezel", true],
    ["metal", "includes", "18K Yellow Gold", true], ["metal", "includes", "14K Yellow Gold", false], ["metal", "does-not-include", "18K Yellow Gold", false], ["metal", "does-not-include", "14K Yellow Gold", true],
    ["priceUsd", "greater-than", "2000", true], ["priceUsd", "greater-than", "2500", false], ["priceUsd", "less-than", "3000", true], ["priceUsd", "less-than", "2500", false],
    ["readyToShip", "is", "yes", true], ["readyToShip", "is", "no", false],
    ["badge", "includes", "Bestseller", true], ["badge", "includes", "Sale", false], ["badge", "does-not-include", "Sale", true], ["badge", "does-not-include", "Bestseller", false],
    ["title", "contains", "radiant", true], ["title", "contains", " BLOOM ", true], ["title", "contains", "trilogy", false], ["title", "does-not-contain", "trilogy", true], ["title", "does-not-contain", "Kavya", false],
    // Admin → Metaobjects: an entry the product has, by its list's and its own id.
    ["metaobject", "is", "meta-ring-design:meta-ring-design-halo", true], ["metaobject", "is", "meta-ring-design:meta-ring-design-pave", false], ["metaobject", "is-not", "meta-ring-design:meta-ring-design-halo", false], ["metaobject", "is-not", "meta-ring-design:meta-ring-design-pave", true],
  ];
  for (const [field, relation, value, expected] of cases) {
    const rule = { match: "all", conditions: [{ field, relation, value }] };
    assert.equal(ruleError(rule), null, `${field} ${relation} ${value} is a condition the editor can save`);
    assert.equal(matchesRule(ring, rule), expected, `${field} ${relation} "${value}"`);
  }
  // Every field is tried with every relation it offers.
  assert.deepEqual(ruleFields.map(field => field.label), ["Product type", "Diamond shape", "Setting", "Metal", "Price (USD)", "Ready to ship", "Badge", "Title", "Product detail"]);
  for (const field of ruleFields) for (const relation of field.relations) assert.ok(cases.some(([id, tried]) => id === field.id && tried === relation.id), `${field.label} ${relation.label} is not tried`);
  assert.deepEqual(ruleFields.find(field => field.id === "shape").options.map(option => option.value), [...diamondShapes]);
  assert.deepEqual(ruleFields.find(field => field.id === "metal").options.map(option => option.value), metalOptions.map(option => option.name));
  assert.deepEqual(ruleFields.find(field => field.id === "badge").options.map(option => option.value), ["New", "Bestseller", "Sale"]);

  // A record saved with metal prices offers only the metals it lists.
  const priced = { ...ring, metal: ["14K Rose Gold"], metalPrices: { "14K Rose Gold": 0 } };
  assert.equal(matchesRule(priced, { match: "all", conditions: [{ field: "metal", relation: "includes", value: "14K Rose Gold" }] }), true);
  assert.equal(matchesRule(priced, { match: "all", conditions: [{ field: "metal", relation: "includes", value: "18K Yellow Gold" }] }), false);
  assert.equal(matchesRule({ ...ring, readyToShip: false }, { match: "all", conditions: [{ field: "readyToShip", relation: "is", value: "no" }] }), true);

  // All conditions against any condition.
  const two = [{ field: "jewelryType", relation: "is", value: "ring" }, { field: "shape", relation: "is", value: "Oval" }];
  assert.equal(matchesRule(ring, { match: "all", conditions: two }), false);
  assert.equal(matchesRule(ring, { match: "any", conditions: two }), true);
  assert.equal(matchesRule(ring, { match: "all", conditions: [two[0], { field: "shape", relation: "is", value: "Radiant" }] }), true);

  // What cannot be saved, and matches nothing if it is met anyway.
  const one = { field: "jewelryType", relation: "is", value: "ring" };
  const refused = [
    [{ match: "all", conditions: [] }, "a rule with no conditions"],
    [{ match: "all", conditions: [{ field: "status", relation: "is", value: "active" }] }, "a field a condition cannot read"],
    [{ match: "all", conditions: [{ field: "productType", relation: "is", value: "ring" }] }, "an unknown field with a value another field would take"],
    [{ match: "all", conditions: [{ field: "shape", relation: "contains", value: "Radiant" }] }, "a relation the field does not offer"],
    [{ match: "all", conditions: [{ field: "priceUsd", relation: "less-than", value: "-1" }] }, "a negative price"],
    [{ match: "all", conditions: [{ field: "priceUsd", relation: "less-than", value: "cheap" }] }, "a price that is not a number"],
    [{ match: "all", conditions: [{ field: "shape", relation: "is", value: "Trillion" }] }, "a shape that is not offered"],
    [{ match: "all", conditions: [{ field: "title", relation: "contains", value: "   " }] }, "an empty text"],
    [{ match: "all", conditions: Array.from({ length: 11 }, () => one) }, "an eleventh condition"],
    [{ match: "some", conditions: [one] }, "neither all nor any"],
    [{ conditions: [one] }, "no all or any"],
    [null, "no rule"],
  ];
  for (const [rule, label] of refused) {
    assert.equal(typeof ruleError(rule), "string", `${label} must be refused`);
    assert.equal(matchesRule(ring, rule), false, `${label} must match nothing`);
  }
  assert.equal(COLLECTION_LIMITS.conditions, 10);
  assert.equal(ruleError({ match: "any", conditions: Array.from({ length: 10 }, () => one) }), null, "ten conditions are allowed");
  assert.equal(ruleError({ match: "all", conditions: [{ field: "priceUsd", relation: "greater-than", value: "0" }] }), null, "a price of 0 is allowed");
});

test("the sixteen built-in collection pages are one list that the page, the admin and the server rules read", () => {
  assert.deepEqual(builtInSlugs, ["engagement", "wedding", "fine-jewelry", "ready-to-ship", "sale", "loose-stones", "best-sellers", "gifts", "gift-for-her", "gift-for-him", "under-100", "under-200", "under-300", "earrings", "bracelets", "necklaces"]);
  assert.equal(new Set(builtInSlugs).size, 16, "every slug is listed once");
  for (const slug of builtInSlugs) {
    const page = builtInCollections[slug];
    for (const key of ["title", "eyebrow", "description", "products"]) {
      assert.equal(typeof page[key], "string", `${slug}: ${key}`);
      assert.ok(page[key].trim() === page[key] && page[key].length > 0, `${slug}: ${key} is not empty and has no space at either end`);
    }
    assert.match(page.products, /^[A-Z].*\.$/, `${slug}: the admin's sentence is a full sentence`);
    assert.equal(isBuiltInSlug(slug), true);
  }
  for (const value of ["aaria", "radiant-cut-engagement-rings", "", "toString", "constructor", "__proto__", undefined, 7]) assert.equal(isBuiltInSlug(value), false, `${String(value)} is not a built-in page`);
  assert.equal(builtInCollections.engagement.eyebrow, "A lifetime moment");
  assert.equal(builtInCollections["ready-to-ship"].eyebrow, "Ready when you are");

  // The rules themselves, on products as the storefront sees them.
  const piece = (id, extra = {}) => ({ id, jewelryType: "ring", setting: "Solitaire", category: "engagement", usdPrice: 1000, readyToShip: false, reviewCount: 0, rating: 0, ...extra });
  const products = [
    piece("a", { usdPrice: 300 }), piece("b", { usdPrice: 100, setting: "Band", readyToShip: true }), piece("c", { usdPrice: 101, jewelryType: "earring", category: "fine-jewelry" }),
    piece("d", { usdPrice: 5000, jewelryType: "loose-stone", category: "loose-stones" }), piece("e", { usdPrice: 90, jewelryType: "necklace", category: "fine-jewelry", tag: "Bestseller" }),
    piece("f", { setting: "Three-Stone", category: "wedding", reviewCount: 40 }), piece("g", { setting: "Signet", reviewCount: 12, rating: 5 }), piece("h", { reviewCount: 12, rating: 4 }), piece("i"), piece("j", { jewelryType: "bracelet" }),
  ];
  const ids = slug => selectBuiltInProducts(slug, products).map(product => product.id);
  assert.deepEqual(ids("sale"), ["e", "b", "c", "a", "f", "g", "h", "i", "j", "d"], "sale: every product, lowest price first");
  assert.deepEqual(ids("ready-to-ship"), ["b"]);
  assert.deepEqual(ids("best-sellers"), ["e", "f", "g", "h", "a", "b", "c", "d"], "best sellers: the badge first, then reviews, then rating, eight at most");
  assert.deepEqual(ids("under-100"), ["b", "e"], "up to and including the price");
  assert.deepEqual(ids("under-200"), ["b", "c", "e"]);
  assert.deepEqual(ids("gift-for-her"), ["c", "e"]);
  assert.deepEqual(ids("gift-for-him"), ["b", "g"]);
  assert.deepEqual(ids("loose-stones"), ["d"]);
  assert.deepEqual(ids("earrings"), ["c"]);
  assert.deepEqual(ids("bracelets"), ["j"]);
  assert.deepEqual(ids("necklaces"), ["e"]);
  assert.deepEqual(ids("wedding"), ["f"]);
  assert.deepEqual(ids("fine-jewelry"), ["c", "e"]);
  assert.deepEqual(ids("gifts"), ids("fine-jewelry"));
  assert.deepEqual(ids("engagement"), ["a", "b", "g", "h", "i", "j"]);
  assert.deepEqual(ids("aaria"), [], "a slug that is not a built-in page selects nothing");

  const page = read("src/app/collections/[slug]/page.tsx");
  assert.doesNotMatch(page, /const copy\b/, "the table lives in src/data/built-in-collections.ts, not in the page");
  assert.match(page, /const builtIn = builtInCollection\(slug\);/);
  // A built-in page always uses its rule, with or without a record. Any other collection shows its active members.
  assert.match(page, /const collection = builtIn \? selectBuiltInProducts\(slug, activeProducts\.map\(toStorefrontProduct\)\) : activeProducts\.filter\(product => memberIds\.has\(product\.id\)\)\.map\(toStorefrontProduct\);/);
  assert.match(page, /eyebrow: record\?\.eyebrow\?\.trim\(\) \|\| builtIn\?\.eyebrow \|\| "A GEMOIRE collection",/);
  assert.match(page, /\{details\.description \? <p className="lede">\{details\.description\}<\/p> : null\}/, "an empty intro renders no paragraph");
  assert.match(page, /if \(!builtIn && \(!record \|\| record\.hidden\)\) return undefined;/, "a hidden collection has no page");
});

test("a collection's title, URL handle, texts and image are checked before it is saved", () => {
  for (const handle of ["radiant-cut-engagement-rings", "a", "ring2", "2026-edit", "x".repeat(80)]) assert.equal(collectionHandleError(handle), null, `${handle.slice(0, 30)} is a handle`);
  for (const handle of ["Radiant", "-rings", "rings-", "cut--rings", "cut rings", "cut_rings", "ringé", "a/b", "x".repeat(81), "", undefined, 5]) assert.equal(typeof collectionHandleError(handle), "string", `${String(handle).slice(0, 30)} must be refused`);
  assert.equal(COLLECTION_LIMITS.handle, 80);

  assert.equal(handleFromTitle("Radiant Cut Diamond Engagement Rings"), "radiant-cut-diamond-engagement-rings");
  assert.equal(handleFromTitle("  Café & Co.  "), "cafe-co");
  assert.equal(handleFromTitle("!!!"), "");
  const long = handleFromTitle("Seventy nine letters and then a break ".repeat(4));
  assert.ok(long.length <= 80 && collectionHandleError(long) === null, "a long title still gives a handle that can be saved");

  const base = { id: "radiant", name: "  Radiant Rings ", slug: "radiant-rings", description: " A line. ", coverImage: "", productIds: ["p1", "p1", 7, "p2"], homepage: true };
  const { input } = readCollectionInput(base);
  assert.deepEqual({ name: input.name, description: input.description, productIds: input.productIds, hidden: input.hidden, about: input.about, rule: input.rule, eyebrow: input.eyebrow }, { name: "Radiant Rings", description: "A line.", productIds: ["p1", "p2"], hidden: false, about: undefined, rule: undefined, eyebrow: "" });
  assert.equal(readCollectionInput({ ...base, about: "" }).input.about, "", "an emptied Description is kept as empty, not as never set");
  assert.equal(readCollectionInput({ ...base, about: "One\r\n\r\nTwo" }).input.about, "One\n\nTwo");
  assert.equal(readCollectionInput({ ...base, coverImage: "/media/0123456789abcdef01234567.webp" }).input.coverImage, "/media/0123456789abcdef01234567.webp");
  assert.equal(readCollectionInput({ ...base, name: "x".repeat(120), description: "x".repeat(300), eyebrow: "x".repeat(60), about: "x".repeat(20000) }).error, undefined, "the longest texts that are allowed");
  assert.deepEqual(readCollectionInput({ ...base, rule: { match: "any", conditions: [{ field: "priceUsd", relation: "less-than", value: " 0500.50 ", extra: true }] } }).input.rule, { match: "any", conditions: [{ field: "priceUsd", relation: "less-than", value: "500.5" }] });

  const refused = [
    [{ name: "   " }, "a title of spaces"], [{ name: "x".repeat(121) }, "a title of 121 characters"], [{ name: "Two\nlines" }, "a title on two lines"],
    [{ slug: "Radiant-Rings" }, "a handle in capitals"], [{ slug: "x".repeat(81) }, "a handle of 81 characters"],
    [{ description: "x".repeat(301) }, "an intro of 301 characters"], [{ description: "Two\nlines" }, "an intro on two lines"],
    [{ eyebrow: "x".repeat(61) }, "a small line of 61 characters"],
    [{ about: "x".repeat(20001) }, "a Description of 20,001 characters"], [{ about: "Bell\u0007" }, "a control character in the Description"], [{ about: 7 }, "a Description that is not text"],
    [{ coverImage: "javascript:alert(1)" }, "a script as the image"], [{ coverImage: "http://example.com/a.jpg" }, "an image that is not https"],
    [{ rule: { match: "all", conditions: [] } }, "a rule with no conditions"],
    [{ id: "" }, "no id"], [{ id: "a b" }, "an id with a space"],
  ];
  for (const [patch, label] of refused) assert.equal(typeof readCollectionInput({ ...base, ...patch }).error, "string", `${label} must be refused`);
  assert.equal(typeof readCollectionInput(null).error, "string");

  // The two search listing fields: one line each, and nothing when the request did not send them.
  assert.equal(readSeoInput(undefined), null);
  assert.deepEqual(readSeoInput({ title: "  Radiant\nrings ", description: 7 }), { title: "Radiant rings", description: "" });
});

test("a product's collections and a collection's products always say the same thing", () => {
  const radiantRing = { match: "all", conditions: [{ field: "jewelryType", relation: "is", value: "ring" }, { field: "shape", relation: "is", value: "Radiant" }] };
  const collections = [
    { id: "aaria", slug: "aaria", productIds: ["p1", "p2"], megaProductId: "p1" },
    { id: "kavya", slug: "kavya", productIds: ["p3", "p2"], megaProductId: "p9" },
    { id: "zz-radiant", slug: "radiant-rings", productIds: [], rule: radiantRing },
    { id: "all-rings", slug: "all-rings", productIds: ["p9"], rule: { match: "all", conditions: [radiantRing.conditions[0]] } },
    // The record of a built-in page: its list means nothing and is left alone.
    { id: "ready-to-ship", slug: "ready-to-ship", productIds: ["gone"], megaProductId: "gone" },
  ];
  const piece = (id, collectionIds, extra = {}) => ({ id, collectionIds, jewelryType: "ring", shape: "Oval", setting: "Solitaire", metal: ["Platinum"], priceUsd: 1000, readyToShip: false, badges: [], name: id, ...extra });
  const products = [
    piece("p1", ["aaria"], { shape: " radiant" }),
    piece("p2", ["kavya", "aaria"]),
    // A draft is a member too. Its automatic id was stored first, which must never reach a shopper.
    piece("p3", ["zz-radiant", "kavya", "deleted-collection", "ready-to-ship"], { shape: "Radiant", status: "draft" }),
    piece("p4", ["aaria"], { jewelryType: "earring" }),
  ];
  assert.deepEqual(collections.map(collectionKind), ["manual", "manual", "automatic", "automatic", "built-in"]);

  const first = reconcileMembership(products, collections);
  const ids = (state, id) => state.products.find(product => product.id === id).collectionIds;
  const members = (state, id) => state.collections.find(collection => collection.id === id).productIds;
  assert.deepEqual(ids(first, "p1"), ["aaria", "all-rings", "zz-radiant"], "hand-picked first, then the automatic ones");
  assert.deepEqual(ids(first, "p2"), ["kavya", "aaria", "all-rings"], "hand-picked ids keep the order they had");
  assert.deepEqual(ids(first, "p3"), ["kavya", "ready-to-ship", "all-rings", "zz-radiant"], "an automatic id never comes first, and the id of a deleted collection goes");
  assert.deepEqual(ids(first, "p4"), ["aaria"]);
  assert.equal(first.products[3], products[3], "a product that already agrees is not written again");
  assert.deepEqual(members(first, "aaria"), ["p1", "p2", "p4"], "a product that carries the id joins the list");
  assert.deepEqual(members(first, "kavya"), ["p3", "p2"]);
  assert.deepEqual(members(first, "zz-radiant"), ["p1", "p3"], "the rule decides, whatever the product's status");
  assert.deepEqual(members(first, "all-rings"), ["p1", "p2", "p3"], "an id the rule does not select is dropped");
  assert.equal(first.collections[4], collections[4], "a built-in record is left as it is");
  assert.equal(first.collections.find(collection => collection.id === "aaria").megaProductId, "p1");
  assert.equal(first.collections.find(collection => collection.id === "kavya").megaProductId, undefined, "a featured tile that is not a member is cleared");

  // Reconciled once, everything agrees: a second pass changes nothing.
  const again = reconcileMembership(first.products, first.collections);
  first.products.forEach((product, index) => assert.equal(again.products[index], product));
  first.collections.forEach((collection, index) => assert.equal(again.collections[index], collection));

  // A product changes and is saved: it leaves the automatic collection on both sides, and returns when it changes back.
  const oval = reconcileMembership(first.products.map(product => product.id === "p1" ? { ...product, shape: "Oval" } : product), first.collections);
  assert.deepEqual(ids(oval, "p1"), ["aaria", "all-rings"]);
  assert.deepEqual(members(oval, "zz-radiant"), ["p3"]);
  const back = reconcileMembership(oval.products.map(product => product.id === "p1" ? { ...product, shape: "Radiant" } : product), oval.collections);
  assert.deepEqual(ids(back, "p1"), ["aaria", "all-rings", "zz-radiant"]);
  assert.deepEqual(members(back, "zz-radiant"), ["p3", "p1"]);
  for (const state of [first, oval, back]) assert.equal(ids(state, "p1")[0], "aaria", "the first id, which shoppers see as the product's collection, never changes");

  // A product save chooses the hand-picked collections only.
  assert.deepEqual(handPickedIds(["zz-radiant", "kavya", "aaria", "kavya", "nowhere", 7], ["aaria"], first.collections), ["kavya", "aaria"], "a request cannot add an automatic id, and keeps the order it sent");
  assert.deepEqual(handPickedIds(["aaria"], ["aaria", "ready-to-ship", "all-rings"], first.collections), ["aaria", "ready-to-ship"], "the id of a built-in record stays as it was stored");
  assert.deepEqual(handPickedIds(["aaria", "ready-to-ship"], ["aaria"], first.collections), ["aaria"], "and a request cannot add one");
  assert.deepEqual(handPickedIds("aaria", undefined, first.collections), []);
  // p4 is an earring. Its request asks for both automatic collections, and p1's request leaves them out.
  const asked = first.products.map(product => product.id === "p4" ? { ...product, collectionIds: handPickedIds(["aaria", "zz-radiant", "all-rings"], product.collectionIds, first.collections) } : product.id === "p1" ? { ...product, collectionIds: handPickedIds(["aaria"], product.collectionIds, first.collections) } : product);
  const afterRequests = reconcileMembership(asked, first.collections);
  assert.deepEqual(ids(afterRequests, "p4"), ["aaria"], "a request cannot add an automatic membership");
  assert.deepEqual(ids(afterRequests, "p1"), ["aaria", "all-rings", "zz-radiant"], "and cannot remove one");
  assert.deepEqual(members(afterRequests, "zz-radiant"), ["p1", "p3"]);
  assert.equal(hasHandPicked(["aaria", "zz-radiant"], first.collections), true);
  assert.equal(hasHandPicked(["zz-radiant", "all-rings", "ready-to-ship", "nowhere"], first.collections), false, "a product needs a collection that was chosen for it by hand");

  // Saving a manual collection makes the products follow.
  const listed = applyManualMembers(first.products, "kavya", ["p4", "p2"]);
  assert.deepEqual(listed.map(product => product.collectionIds.includes("kavya")), [false, true, false, true]);
  assert.equal(listed[1], first.products[1], "a product that already agrees is the same object");
  const saved = reconcileMembership(listed, first.collections.map(collection => collection.id === "kavya" ? { ...collection, productIds: ["p4", "p2"] } : collection));
  assert.deepEqual(members(saved, "kavya"), ["p4", "p2"]);
  assert.deepEqual(ids(saved, "p3"), ["ready-to-ship", "all-rings", "zz-radiant"]);

  // A deleted collection: its id leaves every product.
  const removed = reconcileMembership(first.products, first.collections.filter(collection => collection.id !== "aaria"));
  assert.ok(removed.products.every(product => !product.collectionIds.includes("aaria")));
});

test("a collection's Description is shown as safe headings and paragraphs", async () => {
  const { richTextBlocks } = await import("../src/lib/safe-rich-text.ts");
  assert.deepEqual(richTextBlocks("First <strong>bold</strong> line\nsecond line\r\n\r\n<h3>Made to last</h3>\nA <a href=\"/ring-sizing\">guide</a> and <em>more</em>.\n\n\n\nLast."), [
    { kind: "paragraph", html: "First <strong>bold</strong> line<br />second line" },
    { kind: "heading", html: "Made to last" },
    { kind: "paragraph", html: "A <a href=\"/ring-sizing\" rel=\"noreferrer\">guide</a> and <em>more</em>." },
    { kind: "paragraph", html: "Last." },
  ]);
  assert.deepEqual(richTextBlocks("  \n\n "), [], "an empty Description shows no About section");
  const hostile = richTextBlocks("<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<a href=\"javascript:alert(1)\">x</a>\n\n<h3><script>1</script></h3>");
  const html = hostile.map(block => block.html).join("\n");
  assert.doesNotMatch(html, /<script|<img|javascript:|onerror=alert\(1\)>/i, "markup that could run is shown as text or as a harmless link");
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<a href="#" rel="noreferrer">x<\/a>/);

  const section = read("src/components/commerce/collection-content.tsx");
  assert.match(section, /const blocks = about === undefined \? \[\] : richTextBlocks\(about\);/, "the page never shows the Description without making it safe");
  assert.match(section, /const description = about === undefined \? content\?\.description \?\? \[\] : \[\];/, "a record with a Description replaces the paragraphs written in code");
  assert.match(read("src/app/collections/[slug]/page.tsx"), /<CollectionContent title=\{details\.title\} content=\{content\} about=\{record\?\.about\}\/>/);
});

test("collection saves, the header menu and old collection addresses go through the collection rules", () => {
  // The collection page asks for a redirect before it answers 404: the catch-all route never sees /collections/….
  const page = read("src/app/collections/[slug]/page.tsx");
  const asks = page.indexOf("adminRepository.resolveRedirect(`/collections/${slug}`)");
  assert.ok(asks > 0 && asks < page.indexOf("notFound();"), "the page looks for a redirect before notFound()");
  assert.match(page, /if \(rule\?\.type === 301\) permanentRedirect\(rule\.to\);\s+if \(rule\?\.type === 302\) redirect\(rule\.to\);\s+notFound\(\);/);

  // The header menu lists the collections that are switched into it and are not hidden, in both places that build it.
  assert.match(read("src/app/layout.tsx"), /adminRepository\.list\("collections"\)\.filter\(collection => collection\.homepage && !collection\.hidden\)\.sort\(\(a, b\) => a\.homepageOrder - b\.homepageOrder\)/);
  assert.match(read("src/app/api/storefront/navigation/route.ts"), /adminRepository\.list\("collections"\)\.filter\(item => item\.homepage && !item\.hidden && Boolean\(item\.megaProductId\)\)/);

  // The product editor sends the product and nothing else: the server makes the collections follow.
  const editor = read("src/components/admin/connected-product-editor.tsx");
  assert.doesNotMatch(editor, /membershipUpdates/);
  const productSave = editor.slice(editor.indexOf('await requestJson<AdminProduct>("/api/admin/products"'), editor.indexOf('await requestJson<SeoPage>("/api/admin/seoPages"'));
  assert.ok(productSave.length > 0 && !productSave.includes("/api/admin/collections"), "no collection record is posted after a product save");
  assert.equal(editor.split('"/api/admin/collections"').length - 1, 2, "the editor reads the collections and can create one, nothing more");
  assert.match(editor, /const manualCollections = collections\.filter\(\(collection\) => collectionKind\(collection\) === "manual"\);/);
  assert.match(editor, /\{manualCollections\.map\(\(collection\) => <label key=\{collection\.id\}/, "tick boxes for collections that are filled by hand only");
  assert.match(editor, /primaryImage\?\.src\.trim\(\) && handPickedCount && metal\.length\)/, "at least one collection means one chosen by hand");
  assert.match(read("src/lib/discount-store.ts"), /const records = new Set\(readAll<Collection>\(db, "collections"\)\.filter\(collection => !isBuiltInSlug\(collection\.slug\)\)/, "a discount names a built-in page by its slug, never by its record");

  // Every write of a collection or a product passes the rules, inside the repository's one transaction.
  assert.match(repository, /if \(kind === "collections"\) \{ value = saveCollection\(db, value as Collection, options\) as EntityMap\[K\]; return; \}/);
  // Since inventory and collections were combined, the stock rules (saveProduct) wrap the membership write.
  assert.match(repository, /if \(kind === "products"\) \{\s*const id = \(value as AdminProduct\)\.id;\s*saveProduct\(db, value as AdminProduct, options\.actor \?\? "Admin", product => \{ saveProductMembership\(db, product\); \}\);\s*value = entityGet\("products", id\) as EntityMap\[K\];\s*synchronizeProductSeo\(value as AdminProduct\);\s*return;\s*\}/);
  assert.match(repository, /function saveProductMembership\(db: Sqlite, product: AdminProduct\): AdminProduct \{/);
  assert.match(repository, /if \(kind === "collections"\) \{ removeCollection\(db, id\); return; \}/);
  assert.doesNotMatch(repository, /synchronizeCollection\(/, "the old sync wrote a second search listing for a built-in page");
  const save = repository.slice(repository.indexOf("function saveCollection("), repository.indexOf("function removeCollection("));
  for (const [rule, pattern] of [
    ["the fields are read by the shared check", /const read = readCollectionInput\(value\);\s+if \(read\.error !== undefined\) throw new Error\(read\.error\);/],
    ["a built-in page's record keeps its handle", /if \(previous && isBuiltInSlug\(previous\.slug\)\) \{\s+if \(input\.slug !== previous\.slug\) throw new Error\(/],
    ["no other collection takes a built-in page's handle", /\} else if \(isBuiltInSlug\(input\.slug\) && !\(options\.builtIn && !previous\)\) \{\s+throw new Error\(/],
    ["handles are unique", /if \(stored\.collections\.some\(collection => collection\.id !== input\.id && collection\.slug === input\.slug\)\) throw new Error\(/],
    ["a built-in page cannot be hidden", /if \(builtIn && input\.hidden\) throw new Error\(/],
    ["a built-in page cannot have conditions", /if \(builtIn && input\.rule\) throw new Error\(/],
    ["an automatic list is worked out on the server", /productIds: builtIn \|\| input\.rule \? previous\?\.productIds \?\? \[\] : input\.productIds\.filter\(id => known\.has\(id\)\),/],
    ["both sides are reconciled", /const next = reconcileMembership\(products, collections\);/],
    ["the search listing follows", /synchronizeCollectionSeo\(db, saved, previous, options\.seo \?\? null\);/],
    ["the old address can redirect", /synchronizeCollectionRedirects\(db, saved, previous, options\.redirect === true\);/],
  ]) assert.match(save, pattern, rule);
  const listing = repository.slice(repository.indexOf("function synchronizeCollectionSeo("), repository.indexOf("function synchronizeCollectionRedirects("));
  assert.match(listing, /const listings = entityList\("seoPages"\)\.filter\(page => page\.slug === path \|\| page\.slug === oldPath\);/, "the listing is found by its path, whatever its id");
  assert.match(listing, /for \(const other of listings\) if \(other !== page\) db\.prepare\("DELETE FROM entity_store WHERE kind='seoPages' AND id=\?"\)\.run\(other\.id\);/, "one search listing per address");
  assert.match(listing, /status: collection\.hidden \? "draft" : "published"/, "a hidden collection is noindex and out of the sitemap");
  const removal = repository.slice(repository.indexOf("function removeCollection("), repository.indexOf("type StorefrontLineInput ="));
  assert.match(removal, /if \(isBuiltInSlug\(collection\.slug\)\) throw new Error\(/);
  assert.match(removal, /const discountProblem = collectionDiscountProblem\(db, id\);\s+if \(discountProblem\) throw new Error\(discountProblem\);/, "a collection a discount names is not deleted");

  // The route hands a collection save its options, and still answers 401 before it reads a body.
  const route = read("src/app/api/admin/[resource]/route.ts");
  assert.match(route, /adminRepository\.upsert\("collections", body\.value as never, \{ builtIn: body\.builtIn === true, create: body\.create === true, seo: readSeoInput\(body\.seo\), redirect: body\.redirect === true \}\)/);
  for (const method of ["POST", "DELETE"]) {
    const handler = route.slice(route.indexOf(`export async function ${method}(`));
    assert.ok(handler.indexOf('{ status: 401 }') > 0 && handler.indexOf('{ status: 401 }') < handler.indexOf("request.json()"), `${method} answers 401 before it reads the body`);
  }
  assert.match(route, /normalizeRedirect\(body\.value, adminRepository\.list\("redirects"\)\)/, "Admin → SEO redirects pass the same checks as a collection's own redirect");

  for (const file of ["src/app/admin/collections/page.tsx", "src/app/admin/collections/new/page.tsx", "src/app/admin/collections/[id]/page.tsx"]) assert.equal(existsSync(resolve(root, file)), true, `${file} is missing`);
  assert.doesNotMatch(read("src/components/admin/repository-catalog-extras.tsx"), /RepositoryCollectionsScreen/, "the old drawer screen is replaced");
  assert.equal(COLLECTION_IMAGE_SIZE.width + "x" + COLLECTION_IMAGE_SIZE.height, "1200x630", "the collection image has the shape of a share preview");
});

// A node tree as the browser hands it to the Description editor's conversion: el(tag, attributes?, ...children).
const textNode = text => ({ nodeType: 3, nodeName: "#text", textContent: text });
const el = (tag, ...rest) => {
  const attributes = rest.length && rest[0] && typeof rest[0] === "object" && !("nodeType" in rest[0]) ? rest.shift() : {};
  return { nodeType: 1, nodeName: tag.toUpperCase(), childNodes: rest.map(child => typeof child === "string" ? textNode(child) : child), getAttribute: name => attributes[name] ?? null, style: attributes.style ?? {} };
};

test("the visual Description editor shows the stored text formatted and stores only the four tags the page can show", async () => {
  const { editorToStored, isAllowedLinkAddress, linkAddressError, sameStoredText, storedToEditorHtml, storedToPastedHtml } = await import("../src/lib/rich-text-editor.ts");
  const { richTextBlocks } = await import("../src/lib/safe-rich-text.ts");

  // Stored text to the editor's HTML: every block through the same sanitiser as the storefront.
  assert.equal(storedToEditorHtml("First <strong>bold</strong> line\nsecond line\n\n<h3>Made to last</h3>\nA <a href=\"/ring-sizing\">guide</a> and <em>more</em>."),
    "<p>First <strong>bold</strong> line<br>second line</p><h3>Made to last</h3><p>A <a href=\"/ring-sizing\" rel=\"noreferrer\">guide</a> and <em>more</em>.</p>");
  assert.equal(storedToEditorHtml("a & b < c \"q\""), "<p>a &amp; b &lt; c &quot;q&quot;</p>", "typed characters are shown as text");
  assert.equal(storedToEditorHtml("<a href=\"javascript:alert(1)\">x</a> <script>alert(1)</script>"), "<p><a href=\"#\" rel=\"noreferrer\">x</a> &lt;script&gt;alert(1)&lt;/script&gt;</p>");
  assert.equal(storedToEditorHtml("  \n\n "), "", "an empty Description is an empty editor, which shows its placeholder");
  assert.equal(storedToPastedHtml("one <em>line</em>"), "one <em>line</em>", "a pasted sentence joins the paragraph it is pasted into");
  assert.equal(storedToPastedHtml("one\n\ntwo"), "<p>one</p><p>two</p>");

  // What browsers write back, as the four tags.
  const stored = (...children) => editorToStored(el("div", ...children));
  assert.equal(stored(el("div", "abc ", el("b", "bold"), " ", el("i", "it")), el("div", el("br")), el("div", "next", el("br"), "line")), "abc <strong>bold </strong><em>it</em>\n\nnext\nline", "Chrome's <div>, <b>, <i> and <br>");
  assert.equal(stored(el("p", "Read the ", el("a", { href: "/ring-sizing" }, "guide", el("br")), "Second line.")), "Read the <a href=\"/ring-sizing\">guide</a>\nSecond line.", "Chrome's Shift+Enter after a link puts the <br> inside it; the link still ends before the break");
  assert.equal(stored(el("p", el("strong", "one", el("br"), "two"))), "<strong>one</strong>\n<strong>two</strong>", "bold carries on over a line break");
  assert.equal(stored(el("p", el("span", { style: { fontWeight: "bold" } }, "B"), " and ", el("span", { style: { fontStyle: "italic" } }, "I"), " and ", el("span", { style: { fontWeight: "700" } }, "7"))), "<strong>B</strong> and <em>I</em> and <strong>7</strong>", "Safari's styled spans");
  assert.equal(stored(el("b", { style: { fontWeight: "normal" } }, el("p", el("span", { style: { fontWeight: "400" } }, "Plain "), el("span", { style: { fontWeight: "700" } }, "Bold")), el("h2", "Head"))), "Plain <strong>Bold</strong>\n\n<h3>Head</h3>", "Google Docs wraps everything in a <b> that is not bold");
  for (const tag of ["h1", "h2", "h3", "h4", "h5", "h6"]) assert.equal(stored(el(tag, "Title")), "<h3>Title</h3>", `${tag} becomes the one heading the page has`);
  assert.equal(stored(el("h1", "Head", el("br"), "line")), "<h3>Head line</h3>", "a heading stays one line");
  assert.equal(stored(el("p", el("a", { href: "https://example.com/a?b=1&c=\"2\"" }, el("b", "bold link"), " rest"))), "<a href=\"https://example.com/a?b=1&c=%222%22\"><strong>bold link</strong> rest</a>", "a link keeps its address, and a quote cannot end the tag");
  assert.equal(stored(el("p", el("a", { href: "/ring-sizing" }, "guide"), " ", el("a", { href: "mailto:hi@example.com" }, "mail"), " ", el("a", { href: "#faq" }, "faq"))), "<a href=\"/ring-sizing\">guide</a> <a href=\"mailto:hi@example.com\">mail</a> <a href=\"#faq\">faq</a>");
  for (const href of ["javascript:alert(1)", "//evil.example", "data:text/html,x", "vbscript:x", ""]) assert.equal(stored(el("p", el("a", { href }, "text"))), "text", `a link to ${JSON.stringify(href)} keeps only its text`);
  assert.equal(stored(el("p", "x", el("img", { src: "x", onerror: "window.flag=1" }), el("script", "alert(1)"), el("style", "p{}"), el("u", "u"), el("span", { style: { color: "red" } }, "red"), el("font", "f"))), "xuredf", "images, scripts and styles are dropped; underline, colour and fonts keep only their text");
  assert.equal(stored(el("table", el("tr", el("td", "c1"), el("td", "c2"))), el("ul", el("li", "one"), el("li", "two"))), "c1\n\nc2\n\none\n\ntwo", "table cells and list items become paragraphs");
  assert.equal(stored(el("p", el("br")), el("p", "   "), el("h3", el("br")), el("div")), "", "empty paragraphs and headings are not stored");
  assert.equal(stored(el("p", "two\u00a0\u00a0spaces\u00a0")), "two spaces", "the non-breaking spaces a browser writes for typed spaces are plain spaces");
  assert.equal(stored(el("strong", "a ", el("strong", "b"), " ", el("em", "c"))), "<strong>a b <em>c</em></strong>", "formatting is not nested twice, nor split around a space");
  assert.equal(stored("bare text ", el("strong", "b"), el("p", "para"), "tail"), "bare text <strong>b</strong>\n\npara\n\ntail", "text typed straight into an empty editor is a paragraph");
  assert.equal(stored(el("p", el("strong", " "), "x")), "x", "whitespace alone is never bold");

  // Stored text survives the editor unchanged: what the storefront shows is the same after stored → editor → stored.
  const browserTree = html => {
    // Enough of an HTML reader for the editor's own output.
    const root = el("div"); const stack = [root];
    for (const [, close, open, attrs, text] of html.matchAll(/<\/([a-z0-9]+)>|<([a-z0-9]+)((?:\s+[a-z-]+="[^"]*")*)\s*\/?>|([^<]+)/g)) {
      const top = stack[stack.length - 1];
      if (close) { stack.pop(); continue; }
      if (open) { const found = Object.fromEntries([...(attrs ?? "").matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value.replace(/&quot;/g, "\"").replace(/&amp;/g, "&")])); const node = el(open, found); top.childNodes.push(node); if (open !== "br") stack.push(node); continue; }
      top.childNodes.push(textNode(text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&")));
    }
    return root;
  };
  const samples = [
    "First <strong>bold</strong> line\nsecond line\r\n\r\n<h3>Made to last</h3>\nA <a href=\"/ring-sizing\">guide</a> and <em>more</em>.\n\n\n\nLast.",
    "a & b < c > d \"q\" 'r' <b>not a tag here</b>",
    "<a href=\"/a?b=1&c=2\">x</a> and <a href=\"javascript:alert(1)\">y</a>",
    ...Object.values(collectionContent).flatMap(content => content.description ? [content.description.join("\n\n")] : []),
  ];
  assert.ok(samples.length >= 4, "the collection pages' own descriptions are among the samples");
  for (const sample of samples) {
    const back = editorToStored(browserTree(storedToEditorHtml(sample)));
    assert.deepEqual(richTextBlocks(back), richTextBlocks(sample), `the editor changes nothing the page shows: ${sample.slice(0, 40)}`);
    assert.equal(sameStoredText(back, sample), true);
  }
  assert.equal(sameStoredText("a\r\n\r\nb", "a\n\nb"), true, "another spelling of the same text is not a change");
  assert.equal(sameStoredText("a", "b"), false);

  // The link dialog takes the addresses the storefront keeps, and refuses the rest in words.
  for (const href of ["https://example.com", "http://example.com/x", "mailto:hi@example.com", "#faq", "/collections/engagement"]) assert.equal(linkAddressError(href), null, href);
  for (const href of ["", "javascript:alert(1)", "//evil.example", "example.com", "https://", "data:text/html,x"]) assert.match(linkAddressError(href) ?? "", /\w/, `${JSON.stringify(href)} is refused`);
  assert.equal(isAllowedLinkAddress("/a"), true);
  assert.equal(isAllowedLinkAddress("//a"), false);

  // The screen uses the conversion for every read and every paste, and never inserts pasted HTML as it came.
  const editor = read("src/components/admin/collections/description-editor.tsx");
  assert.match(editor, /onChange\(editorToStored\(element\)\)/, "every change is read back as stored text");
  assert.match(editor, /const \[initialMarkup\] = useState\(\(\) => \(\{ __html: storedToEditorHtml\(value\) \}\)\);/, "the content is rendered from one object for the editor's whole life");
  assert.match(editor, /dangerouslySetInnerHTML=\{initialMarkup\}/, "a new object on each render makes the React bundled with Next write innerHTML again, wiping what was typed");
  assert.doesNotMatch(editor, /<form\b/, "the editor sits inside the collection's form: a form of its own would save the collection when it is submitted");
  assert.match(editor, /if \(key === "k"\) \{ event\.preventDefault\(\); event\.stopPropagation\(\); openLink\(\); \}/, "Ctrl+K in the text adds a link instead of opening the admin search");
  assert.match(editor, /editorToStored\(new DOMParser\(\)\.parseFromString\(html, "text\/html"\)\.body\)/, "pasted HTML is read in an inert document");
  const inserts = [...editor.matchAll(/execCommand\("insertHTML", false, ([^;]+)\);/g)].map(match => match[1]);
  assert.ok(inserts.length >= 2);
  for (const argument of inserts) assert.match(argument, /^(?:storedToPastedHtml\(stored\)|`<a href="\$\{escapeAttribute\(href\)\}">\$\{escapeAttribute\(href\)\}<\/a>`)\)?$/, `insertHTML only inserts converted text: ${argument}`);
  assert.doesNotMatch(read("src/components/admin/collections/collection-editor.tsx"), /RichTextField/, "the collection editor uses the visual editor");
  assert.match(read("src/components/admin/connected-product-editor.tsx"), /export function RichTextField/, "the product editor keeps its own field");
});

test("the collection editor's item grid filters by status, sorts and pages, and the editor counts only real changes", async () => {
  const { COLUMNS, DEFAULT_ITEM_STATUSES, clampColumns, itemsView, perPageChoice, statusFilterLabel } = await import("../src/lib/collection-items-view.ts");
  const items = Array.from({ length: 45 }, (_, index) => ({ id: `p${index}`, name: `Ring ${String.fromCharCode(65 + (index * 7) % 26)}${index}`, priceUsd: 1000 + (index * 37) % 500, status: index % 15 === 0 ? "archived" : index % 4 === 0 ? "draft" : "active", siteOrder: (index * 11) % 45 }));
  const view = options => itemsView(items, { statuses: DEFAULT_ITEM_STATUSES, sort: "featured", perPage: 60, page: 1, featured: "site-order", ...options });

  assert.deepEqual([...DEFAULT_ITEM_STATUSES], ["active", "draft"], "archived products are left out until the filter is cleared");
  const shown = view({});
  assert.equal(shown.total, 45);
  assert.equal(shown.matching, items.filter(item => item.status !== "archived").length);
  assert.ok(shown.items.every(item => item.status !== "archived"));
  assert.equal(view({ statuses: [] }).matching, 45, "no status chosen shows every status");
  assert.equal(view({ statuses: ["archived"] }).items.every(item => item.status === "archived"), true);

  const ids = list => list.items.map(item => item.id);
  assert.deepEqual(ids(view({ statuses: [] })), [...items].sort((a, b) => a.siteOrder - b.siteOrder).map(item => item.id), "Featured is the order the site lists products in");
  assert.deepEqual(ids(view({ statuses: [], featured: "given" })), items.map(item => item.id), "Featured on a built-in page is the order its rule gives");
  const names = list => list.items.map(item => item.name);
  assert.deepEqual(names(view({ statuses: [], sort: "title-asc" })), [...items].map(item => item.name).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true })));
  assert.deepEqual(names(view({ statuses: [], sort: "title-desc" })), names(view({ statuses: [], sort: "title-asc" })).reverse());
  const prices = list => list.items.map(item => item.priceUsd);
  assert.deepEqual(prices(view({ statuses: [], sort: "price-asc" })), [...prices(view({ statuses: [] }))].sort((a, b) => a - b));
  assert.deepEqual(prices(view({ statuses: [], sort: "price-desc" })), [...prices(view({ statuses: [] }))].sort((a, b) => b - a));

  const paged = view({ statuses: [], perPage: 20, page: 2 });
  assert.equal(paged.pageCount, 3);
  assert.equal(paged.items.length, 20);
  assert.equal(view({ statuses: [], perPage: 20, page: 3 }).items.length, 5);
  assert.equal(view({ statuses: [], perPage: 20, page: 9 }).page, 3, "a page past the end is the last page");
  assert.equal(view({ statuses: [], perPage: 20, page: 0 }).page, 1);
  assert.equal(view({ statuses: [], perPage: 100 }).pageCount, 1);
  assert.equal(view({ statuses: [], perPage: 7 }).perPage, 60, "a page size that is not offered is the default, 60");
  assert.deepEqual([20, 60, 100, 5, "x"].map(perPageChoice), [20, 60, 100, 60, 60]);
  assert.equal(itemsView([], { statuses: [], sort: "featured", perPage: 60, page: 4, featured: "given" }).page, 1, "an empty collection has one empty page");

  assert.deepEqual([1, 2, 4, 6, 9, "x", 3.6].map(clampColumns), [COLUMNS.min, 2, 4, 6, COLUMNS.max, COLUMNS.initial, 4]);
  assert.equal(statusFilterLabel(["active", "draft"]), "Status: Active and Draft");
  assert.equal(statusFilterLabel(["archived"]), "Status: Archived");
  assert.equal(statusFilterLabel(["active", "draft", "archived"]), "", "every status is no filter");
  assert.equal(statusFilterLabel([]), "");

  // The editor: a collection opened and left alone is not unsaved, and a link in the description is not a way out.
  const screen = read("src/components/admin/collections/collection-editor.tsx");
  assert.match(screen, /JSON\.stringify\(restA\) === JSON\.stringify\(restB\) && sameStoredText\(aboutA, aboutB\)/, "the Description counts as changed only when the page would show it differently");
  assert.match(screen, /aboutSaved \|\| !sameStoredText\(form\.about, baseline\.about\)/, "a built-in page's paragraphs from code are saved only once edited");
  assert.match(screen, /anchor\.closest\("\[data-description-editor\]"\)/, "a link inside the description does not ask about leaving");
  assert.match(screen, /event\.key\.toLowerCase\(\) === "s"/, "Ctrl+S saves");
  const admin = read("src/lib/collection-admin.ts");
  assert.match(admin, /export function duplicateCollectionEditorData\(key: string\)/);
  assert.match(admin, /siteOrder \}\)\)/, "each product carries its place in the site's order");
});

// ── end of the collection tests ──

test("collection URLs carry the filters, the shape and the sort, and read old quiz links", () => {
  const read = query => readFilters(new URLSearchParams(query));
  assert.deepEqual(read(""), []);
  assert.deepEqual(read("filter=Rose+Gold&filter=White%20Gold"), ["Rose Gold", "White Gold"], "repeated keys, in the order chosen");
  assert.deepEqual(read("setting=Halo"), ["Halo"], "the homepage quiz link still filters");
  assert.deepEqual(read("filter=Platinum&setting=Halo"), ["Platinum", "Halo"]);
  assert.deepEqual(read("filter=Halo&setting=Halo&filter=Halo"), ["Halo"], "repeats are dropped");
  assert.deepEqual(read("filter=&filter=%20&setting="), [], "blank values are dropped");
  assert.deepEqual(read("filter=1%E2%80%931.5ct&filter=%243%2C000%E2%80%93%245%2C000&filter=2ct%2B"), ["1–1.5ct", "$3,000–$5,000", "2ct+"], "labels with dashes, $, commas and + survive");

  for (const sort of ["featured", "low", "high", "rating"]) assert.equal(parseSort(sort), sort);
  for (const value of [null, undefined, "", "LOW", "price", "low "]) assert.equal(parseSort(value), undefined, `parseSort(${JSON.stringify(value)})`);

  assert.equal(collectionSearch("", { filters: [] }), "");
  assert.equal(collectionSearch("page=3&shape=Oval&sort=high&setting=Halo", { filters: [] }), "", "every key the page owns is rewritten");
  assert.equal(collectionSearch("", { filters: ["Rose Gold", "2ct+"], shape: "Oval", sort: "high", page: 2 }), "?filter=Rose+Gold&filter=2ct%2B&shape=Oval&sort=high&page=2", "fixed order: filter, shape, sort, page");
  assert.equal(collectionSearch("", { filters: ["Halo"], page: 1 }), "?filter=Halo", "page 1 is left out");
  assert.equal(collectionSearch("utm_source=mail&setting=Halo", { filters: ["Halo"], page: 2 }), "?utm_source=mail&filter=Halo&page=2", "other parameters stay; setting becomes a filter");
  const view = { filters: ["Rose Gold", "$3,000–$5,000", "VS"], shape: "Pear", sort: "rating", page: 4 };
  const back = new URLSearchParams(collectionSearch("", view));
  assert.deepEqual(readFilters(back), view.filters, "filters round-trip");
  assert.deepEqual([back.get("shape"), parseSort(back.get("sort")), back.get("page")], ["Pear", "rating", "4"]);
});
test("diamond sizes run from 0.50ct to 5.00ct and a product offers only the sizes the admin priced", () => {
  assert.deepEqual([...DIAMOND_SIZES], ["0.50ct", "0.75ct", "1.00ct", "1.50ct", "2.00ct", "2.50ct", "3.00ct", "3.50ct", "4.00ct", "4.50ct", "5.00ct"]);
  const prices = { "0.50ct": 1500, "1.00ct": 2500, "2.00ct": 4800 };
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizePrices: prices }), undefined, "older records have no switch and offer no sizes");
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: false, diamondSizePrices: prices }), undefined);
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: true }), undefined, "the product's own carat alone is not a choice");
  assert.deepEqual(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: true, diamondSizePrices: prices }), [
    { carat: "0.50ct", usdPrice: 1500 }, { carat: "1.00ct", usdPrice: 2500 }, { carat: "1.70ct", usdPrice: 3999 }, { carat: "2.00ct", usdPrice: 4800 },
  ], "the product's own carat is listed in size order at the product price");
  assert.deepEqual(diamondSizeChoices({ carat: "1ct", priceUsd: 2400, diamondSizeOptions: true, diamondSizePrices: prices }), [
    { carat: "0.50ct", usdPrice: 1500 }, { carat: "1ct", usdPrice: 2400 }, { carat: "2.00ct", usdPrice: 4800 },
  ], "a standard size equal to the product's own carat is replaced by it");
  assert.equal(caratValue("1.00ct"), 1);
  assert.ok(Number.isNaN(caratValue("ct")));
});

test("the admin cannot save diamond size settings that would charge the wrong amount", () => {
  const valid = { carat: "1.00ct", priceUsd: 2400, diamondSizeOptions: true, diamondSizePrices: { "0.50ct": 1500, "2.00ct": 4800 } };
  assert.equal(diamondSizeError(valid), null);
  assert.equal(diamondSizeError({ carat: "1.00ct", priceUsd: 2400 }), null, "older records without the fields still save");
  assert.equal(diamondSizeError({ ...valid, diamondSizeOptions: false, diamondSizePrices: { "0.50ct": 9999 } }), null, "prices are kept while the switch is off");
  for (const [change, message] of [
    [{ diamondSizeOptions: "yes" }, /on or off/],
    [{ diamondSizePrices: [] }, /list of sizes/],
    [{ diamondSizePrices: { "6.00ct": 9000 } }, /6\.00ct is not one of the diamond sizes/],
    [{ diamondSizePrices: { "2.00ct": 0 } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": -1 } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": "4800" } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": 2_000_000 } }, /1,000,000/],
    [{ diamondSizePrices: {} }, /at least one diamond size/],
    [{ carat: "" }, /Set Carat/],
    [{ priceUsd: 0 }, /product price/],
    [{ diamondSizePrices: { "0.50ct": 2400, "2.00ct": 4800 } }, /1\.00ct price must be higher than the 0\.50ct price/],
    [{ diamondSizePrices: { "0.50ct": 1500, "2.00ct": 2000 } }, /2\.00ct price must be higher than the 1\.00ct price/],
  ]) {
    assert.match(diamondSizeError({ ...valid, ...change }) ?? "", message, JSON.stringify(change));
  }
  assert.match(read("src/app/api/admin/[resource]/route.ts"), /const sizeError = diamondSizeError\(value\);/, "the admin API must run the same check as the editor");
});

test("a sized product charges its size price plus the metal surcharge, everywhere it is priced", () => {
  const product = { usdPrice: 2400, diamondSizes: [{ carat: "0.50ct", usdPrice: 1500 }, { carat: "1.00ct", usdPrice: 2400 }, { carat: "2.00ct", usdPrice: 4800 }] };
  assert.equal(productPrice(product, "18ct Yellow Gold", "1.00ct"), 2400);
  assert.equal(productPrice(product, "18ct Yellow Gold", "0.50ct"), 1500, "a smaller size costs less than the product price");
  assert.equal(productPrice(product, "Platinum", "2.00ct"), 4982, "2.00ct is the admin's price plus the platinum surcharge, without the old 813");
  assert.equal(productPrice(product, "18ct Rose Gold", "2.00ct"), 4859);
  assert.equal(metalSurcharge("18ct White Gold"), 0);
  assert.match(repository, /price: productPrice\(offer, metal, carat\)/, "checkout must price a sized product on the server");
  assert.match(repository, /diamondSizes: diamondSizeChoices\(product\)/, "the product page must receive the sizes");
});

test("the bag keeps one line per product, metal and diamond size, and stock is counted per product and metal", () => {
  const line = { slug: "aaria-cathedral-oval", metal: "Platinum", carat: "1.00ct" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line }));
  assert.notEqual(cartLineKey(line), cartLineKey({ ...line, carat: "2.00ct" }));
  assert.notEqual(cartLineKey(line), cartLineKey({ ...line, metal: "18ct Rose Gold" }));
  assert.notEqual(cartLineKey({ slug: "a|b", metal: "c", carat: "d" }), cartLineKey({ slug: "a", metal: "b|c", carat: "d" }));
  const cart = read("src/components/commerce/cart-store.tsx");
  assert.match(cart, /const key = cartLineKey\(product\);/);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    const source = read(file);
    assert.doesNotMatch(source, /(updateQuantity|removeItem)\(item\.slug/, `${file} must change bag lines by key`);
    assert.match(source, /key=\{item\.key\}/, `${file} must key bag lines by product, metal and size`);
  }
  // Checkout hands every line to the one function that changes stock, which writes each product once.
  assert.doesNotMatch(repository, /products\.forEach\(item => put\(db, "products"/, "two lines of one product must not overwrite each other's stock");
  assert.match(repository, /changeStock\(db, \{ event: "Order placed", actor: placedBy \?\? CHECKOUT_ACTOR, orderId: order\.id, orderCode: order\.code \}, products\.map\(item => \(\{ productId: item\.product\.id, metal: item\.metal, available: -item\.quantity, committed: item\.quantity \}\)\)\);/);
  assert.match(repository, /hsnCode: hsnForProduct\(item\.product, settings\), metal: item\.metal \}\)\), subtotal,/, "checkout writes the metal on each order line");
  assert.match(inventoryStore, /const own = merged\.filter\(change => change\.productId === productId\);\s*const offered = offeredMetals\(product\);\s*const record = applyStockChanges\(product, offered, own\);\s*keepInPlace\(db, record\);/, "one record per product, with every metal's change in it");
  assert.doesNotMatch(repository, /stockByMetal:|stock: (product\.)?stock\s*[-+]/, "the repository itself never writes a quantity");

  const ring = { stock: 9, stockByMetal: { "18K Yellow Gold": 5, "18K Rose Gold": 4 } };
  const sold = mergeStockChanges([
    { productId: "ring", metal: "18K Yellow Gold", available: -1, committed: 1 },
    { productId: "ring", metal: "18K Rose Gold", available: -2, committed: 2 },
    { productId: "ring", metal: "18K Yellow Gold", available: -1, committed: 1 },
    { productId: "band", metal: "18K Yellow Gold", available: -1, committed: 1 },
  ]);
  assert.deepEqual(sold, [
    { productId: "ring", metal: "18K Yellow Gold", available: -2, committed: 2 },
    { productId: "ring", metal: "18K Rose Gold", available: -2, committed: 2 },
    { productId: "band", metal: "18K Yellow Gold", available: -1, committed: 1 },
  ], "two ring sizes of one metal are one change, another metal and another product are their own");
  const record = applyStockChanges(ring, ["18K Yellow Gold", "18K Rose Gold"], sold.filter(change => change.productId === "ring"));
  assert.deepEqual(record.stockByMetal, { "18K Yellow Gold": 3, "18K Rose Gold": 2 }, "both metals land in the product's one record");
  assert.equal(record.stock, 5);
  assert.deepEqual(ring.stockByMetal, { "18K Yellow Gold": 5, "18K Rose Gold": 4 }, "the stored record is not changed in place");
});

const offeredIn = product => metalChoices(product).map(choice => choice.name);
const orderMetal = item => orderLineMetal(item, parseMetal, "18K Yellow Gold");

test("inventory rows: one per offered metal, starting from the old stock number, and a removed metal keeps its pieces", () => {
  const old = { metal: ["18ct Rose Gold"], stock: 5 };
  const offered = offeredIn(old);
  assert.deepEqual(offered, ["18K Rose Gold", "18K Yellow Gold", "18K White Gold", "Platinum (950)"]);
  assert.deepEqual(inventoryRows(old, offered).map(row => [row.metal, row.offered, row.available, row.committed, row.onHand, row.status]), offered.map(metal => [metal, true, 5, 0, 5, "In stock"]), "a product without metal prices has four rows that each start with its stock");
  assert.equal(stockTotal(old, offered), 20);

  const tracked = { metal: ["18K Yellow Gold", "18K Rose Gold", "Silver (925)"], metalPrices: { "18K Yellow Gold": 0, "18K Rose Gold": 40, "Silver (925)": -300 }, stock: 999, stockByMetal: { "18K Yellow Gold": 3, "18K Rose Gold": -2, "Platinum (950)": 4, "10K White Gold": 0 } };
  const own = offeredIn(tracked);
  assert.deepEqual(own, ["18K Yellow Gold", "18K Rose Gold", "Silver (925)"]);
  assert.deepEqual(inventoryRows(tracked, own, { "18K Yellow Gold": 2, "14K White Gold": 1 }).map(row => [row.metal, row.offered, row.available, row.committed, row.onHand, row.status]), [
    ["18K Yellow Gold", true, 3, 2, 5, "Low"],
    ["18K Rose Gold", true, -2, 0, -2, "Out of stock"],
    ["Silver (925)", true, 0, 0, 0, "Out of stock"],
    ["Platinum (950)", false, 4, 0, 4, "No longer offered"],
    ["14K White Gold", false, 0, 1, 1, "No longer offered"],
  ], "its own numbers, 0 for a metal added later, and a row for a removed metal until Available and Committed are both 0");
  assert.equal(stockTotal(tracked, own), 3, "the offered metals added up, a negative counted as 0, a removed metal left out");
  assert.deepEqual(storedAvailable(tracked, own), tracked.stockByMetal);

  for (const [stock, expected] of [["7.9", 7], [7.9, 7], [-3, -3], [null, 0], [undefined, 0], ["many", 0], [Infinity, 0], [5e9, STOCK_LIMIT]]) assert.equal(wholeQuantity(stock), expected, `stock ${String(stock)}`);
  assert.equal(stockTotal({ stock: -3 }, offered), 0);
  assert.equal(inventoryKey("prod-002", "18K Rose Gold"), "prod-002::18K Rose Gold");
});

test("the status of an inventory row is decided in one place", () => {
  const status = (available, settings = {}, offered = true) => inventoryStatus({ offered, available }, settings);
  assert.equal(status(0), "Out of stock");
  assert.equal(status(-2), "Out of stock");
  assert.equal(status(0, { continueSelling: true }), "Made to order");
  assert.equal(status(-2, { continueSelling: true }), "Made to order");
  assert.equal(status(3, { continueSelling: true }), "Low", "a made-to-order piece with stock is counted like any other");
  assert.equal(status(1), "Low");
  assert.equal(status(4), "Low", "below the alert level of 5");
  assert.equal(status(5), "In stock", "at the alert level");
  assert.equal(status(1, { lowStockAt: 2 }), "Low");
  assert.equal(status(2, { lowStockAt: 2 }), "In stock");
  assert.equal(status(1, { lowStockAt: 1 }), "In stock");
  assert.equal(status(1, { lowStockAt: 0 }), "In stock", "0 means never low");
  assert.equal(status(999, { lowStockAt: 1000 }), "Low");
  for (const lowStockAt of [-1, 2.5, "3", 1001, null]) assert.equal(lowStockLevel({ lowStockAt }), LOW_STOCK_DEFAULT, `an unusable alert level (${String(lowStockAt)}) falls back to 5`);
  assert.equal(LOW_STOCK_DEFAULT, 5);
  for (const available of [9, 0, -1]) assert.equal(status(available, { continueSelling: true }, false), "No longer offered");
});

test("a metal can be bought with stock, or without it when the product keeps selling", () => {
  for (const [available, continueSelling, expected] of [[1, false, true], [0, false, false], [-1, false, false], [1, true, true], [0, true, true], [-1, true, true], [0, undefined, false], [0, "yes", false], [0, 1, false]]) {
    assert.equal(canBuy(available, continueSelling), expected, `${available} available, continue selling ${String(continueSelling)}`);
  }
  const offered = ["18K Yellow Gold", "18K Rose Gold", "Platinum (950)"];
  const product = { stockByMetal: { "18K Yellow Gold": 0, "18K Rose Gold": 2, "Platinum (950)": -1, "Silver (925)": 0 } };
  assert.deepEqual(soldOutMetals(product, offered), ["18K Yellow Gold", "Platinum (950)"]);
  assert.deepEqual(soldOutMetals({ ...product, continueSelling: true }, offered), []);
  assert.equal(productAvailability(product, offered), "InStock");
  assert.equal(productAvailability({ stockByMetal: { "18K Yellow Gold": 0, "Silver (925)": 9 } }, offered), "OutOfStock", "a metal that is not offered does not count");
  assert.equal(productAvailability({ stockByMetal: {}, continueSelling: true }, offered), "BackOrder");
  assert.equal(productAvailability({ stock: 0 }, offered), "OutOfStock");
  assert.equal(productAvailability({ stock: 2 }, offered), "InStock");
});

test("the metal of an order line is its metal, or the metal in its variant text, or the product's first metal", () => {
  assert.equal(orderLineMetal({ variant: "1.00ct · 18K Yellow Gold · Solitaire", metal: "Platinum (950)" }, parseMetal, "18K Rose Gold"), "Platinum (950)", "the metal field comes first");
  assert.equal(orderLineMetal({ variant: "1.10ct · 18ct Rose Gold" }, parseMetal, "18K Yellow Gold"), "18K Rose Gold", "a seeded order's older metal name");
  assert.equal(orderLineMetal({ variant: "1.00ct · 18K Yellow Gold · Solitaire · Ring size 7 (US)" }, parseMetal, "Platinum (950)"), "18K Yellow Gold", "an order from checkout");
  assert.equal(orderLineMetal({ variant: "1.50ct · Platinum" }, parseMetal, "18K Yellow Gold"), "Platinum (950)");
  assert.equal(orderLineMetal({ variant: "1.00ct · Solitaire" }, parseMetal, "18K White Gold"), "18K White Gold", "no metal in the text");
  assert.equal(orderLineMetal({ variant: "1.00ct · 18K Yellow Gold", metal: "Brass" }, parseMetal, "Platinum (950)"), "18K Yellow Gold", "an unknown metal field is not trusted");
  assert.equal(orderLineMetal({ variant: "" }, parseMetal), undefined, "a deleted product has no first metal");
});

test("Committed counts pending, processing and crafting orders, per product and metal", () => {
  const order = (id, status, items) => ({ id, code: `GM-${id}`, status, items });
  const item = (productId, variant, qty, metal) => ({ productId, variant, qty, lineTotal: 100, hsnCode: "7113", metal });
  const orders = [
    order("1", "Pending", [item("ring", "1.10ct · 18ct Rose Gold", 1)]),
    order("2", "Processing", [item("ring", "1.00ct · 18K Rose Gold · Solitaire · Ring size 6 (US)", 2, "18K Rose Gold"), item("ring", "1.00ct · 18K Rose Gold · Solitaire · Ring size 7 (US)", 1, "18K Rose Gold"), item("ring", "1.00ct · Platinum (950) · Solitaire · Ring size 7 (US)", 1, "Platinum (950)")]),
    order("3", "Crafting", [item("band", "0.80ct · 18ct White Gold", 4)]),
    order("4", "Shipped", [item("ring", "1.10ct · 18ct Rose Gold", 8)]),
    order("5", "Delivered", [item("ring", "1.10ct · 18ct Rose Gold", 8)]),
    order("6", "Cancelled", [item("ring", "1.10ct · 18ct Rose Gold", 8)]),
  ];
  const committed = committedByProduct(orders, orderMetal);
  assert.deepEqual([...committed], [["ring", { "18K Rose Gold": 4, "Platinum (950)": 1 }], ["band", { "18K White Gold": 4 }]]);
  assert.deepEqual(OPEN_ORDER_STATUSES, ["Pending", "Processing", "Crafting"]);
  for (const status of ["Pending", "Processing", "Crafting"]) assert.equal(isOpenOrder(status), true, status);
  for (const status of ["Shipped", "Delivered", "Cancelled", undefined, ""]) assert.equal(isOpenOrder(status), false, String(status));
  assert.deepEqual(orderQuantities(orders[1].items, orderMetal), [{ productId: "ring", metal: "18K Rose Gold", quantity: 3 }, { productId: "ring", metal: "Platinum (950)", quantity: 1 }], "two ring sizes of one metal are one entry");
  assert.deepEqual(committedHolds(orders, orderMetal).get(inventoryKey("ring", "18K Rose Gold")), [
    { orderId: "1", code: "GM-1", status: "Pending", quantity: 1 },
    { orderId: "2", code: "GM-2", status: "Processing", quantity: 3 },
  ], "the open orders that hold the pieces");
  assert.equal(committedHolds(orders, orderMetal).has(inventoryKey("ring", "18K Yellow Gold")), false);
});

test("an adjustment needs a reason that fits its direction, and may not leave less than nothing on hand", () => {
  const row = { available: 5, committed: 1 };
  const error = (request, current = row) => { const check = checkAdjustment(request, current); assert.equal(check.ok, false, JSON.stringify(request)); return check.error; };
  assert.deepEqual(ADJUSTMENT_REASONS.map(reason => [reason.name, reason.direction]), [["Stock received", "up"], ["Returned by customer", "up"], ["Stock count correction", "both"], ["Damaged", "down"], ["Lost or stolen", "down"], ["Sample or gift", "down"], ["Other", "both"]]);
  for (const reason of ADJUSTMENT_REASONS) {
    const note = reason.name === "Other" ? "Found in the safe" : "";
    for (const amount of [2, -2]) {
      const check = checkAdjustment({ reason: reason.name, amount, note }, row);
      const allowed = reason.direction === "both" || (reason.direction === "up") === (amount > 0);
      assert.equal(check.ok, allowed, `${reason.name} by ${amount}`);
      if (check.ok) assert.deepEqual(check, { ok: true, reason: reason.name, note, change: amount, available: 5 + amount, onHand: 6 + amount });
      else assert.match(check.error, amount > 0 ? /takes stock off, so it cannot raise Available/ : /adds stock, so it cannot lower Available/);
    }
  }
  assert.match(error({ reason: "Restock", amount: 1 }), /^Choose a reason for this change\.$/);
  assert.match(error({ amount: 1 }), /^Choose a reason/);
  assert.match(error({ reason: "Stock received", amount: 0 }), /^Enter an amount other than 0\.$/);
  for (const amount of [1.5, "3", NaN, Infinity]) assert.match(error({ reason: "Stock received", amount }), /^Enter the amount as a whole number/, String(amount));
  assert.match(error({ reason: "Stock received" }), /^Enter either an amount to adjust by or a new Available quantity\.$/);
  assert.match(error({ reason: "Stock received", amount: 1, newAvailable: 6, seenAvailable: 5 }), /^Enter either an amount/);
  assert.match(error({ reason: "Stock received", amount: STOCK_LIMIT }), /^Available must stay between -100,000 and 100,000\.$/, "over the limit");
  assert.equal(checkAdjustment({ reason: "Stock received", amount: STOCK_LIMIT - 5 }, row).ok, true, "exactly at the limit");
  assert.match(error({ reason: "Stock count correction", newAvailable: STOCK_LIMIT + 1, seenAvailable: 5 }), /^Available must stay between/);

  assert.deepEqual(checkAdjustment({ reason: "Stock count correction", newAvailable: 8, seenAvailable: 5 }, row), { ok: true, reason: "Stock count correction", note: "", change: 3, available: 8, onHand: 9 });
  assert.deepEqual(checkAdjustment({ reason: "Stock count correction", newAvailable: 8, seenAvailable: 4 }, row), { ok: false, stale: true, error: "Available changed to 5 while you were editing. Check the numbers and try again." }, "a new Available typed against an older number is refused");
  assert.match(error({ reason: "Stock count correction", newAvailable: 8 }), /^Send the Available quantity you were looking at/);
  assert.match(error({ reason: "Stock count correction", newAvailable: 5, seenAvailable: 5 }), /^Available is already 5\.$/);
  assert.match(error({ reason: "Stock count correction", newAvailable: 2.5, seenAvailable: 5 }), /^Enter the new Available as a whole number\.$/);
  assert.match(error({ reason: "Stock received", newAvailable: 3, seenAvailable: 5 }), /adds stock, so it cannot lower Available/, "a new Available has a direction too");
  assert.equal(checkAdjustment({ reason: "Stock received", amount: 3 }, row).stale, undefined, "an amount is applied to the stored number as it is");

  assert.equal(checkAdjustment({ reason: "Damaged", amount: -6 }, row).ok, true, "down to nothing on hand");
  assert.match(error({ reason: "Damaged", amount: -7 }), /^That would leave On hand at -1\./);
  assert.match(error({ reason: "Damaged", amount: -6 }, { available: 5, committed: 0 }), /^That would leave On hand at -1\./);
  assert.equal(checkAdjustment({ reason: "Stock received", amount: 1 }, { available: -3, committed: 0 }).ok, true, "raising a made-to-order piece that is below 0 is allowed");

  assert.match(error({ reason: "Other", amount: 1 }), /^Add a note saying what happened when the reason is "Other"\.$/);
  assert.match(error({ reason: "Other", amount: 1, note: "   " }), /^Add a note/);
  assert.equal(checkAdjustment({ reason: "Other", amount: 1, note: "  Stock take  " }, row).note, "Stock take");
  assert.equal(NOTE_MAX_LENGTH, 200);
  assert.equal(checkAdjustment({ reason: "Damaged", amount: -1, note: "x".repeat(200) }, row).ok, true);
  assert.match(error({ reason: "Damaged", amount: -1, note: "x".repeat(201) }), /^The note can be up to 200 characters\.$/);
  for (const note of ["two\nlines", "tab\there", "bell\u0007", "nul\u0000", "sep\u2028arator"]) assert.match(error({ reason: "Damaged", amount: -1, note }), /^The note must be one line of plain text\.$/, JSON.stringify(note));
  assert.match(error({ reason: "Damaged", amount: -1, note: 5 }), /^The note must be text\.$/);
});

test("checkout counts stock per product and metal", () => {
  const line = (metal, quantity, available, extra = {}) => ({ productId: "ring", name: "Kavya Cushion Glow", metal, quantity, available, ...extra });
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 1)]), null);
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 2), line("18K White Gold", 1, 2)]), null, "two ring sizes of one metal are added together");
  assert.equal(checkoutStockProblem([line("18K White Gold", 2, 3), line("18K White Gold", 2, 3)]), "Only 3 of Kavya Cushion Glow in 18K White Gold can be ordered.");
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 0)]), "Kavya Cushion Glow in 18K White Gold is sold out.");
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, -2)]), "Kavya Cushion Glow in 18K White Gold is sold out.");
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 1), line("18K Rose Gold", 1, 1)]), null, "another metal is counted on its own");
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 1), line("18K Rose Gold", 2, 1)]), "Only 1 of Kavya Cushion Glow in 18K Rose Gold can be ordered.");
  assert.equal(checkoutStockProblem([line("18K White Gold", 1, 1), { ...line("18K White Gold", 1, 1), productId: "band", name: "Mira Diamond Band" }]), null, "another product is counted on its own");
  assert.equal(checkoutStockProblem([line("18K White Gold", 3, 0, { continueSelling: true })]), null, "a made-to-order piece is accepted with nothing in stock");
  assert.equal(checkoutStockProblem([line("18K White Gold", 3, 0, { continueSelling: "yes" })]), "Kavya Cushion Glow in 18K White Gold is sold out.");
  assert.match(repository, /const problem = checkoutStockProblem\(selections\.map\(\(\{ product, metal, quantity \}\) => \(\{ productId: product\.id, name: product\.name, metal, quantity, available: storedAvailable\(product, offeredMetals\(product\)\)\[metal\] \?\? 0, continueSelling: product\.continueSelling \}\)\)\);\s*if \(problem\) throw new Error\(problem\);/);
  assert.doesNotMatch(repository, /no longer has enough stock available/);
});

test("a product write keeps the stored quantities, and a new product's opening stock is checked", () => {
  const stored = { stock: 4, stockByMetal: { "18K Yellow Gold": 3, "18K Rose Gold": 1, "Platinum (950)": -2 } };
  const posted = { name: "Renamed", stock: 999, stockByMetal: { "18K Yellow Gold": 50, "Silver (925)": 7 }, continueSelling: true };
  const kept = keepStoredStock(posted, stored, ["18K Yellow Gold", "18K Rose Gold", "Platinum (950)"], ["18K Yellow Gold", "Silver (925)"]);
  assert.deepEqual(kept.stockByMetal, stored.stockByMetal, "whatever a request sends, the stored numbers stay");
  assert.equal(kept.stock, 3, "stock is worked out again for the metals now offered");
  assert.equal(kept.name, "Renamed");
  assert.equal(kept.continueSelling, true);
  assert.deepEqual(keepStoredStock({ stock: 0 }, { stock: 6 }, ["18K Yellow Gold", "Platinum (950)"], ["18K Yellow Gold"]).stockByMetal, { "18K Yellow Gold": 6, "Platinum (950)": 6 }, "a record from before stock per metal keeps its number in each metal it offered");
  assert.match(repository, /if \(kind === "products"\) \{\s*const id = \(value as AdminProduct\)\.id;\s*saveProduct\(db, value as AdminProduct, options\.actor \?\? "Admin", product => \{ saveProductMembership\(db, product\); \}\);/, "every product write goes through saveProduct");
  assert.match(inventoryStore, /if \(stored\) \{\s*const record = keepStoredStock\(posted, stored, offeredMetals\(stored\), offered\);\s*put\(record\);\s*return record;\s*\}/, "a saved product is written with its stored quantities and no history entry");
  assert.match(inventoryStore, /put\(\{ \.\.\.posted, stock: 0, stockByMetal: Object\.fromEntries\(offered\.map\(metal => \[metal, 0\]\)\) \}\);\s*changeStock\(db, \{ event: "Opening stock", actor \}/, "a new product's opening stock goes through changeStock");

  const offered = ["18K Yellow Gold", "18K Rose Gold"];
  assert.equal(openingStockError(undefined, offered), null);
  assert.equal(openingStockError({ "18K Yellow Gold": 2, "18K Rose Gold": 0 }, offered), null);
  assert.equal(openingStockError({ "18K Yellow Gold": STOCK_LIMIT }, offered), null);
  assert.match(openingStockError({ "Platinum (950)": 2 }, offered) ?? "", /^Platinum \(950\) has an opening stock but is not one of the metals/);
  for (const quantity of [-1, 1.5, "2", STOCK_LIMIT + 1, null]) assert.match(openingStockError({ "18K Yellow Gold": quantity }, offered) ?? "", /^Opening stock for 18K Yellow Gold must be a whole number from 0 to 100,000\.$/, String(quantity));
  assert.match(openingStockError([2, 0], offered) ?? "", /^Opening stock must be a list of metals and quantities\.$/);

  assert.equal(stockSettingsError({}), null);
  assert.equal(stockSettingsError({ continueSelling: false, lowStockAt: 0 }), null);
  assert.equal(stockSettingsError({ continueSelling: true, lowStockAt: 1000 }), null);
  for (const continueSelling of ["true", 1, null]) assert.match(stockSettingsError({ continueSelling }) ?? "", /^Continue selling when out of stock must be on or off\.$/);
  for (const lowStockAt of [-1, 1001, 2.5, "5", null, NaN]) assert.match(stockSettingsError({ lowStockAt }) ?? "", /^Low stock alert at must be a whole number from 0 to 1,000\.$/, String(lowStockAt));
});

test("orders move stock only through the order actions, and the history is only ever added to", () => {
  const route = read("src/app/api/admin/[resource]/route.ts");
  const stored = { status: "Processing", items: [{ productId: "ring", variant: "1.00ct · 18K Yellow Gold", qty: 1, lineTotal: 100, hsnCode: "7113", metal: "18K Yellow Gold" }] };
  assert.equal(orderWriteError(stored, { ...stored, craftStage: 2, customerId: "cust-9" }), null, "the craft tracker and the customer merge still save");
  assert.equal(orderWriteError(stored, { status: "Processing", items: [{ metal: "18K Yellow Gold", hsnCode: "7113", lineTotal: 100, qty: 1, variant: "1.00ct · 18K Yellow Gold", productId: "ring" }] }), null, "the order of the fields does not matter");
  assert.match(orderWriteError(stored, { ...stored, status: "Cancelled" }) ?? "", /^Use the Mark as shipped or Cancel order action/);
  assert.match(orderWriteError({ ...stored, status: "Cancelled" }, stored) ?? "", /^Use the Mark as shipped/, "a cancelled order cannot be brought back to life");
  for (const items of [[], [{ ...stored.items[0], qty: 2 }], [{ ...stored.items[0], metal: "Platinum (950)" }], [{ ...stored.items[0], productId: "band" }], [...stored.items, ...stored.items], undefined, "none"]) {
    assert.match(orderWriteError(stored, { status: "Processing", items }) ?? "", /^The pieces on an order cannot be changed/, JSON.stringify(items));
  }
  assert.match(route, /const stockError = orderWriteError\(existing, body\.value\);\s*if \(stockError\) return NextResponse\.json\(\{ error: stockError \}, \{ status: 400 \}\);/, "the generic route refuses a changed status or changed items");
  assert.match(route, /if \(body\.action === "mark-shipped" && body\.id\) return NextResponse\.json\(adminRepository\.markShipped\(body\.id, session\.email\)\);/);
  assert.match(route, /if \(body\.action === "cancel" && body\.id\) return NextResponse\.json\(adminRepository\.cancelOrder\(body\.id, body\.restock !== false, session\.email\)\);/, "the pieces are put back unless the box was unticked");

  const text = repository.replace(/\r\n/g, "\n");
  // Shipping is fulfilOrder in src/lib/order-store.ts; adminRepository.markShipped calls it with no tracking.
  assert.match(text, /markShipped\(id: string, actor = "Admin"\) \{\s*const answer = fulfilOrder\(database\(\), id, \{\}, actor\);/);
  const orderStore = read("src/lib/order-store.ts").replace(/\r\n/g, "\n");
  const ship = orderStore.slice(orderStore.indexOf("export function fulfilOrder("), orderStore.indexOf("export function updateTracking("));
  const cancel = text.slice(text.indexOf("  cancelOrder(id: string"), text.indexOf("  listInventory("));
  assert.ok(ship.length > 200 && cancel.length > 200);
  for (const [action, written, refusal, transaction] of [
    [ship, 'write(db, "orders", shipped);', "if (!isOpenOrder(order.status)) return refuse(409, ", /return change\(db, id, order => \{/],
    [cancel, 'put(db, "orders", cancelled);', "if (!isOpenOrder(order.status)) throw new Error(", /return db\.transaction\(\(\) => \{/],
  ]) {
    const check = action.indexOf(refusal);
    assert.ok(check > 0 && check < action.indexOf(written), "only an open order is shipped or cancelled, and that is checked before anything is written");
    assert.match(action, transaction);
    assert.ok(action.indexOf(written) < action.indexOf("changeStock(db, {"), "the order is written first, so the entry's Committed is read back from the orders");
  }
  assert.match(orderStore, /function change\(db: Sqlite, id: unknown, work: \(order: Order\) => Order \| OrderAnswer\): OrderAnswer \{[\s\S]*?return db\.transaction\(\(\): OrderAnswer => \{[\s\S]*?\}\)\.immediate\(\);/, "every order change reads and writes in one transaction");
  assert.match(ship, /changeStock\(db, \{ event: "Order shipped", actor, orderId: order\.id, orderCode: order\.code \}, held\.map\(line => \(\{ productId: line\.productId, metal: line\.metal, available: 0, committed: -line\.quantity \}\)\)\);/);
  assert.match(cancel, /held\.map\(line => \(\{ productId: line\.productId, metal: line\.metal, available: restock \? line\.quantity : 0, committed: -line\.quantity \}\)\)/);
  assert.doesNotMatch(cancel, /paymentStatus/, "cancelling does not touch the payment");

  assert.deepEqual(INVENTORY_EVENTS, ["Starting balance", "Opening stock", "Adjustment", "Order placed", "Order shipped", "Order cancelled, pieces put back", "Order cancelled, pieces not put back", "Product deleted", "Purchase order placed", "Purchase order changed", "Purchase order received", "Purchase order closed"]);
  assert.doesNotMatch(inventoryStore, /UPDATE inventory_log/i, "an entry is never edited");
  assert.equal(inventoryStore.split("DELETE FROM inventory_log").length - 1, 1, "only Reset demo data empties the history");
  assert.doesNotMatch(route.slice(route.indexOf("const entities = new Set"), route.indexOf("]);")), /inventory|history/i, "the generic route does not know the history as a resource");
  const historyRoute = read("src/app/api/admin/inventory/history/route.ts");
  assert.doesNotMatch(historyRoute, /export async function (POST|PUT|PATCH|DELETE)/, "the history route only reads");
  for (const source of [historyRoute, read("src/app/api/admin/inventory/route.ts")]) {
    for (const handler of source.split("export async function ").slice(1)) assert.match(handler, /^(GET|POST)\(request: Request\) \{\s*(const session = await getAdminSession\(\);\s*if \(!session\)|if \(!await getAdminSession\(\)\)) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/, "401 without a session, before anything is read");
  }
  // V2 since purchase orders: the marker was renamed so a running server adds the history's Incoming columns.
  assert.match(text, /function ensureInventory\(db: Sqlite\) \{\s*if \(global\.__gemoireInventoryDbV2 === db\) return;/);
  assert.equal(text.split("ensureInventory(").length - 1, 3, "a server that was already running gets the table and the starting balances too");
  assert.match(text, /clearInventoryLog\(db\); seed\(db\); migrateStoredCurrencyToUsd\(db\); migrateProductJewelryTypes\(db\); startInventoryTracking\(db\);/, "Reset demo data writes the starting balances again, after the seed");
});

test("the storefront shows a metal that cannot be bought as sold out, and is never told a quantity", () => {
  const detail = read("src/components/commerce/product-detail.tsx");
  assert.match(detail, /const soldOutMetals = product\.soldOutMetals \?\? \[\];\s*const soldOut = soldOutMetals\.includes\(metal\);/);
  assert.match(detail, /<button type="button" className="button pdp-add" disabled=\{soldOut\} onClick=\{addToBag\}>\{soldOut \? "Sold out" : "Add to cart"\}<\/button>/, "the button is disabled and reads Sold out");
  assert.match(detail, /\{soldOut && otherMetalAvailable \? <p className="pdp-sold-out-note" role="status">Sold out in \{metal\}\. Choose another metal\.<\/p> : null\}/);
  assert.match(detail, /\{soldOut \|\| shopPay \? null : <button type="button" className="pdp-shop" aria-label="Buy with Shop"/, "Buy with Shop is not offered");
  assert.match(detail, /\{shopPay && !soldOut \? <ShopPayButton /, "and neither is the real Shop Pay button");
  assert.match(detail, /function addToBag\(\) \{\s*if \(soldOut\) return;/);
  assert.match(detail, /function buyNow\(\) \{\s*if \(soldOut\) return;/);
  assert.match(detail, /useState<Metal>\(initialMetal && product\.metals\.some\(choice => choice\.name === initialMetal\) \? initialMetal : product\.metal\)/, "the page opens on the metal it always did, sold out or not");
  assert.match(detail, /\{puritySoldOut\(purity\) \? <span className="sr-only">, sold out<\/span> : null\}/);
  assert.match(read("src/components/commerce/metal-swatches.tsx"), /aria-label=\{gone \? `\$\{option\.name\}, sold out` : option\.name\}/, "a sold-out tone says so to a screen reader");
  const css = storefrontCss.replace(/\r\n/g, "\n");
  assert.match(css, /\n\.metal-swatch\.sold-out::before \{\n  background: var\(--cullen-charcoal\);/, "and is crossed through, not only recoloured");
  assert.match(css, /\n\.variant-choice\.sold-out \.variant-choice-name \{\n  color: var\(--cullen-muted\);\n  text-decoration: line-through;\n\}/);
  assert.match(read("src/components/commerce/product-card.tsx"), /const soldOut = product\.metals\.length > 0 && product\.metals\.every\(choice => product\.soldOutMetals\?\.includes\(choice\.name\)\);[\s\S]*\{soldOut \? <span className="product-tag product-tag-sold-out">Sold out<\/span> : product\.tag && <span className="product-tag">\{product\.tag\}<\/span>\}/, "the card says Sold out only when no metal can be bought");

  const text = repository.replace(/\r\n/g, "\n");
  const storefront = text.slice(text.indexOf("export type StorefrontProduct = {"));
  assert.doesNotMatch(storefront, /\bstock\b|stockByMetal|lowStockAt/, "the public product carries no quantity");
  assert.match(storefront, /soldOutMetals: soldOutMetals\(product, metals\.map\(choice => choice\.name\)\),\s*availability: productAvailability\(product, metals\.map\(choice => choice\.name\)\)/);
  assert.match(read("src/lib/seo.ts"), /availability: `https:\/\/schema\.org\/\$\{product\.availability \?\? "InStock"\}`,/);
  assert.match(read("src/app/api/admin/seo-source/route.ts"), /availability: toStorefrontProduct\(product\)\.availability,/, "Admin → SEO previews the same availability as the page");
});

test("the admin inventory screens: a typed CSV cell cannot run as a formula, and the dashboard counts rows like the tabs", () => {
  for (const value of ["=1+1", "+44 20", "-5 off", "@handle", "\tcell", "\rcell"]) assert.equal(csvSafeText(value), `'${value}`, JSON.stringify(value));
  for (const value of ["Aaria East-West Oval", "GM-AAR-002", "a=b", "", "18K Rose Gold", "staff@example.com"]) assert.equal(csvSafeText(value), value);
  const list = read("src/components/admin/inventory-screen.tsx");
  assert.match(list, /visible\.map\(row => \[csvSafeText\(row\.productName\), csvSafeText\(row\.sku\), row\.metal, row\.status, row\.available, row\.committed, row\.onHand, row\.incoming\]\)/, "numbers stay numbers, negative ones too");
  assert.match(read("src/components/admin/inventory-history-screen.tsx"), /csvSafeText\(entry\.productName\), csvSafeText\(entry\.sku\), entry\.metal, entry\.event, entry\.reason \?\? "", csvSafeText\(entry\.note \?\? ""\), csvSafeText\(entry\.orderCode \?\? ""\), csvSafeText\(entry\.purchaseOrderNumber \?\? ""\), csvSafeText\(entry\.actor\), entry\.available\.change, entry\.available\.after, entry\.committed\.change, entry\.committed\.after, entry\.onHand\.change, entry\.onHand\.after, entry\.incoming\.change, entry\.incoming\.after\]/);
  assert.match(list, /const check = checkAdjustment\(request, row\);/, "the adjust control uses the same check as the server");
  assert.match(read("src/app/admin/page.tsx"), /count: resources\?\.inventory\.filter\(row => row\.status === "Low"\)\.length \?\? 0, href: "\/admin\/inventory\?status=low" \},\s*\{ label: "Out-of-stock items", count: resources\?\.inventory\.filter\(row => row\.status === "Out of stock"\)\.length \?\? 0, href: "\/admin\/inventory\?status=out" \}/, "the dashboard counts rows by the same status rule as the tabs");
});

// ---- Admin → Products and Admin → Collections, the two Shopify-style lists (src/lib/catalog-index.ts) ----
const listRow = (id, overrides = {}) => ({ id, slug: id, name: id, sku: `SKU-${id}`, status: "active", image: "", jewelryType: "ring", priceUsd: 1000, collectionIds: [], collections: [], available: 5, metals: 2, continueSelling: false, rating: 0, reviewCount: 0, createdAt: "2026-10-01T00:00:00.000Z", order: 0, ...overrides });
const listRows = [
  listRow("aaria-oval", { name: "Aaria East-West Oval", sku: "GM-AAR-002", collectionIds: ["aaria"], collections: ["Aaria"], priceUsd: 4180, available: 12, metals: 4, createdAt: "2026-09-02T00:00:00.000Z", order: 0 }),
  listRow("mira-hoops", { name: "Mira Diamond Hoops", jewelryType: "earring", sku: "GM-MIR-010", collectionIds: ["mira"], collections: ["Mira"], priceUsd: 1980, available: 0, metals: 1, createdAt: "2026-10-20T00:00:00.000Z", order: 1 }),
  listRow("kavya-draft", { name: "Kavya Cushion Glow", status: "draft", sku: "GM-KAV-001", priceUsd: 4550, available: 3, metals: 2, createdAt: "2026-08-21T00:00:00.000Z", order: 2 }),
  listRow("old-pendant", { name: "aria pendant", status: "archived", jewelryType: "necklace", sku: "GM-OLD-001", priceUsd: 850, available: 0, metals: 0, createdAt: "2026-07-01T00:00:00.000Z", order: 3 }),
];

test("the Products list reads its views, search, filters, sort and page from the address, and its Inventory cell counts the offered metals", async () => {
  const index = await import("../src/lib/catalog-index.ts");
  const ids = (query) => index.filterProducts(listRows, { ...index.DEFAULT_PRODUCT_QUERY, ...query }).map(row => row.id);

  assert.deepEqual(index.readProductQuery({}), index.DEFAULT_PRODUCT_QUERY);
  const full = index.readProductQuery({ view: "draft", q: "oval", category: "ring,bogus,earring,ring", collection: "aaria", stock: "out", sort: "title-desc", page: "3" });
  assert.deepEqual(full, { view: "draft", q: "oval", categories: ["ring", "earring"], collection: "aaria", stock: "out", sort: "title-desc", page: 3 });
  assert.deepEqual(index.readProductQuery({ view: "deleted", sort: "vendor", stock: "low", page: "-2" }), index.DEFAULT_PRODUCT_QUERY, "an unknown value falls back to its default");
  assert.equal(index.readProductQuery({ page: "2.5" }).page, 1);
  assert.equal(index.readProductQuery({ page: ["2", "3"] }).page, 2);
  assert.equal(index.productQueryString(index.DEFAULT_PRODUCT_QUERY), "", "the plain list is /admin/products");
  const text = index.productQueryString(full);
  assert.deepEqual(index.readProductQuery(Object.fromEntries(new URLSearchParams(text.slice(1)))), full, "the address gives back the same list");

  assert.deepEqual(ids({}), ["aaria-oval", "mira-hoops", "kavya-draft", "old-pendant"], "first sort: the server's order, last edited first");
  assert.deepEqual(ids({ view: "active" }), ["aaria-oval", "mira-hoops"]);
  assert.deepEqual(ids({ view: "draft" }), ["kavya-draft"]);
  assert.deepEqual(ids({ view: "archived" }), ["old-pendant"]);
  assert.deepEqual(index.productViewCounts(listRows, index.DEFAULT_PRODUCT_QUERY), { all: 4, active: 2, draft: 1, archived: 1 });
  assert.deepEqual(index.productViewCounts(listRows, { ...index.DEFAULT_PRODUCT_QUERY, q: "aria", view: "draft" }), { all: 2, active: 1, draft: 0, archived: 1 }, "the counts follow the search, whatever the view");

  assert.deepEqual(ids({ q: "gm-mir" }), ["mira-hoops"], "SKU");
  assert.deepEqual(ids({ q: "earrings" }), ["mira-hoops"], "category");
  assert.deepEqual(ids({ q: "  AARIA   oval " }), ["aaria-oval"], "every word, in any case");
  assert.deepEqual(ids({ q: "mira" }), ["mira-hoops"], "name and collection");
  assert.deepEqual(ids({ categories: ["earring", "necklace"] }), ["mira-hoops", "old-pendant"]);
  assert.deepEqual(ids({ collection: "aaria" }), ["aaria-oval"]);
  assert.deepEqual(ids({ stock: "out" }), ["mira-hoops", "old-pendant"]);
  assert.deepEqual(ids({ stock: "in" }), ["aaria-oval", "kavya-draft"]);
  assert.deepEqual(ids({ view: "active", stock: "out", categories: ["earring"] }), ["mira-hoops"]);

  assert.deepEqual(ids({ sort: "title-asc" }), ["aaria-oval", "old-pendant", "kavya-draft", "mira-hoops"], "titles in any case");
  assert.deepEqual(ids({ sort: "title-desc" }), ["mira-hoops", "kavya-draft", "old-pendant", "aaria-oval"]);
  assert.deepEqual(ids({ sort: "newest" }), ["mira-hoops", "aaria-oval", "kavya-draft", "old-pendant"]);
  assert.deepEqual(ids({ sort: "oldest" }), ["old-pendant", "kavya-draft", "aaria-oval", "mira-hoops"]);
  assert.deepEqual(ids({ sort: "inventory-asc" }), ["mira-hoops", "old-pendant", "kavya-draft", "aaria-oval"], "a tie keeps the server's order");
  assert.deepEqual(ids({ sort: "inventory-desc" }), ["aaria-oval", "kavya-draft", "mira-hoops", "old-pendant"]);
  assert.deepEqual(ids({ sort: "price-asc" }), ["old-pendant", "mira-hoops", "aaria-oval", "kavya-draft"]);
  assert.deepEqual(ids({ sort: "price-desc" }), ["kavya-draft", "aaria-oval", "mira-hoops", "old-pendant"]);

  const numbers = Array.from({ length: 120 }, (_, n) => n + 1);
  assert.equal(index.PER_PAGE, 50);
  assert.deepEqual({ ...index.pageOf(numbers, 3), rows: index.pageOf(numbers, 3).rows.length }, { rows: 20, page: 3, pages: 3, from: 101, to: 120, total: 120 });
  assert.equal(index.pageOf(numbers, 9).page, 3, "a page past the end shows the last one");
  assert.equal(index.pageOf(numbers, 0).from, 1);
  assert.deepEqual(index.pageOf([], 4), { rows: [], page: 1, pages: 1, from: 0, to: 0, total: 0 });

  assert.deepEqual(index.inventoryText({ available: 0, metals: 1 }), { count: "0 in stock", rest: "", out: true });
  assert.deepEqual(index.inventoryText({ available: 140, metals: 28 }), { count: "140 in stock", rest: " for 28 metals", out: false });
  assert.deepEqual(index.inventoryText({ available: -3, metals: 2 }), { count: "0 in stock", rest: " for 2 metals", out: true }, "a made-to-order shortfall reads as nothing in stock");
  assert.equal(index.inventoryText({ available: 1234, metals: 4 }).count, "1,234 in stock");

  const defaults = ["status", "inventory", "category", "price", "collections"];
  assert.deepEqual(index.readColumns(null, index.PRODUCT_COLUMNS), defaults);
  assert.deepEqual(index.readColumns('["sku","status","bogus"]', index.PRODUCT_COLUMNS), ["status", "sku"], "the table's own order, unknown columns dropped");
  assert.deepEqual(index.readColumns("not json", index.PRODUCT_COLUMNS), defaults);
  assert.deepEqual(index.readColumns('{"status":true}', index.PRODUCT_COLUMNS), defaults);
  assert.deepEqual(index.readColumns("[]", index.PRODUCT_COLUMNS), [], "every optional column can be hidden");
});

test("the Products stats strip works out sell-through, days of inventory and ABC grades from the period's order lines", async () => {
  const { productStats, percentText, readStatsPeriod, usdFromCents } = await import("../src/lib/catalog-index.ts");
  const now = Date.parse("2026-12-10T12:00:00.000Z");
  const at = (daysAgo) => new Date(now - daysAgo * 86_400_000).toISOString();
  const products = [
    { id: "p1", name: "Alpha", status: "active", available: 3 },
    { id: "p2", name: "Beta", status: "active", available: 20 },
    { id: "p3", name: "Gamma", status: "active", available: 0 },
    { id: "p4", name: "Delta", status: "active", available: 10 },
    { id: "p5", name: "Epsilon", status: "draft", available: 4 },
    { id: "p6", name: "Zeta", status: "archived", available: 9 },
    { id: "p7", name: "Eta", status: "active", available: 1 },
  ];
  const sales = [
    { productId: "p1", at: at(2), quantity: 2, revenue: 4000 },
    { productId: "p1", at: at(40), quantity: 5, revenue: 10000 },
    { productId: "p2", at: at(10), quantity: 1, revenue: 500.5 },
    { productId: "p2", at: at(30), quantity: 7, revenue: 7000 },
    { productId: "p2", at: new Date(now + 1000).toISOString(), quantity: 1, revenue: 1 },
    { productId: "p3", at: at(29.9), quantity: 3, revenue: 3000 },
    { productId: "p5", at: at(1), quantity: 1, revenue: 499.5 },
    { productId: "p7", at: at(5), quantity: 2, revenue: 1000 },
    { productId: "deleted", at: at(3), quantity: 4, revenue: 9999 },
  ];

  const month = productStats(products, sales, now, 30);
  assert.equal(month.counted, 6, "the active products, and a draft that sold; not an archived product without sales");
  assert.equal(month.byProduct.p6, undefined);
  assert.equal(month.byProduct.p2.sold, 1, "a sale exactly 30 days ago and one in the future are outside the period");
  assert.deepEqual([month.byProduct.p1.sellThrough, month.byProduct.p3.sellThrough, month.byProduct.p4.sellThrough], [0.4, 1, 0]);
  assert.ok(Math.abs(month.sellThrough - 27 / 70) < 1e-12, `average of 0.4, 1/21, 1, 0, 0.2 and 2/3, got ${month.sellThrough}`);
  assert.equal(month.byProduct.p1.daysLeft, 45);
  assert.equal(month.byProduct.p7.daysLeft, 15);
  assert.deepEqual(month.buckets, { out: 1, "under-30": 1, "30-90": 1, "over-90": 2, "no-sales": 1 });
  assert.equal(month.revenueCents, 900000, "$9,000.00: half-dollar line totals add up to the cent, and a deleted product's sale is left out");
  assert.equal(month.sold, 9);
  assert.deepEqual(Object.fromEntries(Object.entries(month.byProduct).map(([id, stat]) => [id, stat.grade])), { p1: "A", p2: "B", p3: "A", p4: "C", p5: "B", p7: "A" });
  assert.deepEqual(month.grades, { A: 3, B: 2, C: 1 });
  assert.equal(percentText(month.sellThrough), "39%");
  assert.equal(usdFromCents(month.revenueCents), "$9,000.00");

  const quarter = productStats(products, sales, now, 90);
  assert.deepEqual([quarter.byProduct.p1.sold, quarter.byProduct.p2.sold, quarter.revenueCents], [7, 8, 2600000]);
  assert.deepEqual(quarter.buckets, { out: 1, "under-30": 0, "30-90": 2, "over-90": 2, "no-sales": 1 });
  assert.deepEqual(quarter.grades, { A: 2, B: 2, C: 2 }, "A until the products before reach 80% of the sales, B until 95%");
  assert.equal(quarter.byProduct.p3.grade, "B");
  assert.equal(quarter.byProduct.p5.grade, "C");

  const week = productStats(products, sales, now, 7);
  assert.equal(week.byProduct.p3.sellThrough, null, "no stock and no sales: nothing to average");
  assert.ok(Math.abs(week.sellThrough - 19 / 75) < 1e-12, `average of 0.4, 0, 0, 0.2 and 2/3, got ${week.sellThrough}`);
  assert.deepEqual(week.buckets, { out: 1, "under-30": 3, "30-90": 0, "over-90": 0, "no-sales": 2 });

  const none = productStats([], sales, now, 30);
  assert.deepEqual([none.counted, none.sellThrough, none.revenueCents, none.grades.A], [0, null, 0, 0]);
  assert.equal(productStats(products, [], now, 30).grades.C, 5, "without sales every counted product is C");

  assert.deepEqual([percentText(null), percentText(0), percentText(0.0049), percentText(0.027), percentText(0.05), percentText(0.0999), percentText(0.385), percentText(1)], ["—", "0%", "0.5%", "2.7%", "5%", "10%", "39%", "100%"]);
  assert.deepEqual([readStatsPeriod("7"), readStatsPeriod(["90"]), readStatsPeriod("14"), readStatsPeriod(undefined)], [7, 90, 30, 30]);
});

test("the Collections list: views, search, sort, the Conditions sentence, and built-in pages that cannot be chosen for Delete", async () => {
  const index = await import("../src/lib/catalog-index.ts");
  assert.equal(index.conditionsText({ match: "all", conditions: [{ field: "jewelryType", relation: "is", value: "ring" }, { field: "priceUsd", relation: "greater-than", value: "1000" }] }), "Product type is Ring and Price (USD) is greater than 1,000");
  assert.equal(index.conditionsText({ match: "any", conditions: [{ field: "title", relation: "contains", value: "Halo" }, { field: "badge", relation: "does-not-include", value: "Sale" }, { field: "readyToShip", relation: "is", value: "yes" }] }), 'Title contains "Halo" or Badge does not include Sale or Ready to ship is Yes');
  assert.equal(index.conditionsText({ match: "all", conditions: [{ field: "vendor", relation: "is", value: "X" }] }), "vendor is X", "a condition the rules no longer know is written as stored");
  assert.equal(index.conditionsText(undefined), "");

  const row = (title, kind, count, extra = {}) => ({ key: title.toLowerCase().replaceAll(" ", "-"), slug: title.toLowerCase().replaceAll(" ", "-"), title, kind, count, hidden: false, conditions: "", ...extra });
  const rows = [
    row("Mira", "manual", 14),
    row("Engagement Rings", "built-in", 26, { conditions: "Active products that are not loose stones." }),
    row("Halo Rings", "automatic", 3, { conditions: 'Title contains "Halo"' }),
    row("Aaria", "manual", 13, { hidden: true }),
    row("Earrings", "built-in", 3),
  ];
  const titles = (query) => index.filterCollections(rows, { ...index.DEFAULT_COLLECTION_QUERY, ...query }).map(item => item.title);
  assert.deepEqual(titles({}), ["Aaria", "Earrings", "Engagement Rings", "Halo Rings", "Mira"]);
  assert.deepEqual(titles({ sort: "title-desc" }), ["Mira", "Halo Rings", "Engagement Rings", "Earrings", "Aaria"]);
  assert.deepEqual(titles({ sort: "products-desc" }), ["Engagement Rings", "Mira", "Aaria", "Earrings", "Halo Rings"], "a tie goes by title");
  assert.deepEqual(titles({ sort: "products-asc" }), ["Earrings", "Halo Rings", "Aaria", "Mira", "Engagement Rings"]);
  assert.deepEqual(titles({ view: "manual" }), ["Aaria", "Mira"]);
  assert.deepEqual(titles({ view: "automatic" }), ["Halo Rings"]);
  assert.deepEqual(titles({ view: "built-in" }), ["Earrings", "Engagement Rings"]);
  assert.deepEqual(titles({ view: "hidden" }), ["Aaria"]);
  assert.deepEqual(titles({ q: "loose" }), ["Engagement Rings"], "the search reads the conditions too");
  assert.deepEqual(index.collectionViewCounts(rows, ""), { all: 5, manual: 2, automatic: 1, "built-in": 2, hidden: 1 });
  assert.deepEqual(index.collectionViewCounts(rows, "HALO"), { all: 1, manual: 0, automatic: 1, "built-in": 0, hidden: 0 });

  const query = index.readCollectionQuery({ view: "built-in", sort: "products-desc", q: "ring", page: "2" });
  assert.deepEqual(query, { view: "built-in", q: "ring", sort: "products-desc", page: 2 });
  assert.deepEqual(index.readCollectionQuery({ view: "smart", sort: "newest" }), index.DEFAULT_COLLECTION_QUERY);
  assert.equal(index.collectionQueryString(index.DEFAULT_COLLECTION_QUERY), "");
  assert.deepEqual(index.readCollectionQuery(Object.fromEntries(new URLSearchParams(index.collectionQueryString(query).slice(1)))), query);
  assert.deepEqual(rows.map(index.canSelectCollection), [true, false, true, true, false]);
  assert.deepEqual(index.readColumns(null, index.COLLECTION_COLUMNS), ["products", "conditions", "type"]);
});

test("the two lists get their rows from the server, and a bulk status change only ever changes the status", () => {
  const route = read("src/app/api/admin/product-status/route.ts");
  assert.ok(route.indexOf("{ status: 401 }") > 0 && route.indexOf("{ status: 401 }") < route.indexOf("request.json()"), "401 before the body is read");
  assert.match(route, /setProductsStatus\(body\?\.ids, body\?\.status, session\.email\)/);
  const server = read("src/lib/product-admin.ts");
  assert.match(server, /^import "server-only";/);
  assert.match(server, /const stored = adminRepository\.get\("products", id\) as AdminProduct \| undefined;/, "the stored record, never one sent by the browser");
  // Only the status is written: a full save would refuse a product that is in no hand-picked collection.
  assert.match(server, /if \(stored\.status !== status\) adminRepository\.updateProductFields\(id, \{ status: status as RecordStatus \}, actor\);/);
  assert.match(read("src/lib/admin-repository.ts"), /updateProductFields\(id: string, patch: Partial<Pick<AdminProduct, "status" \| "images">>, actor = "Admin"\) \{[\s\S]{0,400}saveProduct\(db, \{ \.\.\.stored, \.\.\.patch \}, actor, product => \{ put\(db, "products", product\); \}\);\s*synchronizeProductSeo\(/);
  assert.match(server, /if \(!PRODUCT_STATUSES\.includes\(status as RecordStatus\)\) return \{ status: 400/);
  assert.match(server, /order\.status !== "Cancelled"/, "cancelled orders are not sales");
  assert.match(server, /if \(!row\.offered\) continue;/, "Inventory counts the metals the product offers");
  assert.match(read("src/app/admin/products/page.tsx"), /<ProductsListScreen data=\{productListData\(\)\} initialQuery=\{readProductQuery\(params\)\} initialDays=\{readStatsPeriod\(params\.days\)\}\/>/);
  assert.match(read("src/app/admin/collections/page.tsx"), /<CollectionsListScreen rows=\{collectionListRows\(\)\} initialQuery=\{readCollectionQuery\(await searchParams\)\}\/>/);
  // Since Admin → Metaobjects, a "Product detail" condition is written with its entry's name (labels).
  assert.match(read("src/lib/collection-admin.ts"), /conditions: kind === "built-in" \? builtInCollection\(collection\.slug\)\?\.products \?\? "" : kind === "automatic" \? conditionsText\(collection\.rule, labels\) : "",/);
  const list = read("src/components/admin/products/products-list.tsx");
  assert.match(list, /\[csvSafeText\(row\.name\), csvSafeText\(row\.sku\), statusLabel\[row\.status\], categoryLabel\(row\.jewelryType\), row\.priceUsd, Math\.max\(0, row\.available\), row\.metals, csvSafeText\(row\.collections\.join\(", "\)\)/, "typed text cannot run as a formula, numbers stay numbers");
  assert.match(list, /fetch\("\/api\/admin\/product-status"/);
  assert.match(read("src/components/admin/collections/collections-list.tsx"), /body: JSON\.stringify\(\{ action: "menu-order", ids: ordered\.flatMap\(row => row\.recordId \? \[row\.recordId\] : \[\]\) \}\)/, "the header menu order is still saved through the collection rules");
});

// ---- Purchase orders (src/lib/purchase-orders.ts and src/lib/purchase-order-store.ts) ----
const PO_CURRENCIES = purchasing.purchaseCurrencies(currencyOptions.map(option => option.code));
const poLine = (overrides = {}) => ({ id: "l1", productId: "prod-002", metal: "18K Rose Gold", productName: "Aaria East-West Oval", sku: "GM-AAR-002", quantity: 4, cost: 120050, taxRate: 300, accepted: 0, rejected: 0, ...overrides });
const kavyaLine = (overrides = {}) => poLine({ id: "l2", productId: "prod-kav", metal: "18K White Gold", productName: "Kavya Cushion Glow", sku: "GM-KAV-001", quantity: 2, cost: 85000, ...overrides });
const poInput = (overrides = {}) => ({ supplierId: "supplier-1", currency: "INR", terms: "None", tags: [], adjustments: [], lines: [{ productId: "prod-002", metal: "18K Rose Gold", quantity: 4, cost: 120050, taxRate: 300 }], ...overrides });
const lineInput = (line, patch = {}) => ({ id: line.id, productId: line.productId, metal: line.metal, quantity: line.quantity, cost: line.cost, taxRate: line.taxRate, ...patch });
const poProducts = new Map([
  ["prod-002", { id: "prod-002", name: "Aaria East-West Oval", sku: "GM-AAR-002", offered: ["18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"] }],
  ["prod-kav", { id: "prod-kav", name: "Kavya Cushion Glow", sku: "GM-KAV-001", offered: ["18K White Gold", "18K Rose Gold"] }],
]);
const poFields = (overrides) => {
  const read = purchasing.readPurchaseOrderInput(poInput(overrides));
  assert.ok(read.ok, JSON.stringify(read));
  return purchasing.purchaseOrderProblems(read.input, PO_CURRENCIES).map(problem => problem.field);
};

test("a purchase order's totals are whole hundredths, and each line's tax is rounded half up", () => {
  assert.equal(purchasing.parseMoneyText("1,200.50"), 120050);
  assert.equal(purchasing.parseMoneyText("1200.5"), 120050);
  assert.equal(purchasing.parseMoneyText(" 850 "), 85000);
  assert.equal(purchasing.parseMoneyText(""), null);
  for (const text of ["1.001", "-1", "abc", "1.2.3", "1e3"]) assert.ok(Number.isNaN(purchasing.parseMoneyText(text)), text);
  assert.equal(purchasing.moneyInputText(120050), "1200.50");
  assert.equal(purchasing.percentText(250), "2.5");
  assert.equal(purchasing.lineTax({ quantity: 3, cost: 33333, taxRate: 1800 }), 18000, "999.99 at 18% is 179.9982, so 180.00");
  assert.equal(purchasing.lineTax({ quantity: 1, cost: 5, taxRate: 1000 }), 1, "0.05 at 10% is 0.005, so 0.01");
  assert.equal(purchasing.lineTax({ quantity: 4, cost: 120050, taxRate: 300 }), 14406);
  const po1 = { lines: [poLine(), kavyaLine()], adjustments: [{ type: "Shipping", amount: 4000 }] };
  assert.deepEqual(purchasing.purchaseOrderTotals(po1), { items: 6, subtotal: 650200, taxes: 19506, added: 4000, discounts: 0, total: 673706 });
  assert.equal(purchasing.formatPurchaseMoney(673706, "INR"), "₹6,737.06");
  assert.equal(purchasing.purchaseOrderTotals({ ...po1, lines: [poLine(), kavyaLine({ quantity: 3 })] }).total, 761256, "₹7,612.56 after Kavya goes to 3");
  assert.equal(purchasing.purchaseOrderTotals({ ...po1, adjustments: [{ type: "Shipping", amount: 4000 }, { type: "Discount", amount: 1000 }] }).total, 672706, "a discount is taken off");
  assert.equal(purchasing.lineSubtotal({ quantity: 100000, cost: 1000000000 }), 1e14, "the largest line is still exact");
  assert.equal(purchasing.lineTax({ quantity: 100000, cost: 1000000000, taxRate: 10000 }), 1e14);
  assert.deepEqual(poFields({ adjustments: [{ type: "Discount", amount: 9999900 }] }), ["total"], "a total below 0 is refused");
  assert.deepEqual(poFields({ adjustments: [{ type: "Discount", amount: 494606 }] }), [], "a discount of the whole 4,946.06 leaves a total of 0");
  assert.deepEqual(poFields({ adjustments: [{ type: "Discount", amount: 494607 }] }), ["total"], "one hundredth more is below 0");
});

test("a purchase order's fields are checked at their limits", () => {
  const line = (patch) => ({ lines: [{ productId: "prod-002", metal: "18K Rose Gold", quantity: 4, cost: 120050, taxRate: 300, ...patch }] });
  assert.deepEqual(poFields({}), []);
  for (const quantity of [1, 100000]) assert.deepEqual(poFields(line({ quantity })), [], `quantity ${quantity}`);
  for (const quantity of [0, 100001, 1.5, -1]) assert.deepEqual(poFields(line({ quantity })), ["lines.0.quantity"], `quantity ${quantity}`);
  for (const cost of [0, 1000000000]) assert.deepEqual(poFields(line({ cost })), [], `cost ${cost}`);
  for (const cost of [0.1, -1, 1000000001]) assert.deepEqual(poFields(line({ cost })), ["lines.0.cost"], `cost ${cost}`);
  assert.deepEqual(poFields(line({ taxRate: 10000 })), []);
  assert.deepEqual(poFields(line({ taxRate: 10001 })), ["lines.0.taxRate"], "100.01% is refused");
  assert.deepEqual(poFields(line({ supplierSku: "x".repeat(101) })), ["lines.0.supplierSku"]);
  assert.deepEqual(poFields({ referenceNumber: "r".repeat(255) }), []);
  assert.deepEqual(poFields({ referenceNumber: "r".repeat(256) }), ["referenceNumber"]);
  assert.deepEqual(poFields({ referenceNumber: "two\nlines" }), ["referenceNumber"]);
  assert.deepEqual(poFields({ noteToSupplier: `${"n".repeat(4990)}\nline two` }), [], "the note may have line breaks");
  assert.deepEqual(poFields({ noteToSupplier: "n".repeat(5001) }), ["noteToSupplier"]);
  assert.deepEqual(poFields({ deliverTo: "d".repeat(501) }), ["deliverTo"]);
  assert.deepEqual(poFields({ tags: ["t".repeat(40)] }), []);
  assert.deepEqual(poFields({ tags: ["t".repeat(41)] }), ["tags"]);
  assert.deepEqual(poFields({ tags: Array.from({ length: 20 }, (_, index) => `tag ${index}`) }), []);
  assert.deepEqual(poFields({ tags: Array.from({ length: 21 }, (_, index) => `tag ${index}`) }), ["tags"]);
  assert.deepEqual(purchasing.readPurchaseOrderInput(poInput({ tags: ["Gold", " gold ", "Rush"] })).input.tags, ["Gold", "Rush"], "a tag is kept once, compared without case");
  assert.deepEqual(poFields({ currency: "XYZ" }), ["currency"]);
  assert.deepEqual(poFields({ currency: "INR" }), [], "INR is a purchase order currency");
  assert.ok(!currencyOptions.some(option => option.code === "INR"), "and the storefront's list is left as it was");
  assert.deepEqual(poFields({ terms: "Net 30" }), []);
  assert.deepEqual(poFields({ terms: "Net 31" }), ["terms"]);
  assert.deepEqual(poFields({ estimatedArrival: "2026-12-20" }), []);
  for (const day of ["2026-02-30", "20-12-2026", "tomorrow"]) assert.deepEqual(poFields({ estimatedArrival: day }), ["estimatedArrival"], day);
  const twice = { lines: [{ productId: "prod-002", metal: "18K Rose Gold", quantity: 1, cost: 0, taxRate: 0 }, { productId: "prod-002", metal: "18K Rose Gold", quantity: 2, cost: 0, taxRate: 0 }] };
  assert.deepEqual(poFields(twice), ["lines.1.metal"], "one line per product and metal");
  assert.deepEqual(poFields({ lines: Array.from({ length: 201 }, (_, index) => ({ productId: `p${index}`, metal: "18K Rose Gold", quantity: 1, cost: 0, taxRate: 0 })) }), ["lines"]);
  assert.deepEqual(poFields({ adjustments: Array.from({ length: 21 }, () => ({ type: "Shipping", amount: 1 })) }), ["adjustments"]);
  assert.deepEqual(poFields({ adjustments: [{ type: "Freight", amount: 1 }] }), ["adjustments.0.type"]);
  assert.equal(purchasing.readPurchaseOrderInput(poInput(line({ quantity: "4" }))).ok, false, "a number sent as text is refused");
  assert.equal(purchasing.readPurchaseOrderInput("nothing").ok, false);
});

test("a supplier needs a company that no other supplier has", () => {
  assert.equal(purchasing.checkSupplier({ company: "  " }, []).problem.field, "company");
  const mehta = purchasing.checkSupplier({ company: " Mehta Casting Works ", city: "Surat", email: "orders@mehta.example" }, []);
  assert.ok(mehta.ok);
  assert.deepEqual(mehta.supplier, { company: "Mehta Casting Works", city: "Surat", email: "orders@mehta.example" });
  assert.equal(purchasing.checkSupplier({ company: "mehta casting works " }, [{ company: "Mehta Casting Works" }]).problem.field, "company", "compared without case and outer spaces");
  assert.equal(purchasing.checkSupplier({ company: "Mehta", email: "orders@" }, []).problem.field, "email");
  assert.equal(purchasing.checkSupplier({ company: "Mehta", phone: "call me" }, []).problem.field, "phone");
  assert.ok(purchasing.checkSupplier({ company: "Mehta", phone: "+91 98765 43210" }, []).ok);
  assert.equal(purchasing.checkSupplier({ company: "c".repeat(101) }, []).problem.field, "company");
  assert.deepEqual(purchasing.supplierAddressLines({ address1: "12 Ring Road", city: "Surat", state: "Gujarat", postalCode: "395002", country: "India" }), ["12 Ring Road", "Surat, Gujarat, 395002", "India"]);
});

test("a draft is marked as ordered only with a supplier and lines of products that still offer their metal", () => {
  const order = (patch) => ({ supplierId: "supplier-1", lines: [poLine(), kavyaLine()], ...patch });
  assert.equal(purchasing.markOrderedProblem(order(), true, poProducts), null);
  assert.equal(purchasing.markOrderedProblem(order({ supplierId: undefined }), false, poProducts).field, "supplierId");
  assert.equal(purchasing.markOrderedProblem(order(), false, poProducts).field, "supplierId", "a supplier that no longer exists");
  assert.equal(purchasing.markOrderedProblem(order({ lines: [] }), true, poProducts).field, "lines");
  assert.match(purchasing.markOrderedProblem(order({ lines: [poLine({ productId: "gone", productName: "Gone Ring" })] }), true, poProducts).message, /Gone Ring was deleted/);
  assert.match(purchasing.markOrderedProblem(order({ lines: [kavyaLine({ metal: "Platinum (950)" })] }), true, poProducts).message, /no longer offered in Platinum \(950\)/);
});

test("an ordered purchase order keeps what has arrived, and its edits change Incoming", () => {
  let next = 0;
  const newId = () => `new-${++next}`;
  const stored = { status: "Partially received", lines: [poLine({ accepted: 3, rejected: 1 }), kavyaLine({ accepted: 1 })] };
  const [aaria, kavya] = stored.lines;
  const lowered = purchasing.applyLineEdit(stored, [lineInput(aaria, { quantity: 3 }), lineInput(kavya)], poProducts, newId);
  assert.equal(lowered.ok, false);
  assert.equal(lowered.problem.field, "lines.l1.quantity", "not below 4 accepted or rejected");
  assert.ok(purchasing.applyLineEdit(stored, [lineInput(aaria, { quantity: 4 }), lineInput(kavya)], poProducts, newId).ok);
  const removed = purchasing.applyLineEdit(stored, [lineInput(kavya)], poProducts, newId);
  assert.equal(removed.ok, false);
  assert.match(removed.problem.message, /cannot be removed/);
  assert.equal(purchasing.applyLineEdit(stored, [lineInput(aaria), lineInput(kavya, { metal: "18K Rose Gold" })], poProducts, newId).ok, false, "a line's metal cannot change");
  const raised = purchasing.applyLineEdit(stored, [lineInput(aaria), lineInput(kavya, { quantity: 3 })], poProducts, newId);
  assert.deepEqual(raised.incoming, [{ productId: "prod-kav", metal: "18K White Gold", incoming: 1 }]);
  assert.deepEqual(raised.lines.map(line => [line.id, line.quantity, line.accepted, line.rejected]), [["l1", 4, 3, 1], ["l2", 3, 1, 0]], "what arrived is kept from the stored lines");
  const added = purchasing.applyLineEdit(stored, [lineInput(aaria), lineInput(kavya), { productId: "prod-002", metal: "Platinum (950)", quantity: 2, cost: 0, taxRate: 0 }], poProducts, newId);
  assert.deepEqual(added.incoming, [{ productId: "prod-002", metal: "Platinum (950)", incoming: 2 }]);
  assert.match(added.lines[2].id, /^new-/);
  assert.equal(purchasing.applyLineEdit(stored, [lineInput(aaria), lineInput(kavya), { productId: "prod-kav", metal: "Platinum (950)", quantity: 1, cost: 0, taxRate: 0 }], poProducts, newId).ok, false, "a new line only in a metal the product offers");
  const ordered = { status: "Ordered", lines: [poLine(), kavyaLine()] };
  assert.deepEqual(purchasing.applyLineEdit(ordered, [lineInput(ordered.lines[0])], poProducts, newId).incoming, [{ productId: "prod-kav", metal: "18K White Gold", incoming: -2 }], "removing a line with nothing received takes it off Incoming");
  assert.deepEqual(purchasing.applyLineEdit({ status: "Draft", lines: [poLine()] }, [], poProducts, newId), { ok: true, lines: [], incoming: [] }, "a draft holds no Incoming");
  assert.equal(purchasing.statusAfterEdit([poLine()]), "Ordered");
  assert.equal(purchasing.statusAfterEdit([poLine({ accepted: 1 })]), "Partially received");
  assert.equal(purchasing.statusAfterEdit([poLine({ quantity: 4, accepted: 3, rejected: 1 })]), "Received");
});

test("a receive takes no more than is still to come, and decides the status", () => {
  const order = { lines: [poLine(), kavyaLine()] };
  const receive = (lines) => purchasing.checkReceive(order, { lines });
  assert.equal(receive([{ lineId: "l1", accept: 3, reject: 2 }]).ok, false, "5 of 4");
  for (const accept of [-1, 1.5, "2"]) assert.equal(receive([{ lineId: "l1", accept, reject: 0 }]).ok, false, String(accept));
  assert.equal(receive([{ lineId: "l1", accept: 0, reject: 0 }]).problem.message, "Enter the pieces accepted or rejected for at least one line.");
  assert.equal(receive([]).ok, false);
  assert.equal(receive([{ lineId: "elsewhere", accept: 1, reject: 0 }]).ok, false);
  assert.equal(receive([{ lineId: "l1", accept: 1, reject: 0 }, { lineId: "l1", accept: 1, reject: 0 }]).ok, false, "a line once");
  assert.equal(purchasing.checkReceive(order, null).ok, false);
  const ok = receive([{ lineId: "l1", accept: 3, reject: 1 }, { lineId: "l2", accept: 1, reject: 0 }]);
  assert.deepEqual(ok.received.map(item => [item.line.id, item.accept, item.reject]), [["l1", 3, 1], ["l2", 1, 0]]);
  assert.equal(purchasing.statusAfterReceive([poLine({ accepted: 3, rejected: 1 }), kavyaLine({ accepted: 1 })]), "Partially received");
  assert.equal(purchasing.statusAfterReceive([poLine({ accepted: 3, rejected: 1 }), kavyaLine({ accepted: 2 })]), "Received");
  assert.equal(purchasing.receiveNote(3, 1), "3 accepted, 1 rejected");
  assert.deepEqual(purchasing.receivedCount({ lines: [poLine({ accepted: 3, rejected: 1 }), kavyaLine({ quantity: 3, accepted: 1 })] }), { accounted: 5, ordered: 7 }, "the list's \"5 of 7\"");
});

test("Incoming is what open purchase orders still have to come, per product and metal", () => {
  const orders = [
    { id: "a", number: 1, status: "Ordered", lines: [poLine({ accepted: 1, rejected: 1 })] },
    { id: "b", number: 2, status: "Partially received", supplierId: "supplier-1", estimatedArrival: "2026-12-20", lines: [poLine({ quantity: 3 })] },
    { id: "c", number: 3, status: "Draft", lines: [poLine({ quantity: 10 })] },
    { id: "d", number: 4, status: "Received", lines: [poLine({ quantity: 5, accepted: 5 })] },
    { id: "e", number: 5, status: "Closed", lines: [poLine({ quantity: 7, accepted: 1 })] },
  ];
  assert.deepEqual(purchasing.incomingByProduct(orders).get("prod-002"), { "18K Rose Gold": 5 });
  assert.deepEqual(purchasing.incomingHolds(orders).get("prod-002::18K Rose Gold").map(hold => [hold.number, hold.quantity, hold.estimatedArrival ?? null]), [[2, 3, "2026-12-20"], [1, 2, null]], "newest first");
  const rows = inventoryRows({ stock: 0, stockByMetal: { "18K Yellow Gold": 1 } }, ["18K Yellow Gold"], {}, { "18K Rose Gold": 2 });
  assert.deepEqual(rows.map(row => [row.metal, row.offered, row.available, row.onHand, row.incoming, row.status]), [["18K Yellow Gold", true, 1, 1, 0, "Low"], ["18K Rose Gold", false, 0, 0, 2, "No longer offered"]], "a removed metal with pieces to come stays a row, and Incoming is not On hand");
  assert.deepEqual(mergeStockChanges([{ productId: "p", metal: "18K Rose Gold", available: 0, committed: 0, incoming: 4 }, { productId: "p", metal: "18K Rose Gold", available: 3, committed: 0, incoming: -4 }]), [{ productId: "p", metal: "18K Rose Gold", available: 3, committed: 0, incoming: 0 }]);
  for (const event of ["Purchase order placed", "Purchase order changed", "Purchase order received", "Purchase order closed"]) assert.ok(INVENTORY_EVENTS.includes(event), event);
});

test("each purchase order action is allowed only in the statuses that allow it", () => {
  const table = {
    edit: ["Draft", "Ordered", "Partially received"], editLines: ["Draft", "Ordered", "Partially received"], order: ["Draft"],
    receive: ["Ordered", "Partially received"], close: ["Ordered", "Partially received"], delete: ["Draft"],
    duplicate: purchasing.PURCHASE_ORDER_STATUSES, print: purchasing.PURCHASE_ORDER_STATUSES,
  };
  for (const [action, statuses] of Object.entries(table)) {
    for (const status of purchasing.PURCHASE_ORDER_STATUSES) assert.equal(purchasing.canDo(status, action), statuses.includes(status), `${action} on ${status}`);
  }
  assert.equal(purchasing.statusRefusal({ number: 1, status: "Received" }, "receive"), "#PO1 has been received in full and cannot be received.");
  assert.equal(purchasing.statusRefusal({ number: 1, status: "Ordered" }, "order"), "#PO1 has been ordered and cannot be marked as ordered again.");
  assert.equal(purchasing.statusRefusal({ number: 1, status: "Ordered" }, "receive"), null);
  const copy = purchasing.duplicateInput({ ...poInput(), id: "x", number: 1, status: "Closed", referenceNumber: "INV-9", carrier: "BlueDart", trackingNumber: "T1", estimatedArrival: "2026-12-20", deliverTo: "Studio", timeline: [{}], lines: [poLine({ accepted: 3, rejected: 1, supplierSku: "M-1" })] });
  assert.deepEqual(copy.lines, [{ productId: "prod-002", metal: "18K Rose Gold", supplierSku: "M-1", quantity: 4, cost: 120050, taxRate: 300 }], "nothing received, no line ids");
  assert.equal(copy.deliverTo, "Studio");
  for (const left of ["referenceNumber", "carrier", "trackingNumber", "estimatedArrival", "timeline", "status", "number"]) assert.equal(copy[left], undefined, left);
});

test("purchase orders change stock only through the stock function, and only through their own routes", () => {
  const route = read("src/app/api/admin/[resource]/route.ts");
  assert.doesNotMatch(route.match(/const entities = new Set<EntityName>\(\[([\s\S]*?)\]\);/)[1], /supplier|purchase/i, "the generic route does not know suppliers or purchase orders");
  assert.doesNotMatch(types.match(/export type EntityName = [^;]+;/)[0], /supplier|purchase/i);
  assert.match(route, /try \{\s*adminRepository\.remove\(resource as EntityName, id, session\.email\);\s*\} catch/, "a refused delete answers with its reason");
  assert.match(inventoryStore, /mergeStockChanges\(changes\)\.filter\(change => change\.available !== 0 \|\| change\.committed !== 0 \|\| \(change\.incoming \?\? 0\) !== 0\)/, "a change to Incoming alone is kept");
  assert.match(inventoryStore, /incomingAfter: incoming\.get\(productId\)\?\.\[change\.metal\] \?\? 0/, "Incoming after is read back from the purchase orders");
  assert.match(inventoryStore, /if \(!columns\.has\("incoming_change"\)\) db\.exec\("ALTER TABLE inventory_log ADD COLUMN incoming_change/, "a history table made before purchase orders gets the columns");
  assert.match(repository, /const incomingProblem = kind === "products" \? productDeleteProblem\(db, id\) : null;\s*if \(incomingProblem\) throw new Error\(incomingProblem\);\s*if \(kind === "products"\) recordProductDeleted/, "a product with pieces to come is not deleted");
  const store = read("src/lib/purchase-order-store.ts");
  assert.match(store, /class Refused extends Error/);
  assert.match(store, /return db\.transaction\(work\)\.immediate\(\);/, "a refusal rolls the whole action back");
  assert.match(store, /if \(request\.seenUpdatedAt !== stored\.updatedAt\) return refuse\([^)]*409/, "a stale write is refused with 409");
  assert.doesNotMatch(store, /stockByMetal|INSERT INTO inventory_log/, "stock and the history change only through changeStock");
  for (const file of ["src/app/api/admin/suppliers/route.ts", "src/app/api/admin/purchase-orders/route.ts", "src/app/api/admin/purchase-orders/[id]/route.ts"]) {
    for (const handler of read(file).split("export async function ").slice(1)) {
      const session = handler.indexOf("getAdminSession()");
      assert.ok(session >= 0, `${file}: every handler checks the session`);
      const body = handler.indexOf("request.json(");
      if (body >= 0) assert.ok(session < body, `${file}: the session is checked before the body is read`);
    }
  }
  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Inventory", href: "\/admin\/inventory", icon: "box" \}, \{ label: "Purchase orders", href: "\/admin\/purchase-orders"/);
});

test("an engraving takes up to 30 letters, numbers, spaces and simple punctuation, and is written the same way everywhere", () => {
  assert.equal(ENGRAVING_MAX_LENGTH, 30);
  for (const value of ["Forever", "A & B 12/05/2026", "Toujours à toi", "Mom's ring!", "Love + light, always?", "AB-CD.EF", "x".repeat(30)]) assert.equal(engravingError(value), null, value);
  assert.equal(normalizeEngraving("  Mom\u2019s   ring "), "Mom's ring", "curly apostrophes from phone keyboards, extra spaces and the ends are tidied");
  assert.equal(normalizeEngraving("Zoe\u0308"), "Zo\u00eb", "a decomposed accent is composed");
  assert.equal(engravingError("Zoe\u0308"), null);
  assert.equal(engravingError(`   ${"x".repeat(30)}   `), null, "the length is counted after tidying");
  for (const value of ["", "   "]) assert.match(engravingError(value) ?? "", /^Enter your engraving, or untick Add engraving\.$/, JSON.stringify(value));
  assert.match(engravingError("x".repeat(31)) ?? "", /^An engraving can be up to 30 characters\.$/);
  for (const value of ["I ❤ you", "😀", "\"Forever\"", "A · B", "नमस्ते", "永远", "<b>", "50%", "#1", "a=b"]) {
    assert.match(engravingError(value) ?? "", /^An engraving can use letters, numbers, spaces and \. , ' & - ! \? \/ \+ only\.$/, value);
  }
  assert.equal(engravingText("Forever"), "Engraving “Forever”");
});

test("rings offer a free engraving under the ring size dropdown, and an empty or unusable engraving never reaches the bag", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  const sizes = page.indexOf("RING_SIZES.map(");
  const box = page.indexOf('{isRing ? <div className="engraving-option">');
  const buttons = page.indexOf('<div className="pdp-buttons">');
  assert.ok(sizes > 0 && sizes < box && box < buttons, "the engraving box sits between the ring size dropdown and Add to cart, on rings only");
  assert.match(page, /const \[engrave, setEngrave\] = useState\(false\);/, "the box starts unticked");
  assert.match(page, /<input type="checkbox" checked=\{engrave\}.*?\/>Add engraving \(free\)<\/label>/);
  assert.match(page, /\{engrave \? <div className="engraving-field">/, "the text field shows only while the box is ticked");
  assert.match(page, /maxLength=\{ENGRAVING_MAX_LENGTH\}/);
  assert.match(page, /\{engraving\.length\} \/ \{ENGRAVING_MAX_LENGTH\}/, "a character count");
  assert.match(page, /const engravingProblem = isRing && engrave \? engravingError\(engraving\) : null;/);
  assert.match(page, /if \(engravingProblem\) \{\s*setEngravingTried\(true\);\s*engravingInput\.current\?\.focus\(\);\s*return;\s*\}/, "an empty or unusable engraving must not reach the bag");
  assert.match(page, /addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize, engraving: isRing && engrave \? normalizeEngraving\(engraving\) : undefined \}\)/, "only a ticked box sends the engraving, tidied the way the server stores it, and it does not change the price");
});

test("the engraving reaches the bag, the discount quote and the order, and checkout checks it again", () => {
  const line = { slug: "aaria-bezel-light", metal: "18K Rose Gold", carat: "1.10ct", ringSize: "12" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line, engraving: undefined }), "a line without an engraving keeps its key");
  assert.notEqual(cartLineKey({ ...line, engraving: "Forever" }), cartLineKey({ ...line, engraving: "Always" }));
  assert.notEqual(cartLineKey({ ...line, engraving: "Forever" }), cartLineKey(line));
  assert.match(read("src/components/commerce/cart-store.tsx"), /ringSize: product\.ringSize, engraving: product\.engraving, quantity: 1/);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    assert.match(read(file), /\{item\.engraving \? <span className="cart-engraving">\{engravingText\(item\.engraving\)\}<\/span> : null\}<\/p>/, `${file} must show the engraving`);
  }
  assert.match(read("src/components/commerce/cart-store.tsx"), /export const bagLine = \(item: CartItem\) => \(\{[^\n]*ringSize: item\.ringSize, engraving: item\.engraving \}\);/, "the discount quote must send the engraving");
  assert.match(read("src/components/commerce/cart-store.tsx"), /items: itemsRef\.current\.map\(bagLine\)/, "the bag sends every line with it");
  assert.match(read("src/app/checkout/page.tsx"), /items: items\.map\(bagLine\),/, "and so does checkout");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/quote/route.ts"]) {
    assert.match(read(file), /ringSize: item\.ringSize, engraving: item\.engraving \}/, `${file} must pass the engraving on`);
  }
  assert.match(repository, /const engraving = orderedEngraving\(product, item\);/);
  assert.match(repository, /ringSize && ringSizeText\(ringSize\), engraving && engravingText\(engraving\)\]\.filter\(Boolean\)/, "the order line records the engraving after the ring size");
  assert.match(repository, /const problem = product\.jewelryType !== "ring" \? "Only rings can be engraved\." : engravingError\(text\);\s*if \(problem\) throw new Error/, "checkout must refuse an engraving on other pieces, and one the product page would refuse");
  assert.match(repository, /return normalizeEngraving\(text\);/);
});

test("a deployed site never signs cookies or admits sign-ins with the demo key and password in the repository", () => {
  const strong = "x".repeat(MIN_SESSION_SECRET_LENGTH);
  // Off Vercel (next dev, a local next start) the demo values keep working, and set values win.
  assert.equal(sessionSecret({}), "gemoire-local-demo-session-secret");
  assert.equal(adminPassword({}), "demo123");
  assert.equal(usesDemoPassword({}), true);
  assert.equal(sessionSecret({ GEMOIRE_SESSION_SECRET: "local" }), "local");
  assert.equal(adminPassword({ GEMOIRE_ADMIN_PASSWORD: "set-here" }), "set-here");
  assert.equal(usesDemoPassword({ GEMOIRE_ADMIN_PASSWORD: "set-here" }), false);
  // On Vercel nothing falls back: a missing or short key, or a missing password, is null and the admin stays locked.
  assert.equal(sessionSecret({ VERCEL: "1" }), null);
  assert.equal(sessionSecret({ VERCEL: "1", GEMOIRE_SESSION_SECRET: "too-short" }), null);
  assert.equal(sessionSecret({ VERCEL: "1", GEMOIRE_SESSION_SECRET: `  ${strong}  ` }), strong);
  assert.equal(adminPassword({ VERCEL: "1" }), null);
  assert.equal(adminPassword({ VERCEL: "1", GEMOIRE_ADMIN_PASSWORD: "set-on-vercel" }), "set-on-vercel");
  assert.equal(usesDemoPassword({ VERCEL: "1" }), false, "a deployed site never names the demo password");
  // Both cookie signers take their key from auth-config, and nothing else carries a fallback key.
  for (const file of ["src/lib/admin-auth.ts", "src/lib/storefront-access.ts"]) {
    const source = read(file);
    assert.match(source, /sessionSecret\(\)/, `${file} must sign with sessionSecret()`);
    assert.doesNotMatch(source, /GEMOIRE_SESSION_SECRET\s*\|\|/, `${file} must not fall back to a key of its own`);
  }
  assert.match(read("src/lib/admin-auth.ts"), /if \(!expected\) return null;/, "no session verifies without a key");
  assert.match(read("src/app/login/page.tsx"), /\{demoHint && /, "a production build must not show the demo password");
});

test("rings offer the US sizes of the ring size guide, written the same way everywhere", () => {
  const guide = read("src/app/ring-sizing/page.tsx");
  assert.match(guide, /\{RING_SIZE_CHART\.map\(\(row\) => \(\s*<tr key=\{row\.us\}>\s*<td className="rs-chart-size">\{row\.us\}<\/td>\s*<td>\{row\.diameter\}<\/td>\s*<td className="rs-chart-circumference">\{row\.circumference\}<\/td>/, "the size guide prints the chart the product page's sizes come from");
  assert.doesNotMatch(guide, /India|<th>UK<\/th>/, "the guide no longer reads off India sizes");
  assert.deepEqual([...RING_SIZES], RING_SIZE_CHART.map(row => row.us));
  assert.deepEqual([...RING_SIZES], Array.from({ length: 21 }, (_, index) => String(3 + index / 2)), "US 3 to 13 in half sizes");
  for (const row of RING_SIZE_CHART) {
    // A US size is an inside diameter of 11.63 mm plus 0.8128 mm per size.
    const diameter = 11.63 + 0.8128 * Number(row.us);
    assert.equal(row.diameter, diameter.toFixed(1), `US ${row.us} diameter`);
    assert.equal(row.circumference, (Math.PI * diameter).toFixed(1), `US ${row.us} circumference`);
  }
  assert.deepEqual(RING_SIZE_CHART.find(row => row.us === "7"), { us: "7", diameter: "17.3", circumference: "54.4" });
  for (const value of ["3", "6.5", "12", "13"]) assert.ok(isRingSize(value), value);
  for (const value of [12, 6.5, "2.5", "13.5", "6.25", "7.0", "18", "", " 12", undefined, null]) assert.equal(isRingSize(value), false, JSON.stringify(value));
  assert.equal(ringSizeText("6.5"), "Ring size 6.5 (US)");
  assert.match(read("src/components/commerce/product-detail.tsx"), /<span id=\{ringSizeLabelId\}>Ring size \(US\)<\/span>/);
});

test("the product page asks rings for a size where the Setting buttons were, and drops the Setting choice", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  assert.doesNotMatch(page, /setSetting|"Solitaire", "Bezel"|<span>Setting<\/span><div className="variant-choices">/, "the Setting buttons must be gone");
  assert.match(page, /<span>Setting<\/span><b>\{product\.setting\}<\/b>/, "The Details still names the product's own setting");
  assert.match(page, /const isRing = product\.jewelryType === "ring";/);
  assert.match(page, /<OptionSelect labelledBy=\{ringSizeLabelId\} placeholder="Select" value=\{ringSize\} onChange=\{size => \{ setRingSize\(size\); setRingSizeMissing\(false\); \}\} options=\{RING_SIZES\.map\(size => \(\{ value: size, label: size \}\)\)\}/, "the sizes are a dropdown that opens on Select");
  assert.match(page, /useState<RingSize>\(\)/, "no ring size is chosen until the shopper picks one");
  assert.match(page, /if \(isRing && !ringSize\) \{[^}]*setRingSizeMissing\(true\);[^}]*return;/, "a ring without a size must not reach the bag");
  assert.match(page, /addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize[,} ]/);
  assert.match(page, /<Link href="\/ring-sizing">Size guide<\/Link>/);
});

test("the diamond size and the ring size are dropdowns that work with a keyboard", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  const select = read("src/components/commerce/option-select.tsx");
  assert.doesNotMatch(page, /<select\b|ring-size-choices|diamond-size-select/, "both choices use the one dropdown");
  assert.equal(page.split("<OptionSelect ").length - 1, 2);
  assert.match(page, /<OptionSelect labelledBy=\{caratLabelId\} value=\{carat\} onChange=\{setCarat\} options=\{caratChoices\(product\)\.map\(/, "the diamond dropdown lists the carats checkout accepts, and always has one chosen");
  assert.match(page, /invalid=\{ringSizeMissing\} describedBy=\{ringSizeMissing \? `\$\{ringSizeLabelId\}-message` : undefined\}\/>\{ringSizeMissing \? <p className="ring-size-message" id=\{`\$\{ringSizeLabelId\}-message`\} role="alert">/, "a missing ring size marks the dropdown and names the message");
  assert.match(page, /ringSizeGroup\.current\?\.querySelector\("button"\)\?\.focus\(\);/, "and focus goes to the dropdown");
  // The ARIA select-only combobox: focus stays on the button, the highlighted row is its active descendant.
  for (const attribute of ['role="combobox"', 'aria-haspopup="listbox"', "aria-expanded={open}", "aria-controls={`${id}-list`}", "aria-labelledby={labelledBy}", "aria-activedescendant={open ? rowId(active) : undefined}", 'role="listbox"', 'role="option"', "aria-selected={index === selected}", "hidden={!open}"]) {
    assert.ok(select.includes(attribute), `the dropdown needs ${attribute}`);
  }
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp", "Enter", "Escape", "Tab"]) assert.ok(select.includes(`"${key}"`), `the dropdown must answer ${key}`);
  assert.match(select, /if \(next !== value\) \(onChange as/, "choosing the row that is already chosen changes nothing");
  assert.match(select, /if \(!root\.current\?\.contains\(event\.target as Node\)\) setOpen\(false\);/, "a press outside closes the list");
  // The list is placed from these numbers before it is drawn, so they have to be the ones the stylesheet uses.
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = selector => {
    const found = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}`);
    return found[1];
  };
  const constant = name => Number(select.match(new RegExp(`const ${name} = (\\d+);`))?.[1]);
  assert.ok(rule(".option-select-option").includes(`min-height: ${constant("ROW_HEIGHT")}px;`), "rows are as tall as the component assumes");
  assert.ok(rule(".option-select-trigger").includes("min-height: 44px;"), "a 44px target on phones");
  assert.ok(rule(".option-select-list").includes(`max-height: ${constant("LIST_MAX_HEIGHT")}px;`));
  assert.ok(rule(".option-select-list").includes(`top: calc(100% + ${constant("LIST_GAP")}px);`));
  assert.match(rule(".option-select-list[hidden]"), /display: none;/, "the closed list takes no room");
  assert.equal(constant("LIST_MAX_HEIGHT"), 6.5 * constant("ROW_HEIGHT") + 2, "half a row shows that the thirteen sizes scroll");
  const zIndex = Number(rule(".option-select-list").match(/z-index: (\d+);/)?.[1]);
  assert.ok(zIndex > 5 && zIndex < 50, "the list is over the page and under the sticky header");
});

test("typing on an option dropdown moves to the row that starts with what was typed", () => {
  // A list of its own: the search is about rows of text, whatever sizes the rings are offered in.
  const sizes = ["Select", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18"];
  const at = size => sizes.indexOf(size);
  assert.equal(typeaheadMatch(sizes, "1", 0), at("10"), "one key finds the first row that starts with it");
  assert.equal(typeaheadMatch(sizes, "12", at("10")), at("12"), "keys typed together are one word");
  assert.equal(typeaheadMatch(sizes, "1", at("10")), at("11"), "the same key again steps to the next row");
  assert.equal(typeaheadMatch(sizes, "11", at("10")), at("11"));
  assert.equal(typeaheadMatch(sizes, "8", at("18")), at("8"), "the search wraps round");
  assert.equal(typeaheadMatch(sizes, "88", at("8")), at("8"));
  assert.equal(typeaheadMatch(sizes, "S", at("12")), 0, "upper or lower case");
  assert.equal(typeaheadMatch(sizes, "x", at("9")), at("9"), "no match stays put");
  assert.equal(typeaheadMatch(sizes, "", at("9")), at("9"));
  assert.equal(typeaheadMatch(["1.20ct · VS1", "1.50ct · VS1", "2.00ct · VVS1"], "2", 0), 2);
  assert.equal(typeaheadMatch(["1.20ct · VS1", "1.50ct · VS1", "2.00ct · VVS1"], "1.5", 0), 1);
  assert.equal(typeaheadMatch([], "1", 0), 0);
  assert.ok(TYPEAHEAD_RESET_MS >= 500 && TYPEAHEAD_RESET_MS <= 1000);
});

test("the ring size reaches the bag, the discount quote and the order", () => {
  const line = { slug: "aaria-cathedral-oval", metal: "Platinum", carat: "1.70ct" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line, ringSize: undefined }), "pieces without a ring size keep their key");
  assert.notEqual(cartLineKey({ ...line, ringSize: "12" }), cartLineKey({ ...line, ringSize: "13" }));
  assert.notEqual(cartLineKey({ ...line, ringSize: "12" }), cartLineKey(line));
  assert.match(read("src/components/commerce/cart-store.tsx"), /carat: product\.carat, ringSize: product\.ringSize, /);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    assert.match(read(file), /\{item\.carat\} · \{item\.metal\}\{item\.ringSize \? ` · \$\{ringSizeText\(item\.ringSize\)\}` : null\}/, `${file} must show the ring size`);
  }
  assert.match(read("src/components/commerce/cart-store.tsx"), /export const bagLine = [^\n]*carat: item\.carat, ringSize: item\.ringSize[,} ]/, "the discount quote must send the ring size");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/quote/route.ts"]) {
    const source = read(file);
    assert.match(source, /carat: item\.carat, ringSize: item\.ringSize[,} ]/, `${file} must pass the ring size on`);
    assert.doesNotMatch(source, /setting/, `${file} must not take a setting from the browser`);
  }
  assert.match(repository, /const ringSize = orderedRingSize\(product, item\);/);
  assert.match(repository, /const variant = \[[^;]*?(product\.metal\[0\]|metal), product\.setting, ringSize && ringSizeText\(ringSize\)[,\]]/, "the order records the metal, the product's own setting and the ring size");
  assert.match(repository, /type StorefrontLineInput = \{ key\?: string; slug: string; quantity: number; usdPrice\?: number; metal\?: string; carat\?: string; ringSize\?: string; engraving\?: string \};/);
  assert.doesNotMatch(repository, /item\.setting/, "checkout no longer takes a setting from the browser");
  assert.match(repository, /if \(product\.jewelryType !== "ring"\) return undefined;\s*if \(!isRingSize\(item\.ringSize\)\) throw new Error/, "checkout must refuse a ring without a valid size");
});

// ── Admin → Menus (src/lib/menus.ts) ──

const menuContext = (extra = {}) => ({ id: "menu-x", now: "2026-12-10T10:00:00.000Z", takenHandles: new Set(["footer"]), ...extra });
const menuItem = (id, title, url, children = [], extra = {}) => ({ id, title, url, children, ...extra });

test("menus: a save is checked field by field, and what passes is stored tidy", () => {
  const ok = checkMenu({ title: "  Holiday   menu ", items: [menuItem("a", " Sale ", "/collections/sale")] }, menuContext());
  assert.equal(ok.errors, undefined);
  assert.equal(ok.menu.title, "Holiday menu", "the name is one line, trimmed");
  assert.equal(ok.menu.handle, "holiday-menu", "an empty handle is made from the name");
  assert.equal(ok.menu.items[0].title, "Sale");
  assert.equal(ok.menu.createdAt, "2026-12-10T10:00:00.000Z");
  assert.equal(ok.menu.editedAt, "2026-12-10T10:00:00.000Z");
  const stored = { ...ok.menu, createdAt: "2026-01-01T00:00:00.000Z" };
  assert.equal(checkMenu({ title: "Holiday menu", items: [] }, menuContext({ stored, now: "2026-12-11T00:00:00.000Z" })).menu.createdAt, "2026-01-01T00:00:00.000Z", "createdAt comes from the stored menu");

  assert.equal(checkMenu({ title: "", items: [] }, menuContext()).errors.title, "Enter a name for the menu.");
  assert.equal(checkMenu({ title: "x".repeat(MENU_LIMITS.name), items: [] }, menuContext()).errors, undefined, "a name at the limit");
  assert.match(checkMenu({ title: "x".repeat(MENU_LIMITS.name + 1), items: [] }, menuContext()).errors.title, /up to 60 characters/);
  assert.match(checkMenu({ title: "Footer", items: [] }, menuContext()).errors.handle, /already has the handle "footer"/, "handles are unique");
  assert.match(checkMenu({ title: "A", handle: "Bad Handle", items: [] }, menuContext()).errors.handle, /lowercase letters/);
  assert.match(checkMenu({ title: "A", handle: "a--b", items: [] }, menuContext()).errors.handle, /single hyphens/);
  assert.equal(checkMenu({ title: "A", handle: "MAIN-menu", items: [] }, menuContext()).menu.handle, "main-menu", "a typed handle is read in lower case");
  assert.equal(handleFromName("Crème Brûlée — Menu!"), "creme-brulee-menu");

  const label = (title) => checkMenu({ title: "A", items: [menuItem("i", title, "/")] }, menuContext()).errors?.["item.i.title"];
  assert.equal(label(""), "Enter a label.");
  assert.equal(label("x".repeat(MENU_LIMITS.label)), undefined);
  assert.match(label("x".repeat(MENU_LIMITS.label + 1)), /up to 80 characters/);

  const link = (url, children = []) => checkMenu({ title: "A", items: [menuItem("i", "Item", url, children)] }, menuContext()).errors?.["item.i.url"];
  for (const good of ["/", "/collections/sale?filter=Platinum", "/about#origins", "#top", "https://www.instagram.com/gemoire", "http://example.com/x", "mailto:hello@gemoire.com", "tel:+918849760876"]) assert.equal(link(good), undefined, good);
  for (const [bad, why] of [["javascript:alert(1)", /starts with \//], ["ftp://example.com", /starts with \//], ["//evil.example", /single \//], ["/a\\b", /single \//], ["/a b", /spaces/], ["https://localhost", /full web address/], ["#", /heading/], ["mailto:nobody", /starts with \//], ["/" + "x".repeat(MENU_LIMITS.url), /500 characters/]]) assert.match(link(bad), why, bad);
  assert.match(link(""), /Add a link, or add sub-items/, "an item with no link and nothing under it goes nowhere");
  assert.equal(link("", [menuItem("c", "Child", "/faq")]), undefined, "an item with sub-items may be a heading without a link");
  const auto = checkMenu({ title: "A", items: [menuItem("h", "Panel", "", [menuItem("c", "Collections", "", [menuItem("x", "Dropped", "/")], { auto: "header-collections" })])] }, menuContext());
  assert.equal(auto.errors, undefined, "an automatic item needs no link");
  assert.deepEqual(auto.menu.items[0].children[0].children, [], "an automatic item keeps no sub-items of its own");
  assert.equal(checkMenu({ title: "A", items: [menuItem("c", "Collections", "", [], { auto: "something-else" })] }, menuContext()).errors["item.c.url"].startsWith("Add a link"), true, "an unknown automatic kind is no automatic item");

  const deep = (levels) => { let node = menuItem(`l${levels}`, "Leaf", "/"); for (let level = levels - 1; level >= 1; level -= 1) node = menuItem(`l${level}`, "Level", "", [node]); return [node]; };
  assert.equal(checkMenu({ title: "A", items: deep(MENU_LIMITS.depth) }, menuContext()).errors, undefined, "three levels");
  assert.match(checkMenu({ title: "A", items: deep(MENU_LIMITS.depth + 1) }, menuContext()).errors.items, /3 levels deep at most/);
  const many = (count) => Array.from({ length: count }, (_, index) => menuItem(`n${index}`, `Item ${index}`, "/"));
  assert.equal(checkMenu({ title: "A", items: many(MENU_LIMITS.items) }, menuContext()).errors, undefined, "200 items");
  assert.match(checkMenu({ title: "A", items: many(MENU_LIMITS.items + 1) }, menuContext()).errors.items, /up to 200 items. This one has 201/);

  const ids = checkMenu({ title: "A", items: [menuItem("same", "One", "/"), menuItem("same", "Two", "/"), menuItem("bad id!", "Three", "/")] }, menuContext()).menu.items.map(item => item.id);
  assert.equal(ids[0], "same");
  assert.equal(new Set(ids).size, 3, "a repeated or malformed item id is replaced");
  assert.match(ids[2], /^item-[a-z0-9]+$/);
});

test("menus: items move up, down, into the item above and out a level, never past three levels", () => {
  const tree = [menuItem("a", "A", "/a"), menuItem("b", "B", "", [menuItem("b1", "B1", "/b1", [menuItem("b1x", "B1x", "/x")]), menuItem("b2", "B2", "/b2")]), menuItem("c", "C", "/c"), menuItem("auto", "Collections", "", [], { auto: "header-collections" }), menuItem("d", "D", "/d")];
  const titles = (items) => items.map(item => item.id + (item.children.length ? `(${titles(item.children)})` : "")).join(",");
  assert.equal(titles(moveItem(tree, "c", -1)), "a,c,b(b1(b1x),b2),auto,d");
  assert.equal(titles(moveItem(tree, "b2", -1)), "a,b(b2,b1(b1x)),c,auto,d", "moves stay among siblings");
  assert.equal(titles(moveItem(tree, "a", -1)), titles(tree), "the first item can't move up");
  assert.equal(titles(moveItemTo(tree, "a", 99)), "b(b1(b1x),b2),c,auto,d,a", "a drag past the end is the last place");
  assert.equal(titles(indentItem(tree, "c")), "a,b(b1(b1x),b2,c),auto,d", "into the item above, as its last sub-item");
  assert.equal(titles(indentItem(tree, "b2")), "a,b(b1(b1x,b2)),c,auto,d");
  assert.equal(titles(indentItem(tree, "b")), titles(tree), "B and its two levels below can't go a level deeper");
  assert.equal(itemMoves(tree, "b").into, null);
  assert.equal(itemMoves(tree, "d").into, null, "nothing moves into an automatic item");
  assert.equal(titles(outdentItem(tree, "b1")), "a,b(b2),b1(b1x),c,auto,d", "out of its parent, right after it");
  assert.equal(titles(outdentItem(tree, "a")), titles(tree), "a top-level item has no level to move out to");
  assert.deepEqual(itemMoves(tree, "b1"), { up: false, down: true, into: null, out: true });
  assert.equal(titles(removeItem(tree, "b1")), "a,b(b2),c,auto,d", "deleting an item deletes its sub-items");
  assert.equal(titles(appendItem(tree, "b2", menuItem("new", "New", "/n"))), "a,b(b1(b1x),b2(new)),c,auto,d");
  assert.equal(updateItem(tree, "b1x", { title: "Changed" })[1].children[0].children[0].title, "Changed");
  assert.equal(countItems(tree), 8);
  assert.equal(itemHeight(tree[1]), 3);
  assert.equal(findItem(tree, "b1x").depth, 3);
  assert.equal(findItem(tree, "b1x").parent.id, "b1");
});

test("menus: the storefront draws the placed menus, and a new database starts with the links it showed before", () => {
  const lists = { "header-collections": [{ title: "Aaria", url: "/collections/aaria" }, { title: "Mira", url: "/collections/mira" }] };
  const resolved = resolveMenuItems([
    menuItem("top", "Rings", "/collections/engagement", [menuItem("auto", "Collections", "", [], { auto: "header-collections" }), menuItem("empty", "Heading", "", [menuItem("emptyauto", "Nothing", "", [], { auto: "header-collections" })])]),
  ], lists);
  assert.deepEqual(resolved[0].children[0].children.map(item => [item.id, item.title, item.url]), [["auto-0", "Aaria", "/collections/aaria"], ["auto-1", "Mira", "/collections/mira"]], "an automatic item becomes its list");
  assert.equal(resolveMenuItems([menuItem("h", "Collections", "", [], { auto: "header-collections" })], { "header-collections": [] }).length, 0, "an empty automatic list without a link is left out");
  assert.equal(resolveMenuItems([menuItem("h", "Heading", "", [menuItem("a", "Collections", "", [], { auto: "header-collections" })])], { "header-collections": [] }).length, 0, "and so is a heading left with nothing under it");

  const columns = megaColumns({ id: "p", title: "Panel", url: "", children: [
    { id: "l1", title: "Loose one", url: "/1", children: [] },
    { id: "c1", title: "Column", url: "/col", children: [{ id: "x", title: "X", url: "/x", children: [] }] },
    { id: "l2", title: "Loose two", url: "/2", children: [] },
  ] });
  assert.deepEqual(columns.map(column => [column.title, column.links.map(link => link.title)]), [["", ["Loose one", "Loose two"]], ["Column", ["X"]]], "sub-items without sub-items share one column, placed where the first is");

  const { menus, placement } = defaultMenus("2026-12-10T00:00:00.000Z");
  assert.deepEqual(placement, { header: "menu-main", footer: "menu-footer" });
  const [main, footer] = menus;
  assert.deepEqual(main.items.map(item => [item.title, item.url]), [["Sale", "/collections/sale"], ["Ready-to-Ship", "/collections/ready-to-ship"], ["Engagement Rings", "/collections/engagement"], ["Wedding Rings", "/collections/wedding"], ["Jewelry", "/collections/fine-jewelry"]], "the header's five links, in their order: Ring Styles, Loose Stones and Gifts left it (the owner's request, 2026-12-14)");
  for (const title of ["Engagement Rings", "Wedding Rings"]) {
    assert.deepEqual(main.items.find(item => item.title === title).children, [], `${title} opens its page on click, with no mega menu (the owner's request, 2026-12-14)`);
  }
  const jewelry = main.items.find(item => item.title === "Jewelry");
  assert.deepEqual(jewelry.children.map(child => child.title), ["Shop by metal", "Collections", "Guidance"], "Jewelry opens the mega menu it opened before");
  assert.equal(jewelry.children[1].auto, "header-collections");
  assert.deepEqual(jewelry.children[2].children.map(link => [link.title, link.url]), [["Diamond education", "/faq"], ["Our craft promise", "/faq"], ["Book an appointment", "/showroom"], ["Find your setting", "/"]]);
  // The footer's links are the owner's list of 2026-12-15 (tests/client-reviews.test.mjs has every link).
  assert.deepEqual(footer.items.map(group => [group.title, group.children.length]), [["Shop", 5], ["About Us", 4], ["Client Care", 5], ["Policies", 3]]);
  assert.equal(footer.items[0].children.find(link => link.title === "Fine Jewelry").url, "/collections/fine-jewelry", "the footer's broken Fine jewellery link goes to the real page");
  for (const menu of menus) assert.equal(checkMenu(menu, menuContext({ takenHandles: new Set() })).errors, undefined, `${menu.title} passes its own check`);
  const allIds = [...walkItems([...main.items, ...footer.items])].map(entry => entry.item.id);
  assert.equal(new Set(allIds).size, allIds.length, "every seeded item has its own id");

  assert.match(placeMenu(placement, "menu-main", "none").error, /header always shows a menu/, "a menu can't leave its place empty");
  assert.match(placeMenu(placement, "menu-main", "footer").error, /header always shows a menu/);
  assert.deepEqual(placeMenu(placement, "menu-main", "header").placement, placement);
  assert.deepEqual(placeMenu(placement, "menu-new", "footer").placement, { header: "menu-main", footer: "menu-new" }, "another menu takes the footer's place");
  assert.deepEqual(placeMenu(placement, "menu-new", "none").placement, placement);
  assert.deepEqual(menuPlaces(placement, "menu-footer"), ["footer"]);

  const targets = [{ url: "/collections/sale", title: "Sale", kind: "collection" }, { url: "/", title: "Home", kind: "page" }];
  assert.equal(describeLink("/collections/sale?filter=Gold#top", targets).target.title, "Sale");
  assert.equal(describeLink("/collections/sale/", targets).target.title, "Sale", "a trailing slash is the same page");
  assert.equal(describeLink("/", targets).target.title, "Home");
  assert.equal(describeLink("/collections/nope", targets).missing, true);
  assert.equal(describeLink("https://example.com", targets).missing, false, "another website is not judged");
  assert.equal(tidyLink(" https://gemorejewels.vercel.app/collections/sale?x=1#y ", ["gemorejewels.vercel.app"]), "/collections/sale?x=1#y", "a pasted address on this site is kept as its path");
  assert.equal(tidyLink("https://example.com/a", ["gemorejewels.vercel.app"]), "https://example.com/a");
  assert.equal(menuSummary(main), "Sale, Ready-to-Ship, Engagement Rings, Wedding Rings, Jewelry");
  assert.ok(!footer.items[0].children.some(link => link.url === "/ring-styles"), "Best Sellers took the footer's Ring styles place (the owner's list, 2026-12-15)");
});

test("menus: a main menu seeded before 2026-12-14 loses the mega menus under Engagement Rings and Wedding Rings, each once", () => {
  assert.deepEqual(DIRECT_HEADER_LINKS, [{ key: "menu-engagement-panel-v1", url: "/collections/engagement" }, { key: "menu-wedding-panel-v1", url: "/collections/wedding" }], "one key per link, so each change runs once on its own");
  const ENGAGEMENT = ["/collections/engagement"], WEDDING = ["/collections/wedding"], BOTH = DIRECT_HEADER_LINKS.map(link => link.url);
  const panel = (prefix) => [
    menuItem(`${prefix}-metal`, "Shop by metal", "", [menuItem(`${prefix}-pt`, "Platinum", "/collections/engagement")]),
    menuItem(`${prefix}-auto`, "Collections", "", [], { auto: "header-collections" }),
    menuItem(`${prefix}-guide`, "Guidance", "", [menuItem(`${prefix}-faq`, "Diamond education", "/faq")]),
  ];
  const oldMain = {
    id: "menu-main", title: "Main menu", handle: "main-menu", createdAt: "2026-12-10T00:00:00.000Z", editedAt: "2026-12-11T00:00:00.000Z",
    items: [menuItem("sale", "Sale", "/collections/sale"), menuItem("eng", "Engagement Rings", "/collections/engagement", panel("e")), menuItem("wed", "Wedding Rings", "/collections/wedding", panel("w")), menuItem("jew", "Jewelry", "/collections/fine-jewelry", panel("j"))],
  };
  const before = structuredClone(oldMain);
  const without = (menu, indexes) => ({ ...menu, items: menu.items.filter((_, index) => !indexes.includes(index)) });

  const changed = withoutHeaderPanels(oldMain, ENGAGEMENT);
  assert.deepEqual(oldMain, before, "the stored menu is not changed in place");
  assert.deepEqual(changed.items[1], { id: "eng", title: "Engagement Rings", url: "/collections/engagement", children: [] }, "the item keeps its id, title and link");
  assert.deepEqual(without(changed, [1]), without(before, [1]), "everything else is as it was, Wedding Rings' panel and editedAt too (the store moves editedAt on)");
  assert.equal(checkMenu(changed, menuContext({ id: "menu-main", takenHandles: new Set() })).errors, undefined, "the changed menu passes its own check");
  assert.equal(withoutHeaderPanels(changed, ENGAGEMENT), null, "a second run has nothing to change");

  const weddingOnly = withoutHeaderPanels(oldMain, WEDDING);
  assert.deepEqual(weddingOnly.items[2], { id: "wed", title: "Wedding Rings", url: "/collections/wedding", children: [] });
  assert.deepEqual(without(weddingOnly, [2]), without(before, [2]), "with only the Wedding Rings key missing, Engagement Rings keeps the sub-items it has now");
  const both = withoutHeaderPanels(oldMain, BOTH);
  assert.deepEqual(both.items.slice(1, 3).map(item => [item.id, item.title, item.url, item.children]), [["eng", "Engagement Rings", "/collections/engagement", []], ["wed", "Wedding Rings", "/collections/wedding", []]], "both at once, as on a database that has neither key");
  assert.deepEqual(without(both, [1, 2]), without(before, [1, 2]), "and nothing else changes");
  assert.equal(withoutHeaderPanels(both, BOTH), null);
  assert.equal(withoutHeaderPanels(oldMain, []), null, "no link due, nothing to change");

  assert.equal(withoutHeaderPanels(defaultMenus("2026-12-14T00:00:00.000Z").menus[0], BOTH), null, "a menu from today's seed has nothing to change");
  assert.equal(withoutHeaderPanels({ ...oldMain, id: "menu-holiday" }, BOTH), null, "a menu the owner made is left alone, wherever it is placed");
  const renamed = withoutHeaderPanels({ ...oldMain, items: [menuItem("eng", "Bridal", "/collections/engagement", panel("e")), menuItem("wed", "Bands", "/collections/wedding", panel("w"))] }, BOTH);
  assert.deepEqual(renamed.items.map(item => [item.title, item.children]), [["Bridal", []], ["Bands", []]], "a renamed item is found by its link");
  for (const url of ["/collections/engagement?metal=Platinum", "/collections/engagement/", "/collections/wedding?metal=Platinum", "/collections/wedding/", "/collections/fine-jewelry", ""]) {
    assert.equal(withoutHeaderPanels({ ...oldMain, items: [menuItem("x", "Rings", url, panel("x"))] }, BOTH), null, `a top-level item linking to "${url}" keeps its panel`);
  }
  assert.equal(withoutHeaderPanels({ ...oldMain, items: [menuItem("x", "Rings", "/collections/wedding", panel("x"))] }, ENGAGEMENT), null, "a link that is not due keeps its panel");
  const nested = { ...oldMain, items: [menuItem("top", "Rings", "", [menuItem("inner", "Engagement", "/collections/engagement", [menuItem("leaf", "Oval", "/collections/engagement")]), menuItem("inner2", "Wedding", "/collections/wedding", [menuItem("leaf2", "Bands", "/collections/wedding")])])] };
  assert.equal(withoutHeaderPanels(nested, BOTH), null, "a sub-item linking to the page is not a top-level item and is left alone");
});

test("menus: a main menu seeded before 2026-12-14 loses only Ring Styles, Loose Stones and Gifts from the header", () => {
  assert.deepEqual(RETIRED_HEADER_LINKS, ["/ring-styles", "/collections/loose-stones", "/collections/gifts"]);
  const panel = (prefix) => [
    menuItem(`${prefix}-metal`, "Shop by metal", "", [menuItem(`${prefix}-pt`, "Platinum", "/collections/engagement")]),
    menuItem(`${prefix}-auto`, "Collections", "", [], { auto: "header-collections" }),
    menuItem(`${prefix}-guide`, "Guidance", "", [menuItem(`${prefix}-faq`, "Diamond education", "/faq")]),
  ];
  const kept = () => [menuItem("sale", "Sale", "/collections/sale"), menuItem("rts", "Ready-to-Ship", "/collections/ready-to-ship"), menuItem("eng", "Engagement Rings", "/collections/engagement", panel("e")), menuItem("wed", "Wedding Rings", "/collections/wedding", panel("w")), menuItem("jew", "Jewelry", "/collections/fine-jewelry", panel("j"))];
  const oldMain = {
    id: "menu-main", title: "Main menu", handle: "main-menu", createdAt: "2026-12-10T00:00:00.000Z", editedAt: "2026-12-11T00:00:00.000Z",
    items: [...kept(), menuItem("styles", "Ring Styles", "/ring-styles"), menuItem("stones", "Loose Stones", "/collections/loose-stones"), menuItem("gifts", "Gifts", "/collections/gifts")],
  };
  const before = structuredClone(oldMain);
  const changed = withoutRetiredHeaderLinks(oldMain);
  assert.deepEqual(oldMain, before, "the stored menu is not changed in place");
  assert.deepEqual(changed, { ...before, items: kept() }, "exactly the three links go; the five that remain, their order and everything else are as they were, editedAt too (the store moves it on)");
  assert.equal(checkMenu(changed, menuContext({ id: "menu-main", takenHandles: new Set() })).errors, undefined, "the changed menu passes its own check");
  assert.equal(withoutRetiredHeaderLinks(changed), null, "a second run has nothing to change");

  assert.equal(withoutRetiredHeaderLinks(defaultMenus("2026-12-14T00:00:00.000Z").menus[0]), null, "a menu from today's seed has nothing to change");
  assert.equal(withoutRetiredHeaderLinks({ ...oldMain, id: "menu-holiday" }), null, "a menu the owner made is left alone, wherever it is placed, even with all three links in it");
  assert.equal(withoutRetiredHeaderLinks(defaultMenus("2026-12-14T00:00:00.000Z").menus[1]), null, "the footer menu is not the header's, so this rule leaves it alone");
  assert.deepEqual(withoutRetiredHeaderLinks({ ...oldMain, items: [...kept(), menuItem("gifts", "Presents", "/collections/gifts")] }).items, kept(), "a renamed item is found by its link");
  assert.deepEqual(withoutRetiredHeaderLinks({ ...oldMain, items: [menuItem("sale", "Sale", "/collections/sale"), menuItem("stones", "Loose Stones", "/collections/loose-stones"), menuItem("jew", "Jewelry", "/collections/fine-jewelry")] }).items.map(item => item.id), ["sale", "jew"], "a menu holding only one of the three loses that one");
  for (const url of ["/collections/gifts?sort=price", "/collections/gift-for-her", "/collections/gifts/", "/ring-styles#halo", ""]) {
    assert.equal(withoutRetiredHeaderLinks({ ...oldMain, items: [...kept(), menuItem("x", "Gifts", url)] }), null, `a top-level item linking to "${url}" stays`);
  }
  const dropdown = { ...oldMain, items: [...kept(), menuItem("gifts", "Gifts", "/collections/gifts", [menuItem("her", "For her", "/collections/gift-for-her")])] };
  assert.equal(withoutRetiredHeaderLinks(dropdown), null, "an item the owner gave sub-items is their own dropdown and stays, sub-items included");
  const mixed = withoutRetiredHeaderLinks({ ...dropdown, items: [...dropdown.items, menuItem("styles", "Ring Styles", "/ring-styles")] });
  assert.deepEqual(mixed.items, dropdown.items, "beside one that goes, the dropdown is still kept whole");
  const nested = { ...oldMain, items: [menuItem("top", "Rings", "", [menuItem("inner", "Ring styles", "/ring-styles"), menuItem("deep", "More", "", [menuItem("leaf", "Gifts", "/collections/gifts")])])] };
  assert.equal(withoutRetiredHeaderLinks(nested), null, "a sub-item linking to one of the pages is not a top-level item and is left alone");
});

test("menus: the header, the mobile menu and the footer draw the placed menus, which change only through their own routes", () => {
  const layout = read("src/app/layout.tsx");
  assert.match(layout, /const placedMenus = adminRepository\.menus\(db => storefrontMenus\(db\)\);/);
  assert.match(layout, /"header-collections": collectionRecords\.map\(\(\{ name, slug \}\) => \(\{ title: name, url: `\/collections\/\$\{slug\}` \}\)\)/, "the automatic item lists the header menu's collections, in their order");
  assert.match(layout, /<Header menu=\{mainMenu\} featured=\{featured\}\/>\{children\}<Footer menu=\{footerMenu\}\/>/);
  const mobile = read("src/components/layout/mobile-menu.tsx");
  const footerSource = read("src/components/layout/footer.tsx");
  for (const [name, source] of [["header", header], ["mobile menu", mobile], ["footer", footerSource]]) {
    assert.doesNotMatch(source, /const (nav|navHref|groups) = /, `the ${name} keeps no links of its own`);
    assert.match(source, /<MenuLink /, `the ${name} draws menu links`);
  }
  assert.match(header, /<MegaMenu open=\{megaId !== null\} item=\{panel\} featured=\{featured\}\/>/);
  assert.match(mobile, /\{menu\.map\(\(item\) => item\.children\.length \?/);
  assert.match(footerSource, /style=\{\{ "--footer-columns": Math\.max\(1, menu\.length\) \} as CSSProperties\}/);
  assert.match(storefrontCss, /grid-template-columns: 1\.5fr repeat\(var\(--footer-columns, 4\), minmax\(0, 1fr\)\);/, "the footer grid has a column per menu column, 4 as before");
  assert.match(read("src/components/layout/menu-link.tsx"), /if \(href\.startsWith\("\/"\)\) return <Link href=\{href\}/);

  const generic = read("src/app/api/admin/[resource]/route.ts");
  const entitiesList = generic.slice(generic.indexOf("const entities"), generic.indexOf("]);"));
  assert.doesNotMatch(entitiesList, /"menus"/, "the generic admin route can't write menus");
  const store = read("src/lib/menu-store.ts");
  assert.match(store, /if \(seenEditedAt !== stored\.editedAt\) return \{ status: 409, error: STALE_MENU, menu: stored \};/, "a save from an old copy of the menu is refused");
  assert.match(store, /if \(stored\.places\.length\) \{/, "a menu shown on the site can't be deleted");
  assert.match(store, /if \(db\.prepare\("SELECT 1 FROM meta_store WHERE key=\?"\)\.get\(PLACEMENT_KEY\)\) return false;/, "the seed runs once per database");
  const dropOnce = store.slice(store.indexOf("function dropHeaderPanelsOnce"), store.indexOf("function dropRetiredHeaderLinksOnce"));
  assert.match(dropOnce, /const due = \(\) => DIRECT_HEADER_LINKS\.filter\(link => !db\.prepare\("SELECT 1 FROM meta_store WHERE key=\?"\)\.get\(link\.key\)\);/, "each link's key is looked up on its own");
  assert.match(dropOnce, /if \(!due\(\)\.length\) return;\s*db\.transaction\(\(\) => \{\s*const links = due\(\);\s*if \(!links\.length\) return;/, "the keys are checked before and inside the transaction");
  assert.match(dropOnce, /\}\)\.immediate\(\);/, "and it takes the write lock first, so two servers opening one database change it once");
  assert.match(dropOnce, /readOne\(db, DEFAULT_MENU_IDS\.header\)/, "only the seeded main menu");
  assert.match(dropOnce, /withoutHeaderPanels\(stored, links\.map\(link => link\.url\)\)/, "only the links whose key is missing");
  assert.match(dropOnce, /update = \{ \.\.\.changed, editedAt: later\(stored\.editedAt\) \}/, "an admin tab open on the old copy can't save a panel back");
  assert.match(dropOnce, /\} catch \{ update = null; \}\s*if \(update\) write\(db, update\);\s*for \(const link of links\) db\.prepare\("INSERT INTO meta_store \(key,json,updated_at\) VALUES \(\?,\?,\?\)"\)\.run\(link\.key,/, "every due key is written whether or not anything changed, so a panel the owner adds back stays");
  assert.match(store, /const HEADER_TRIM_KEY = "menu-header-trim-v1";/);
  const trimOnce = store.slice(store.indexOf("function dropRetiredHeaderLinksOnce"), store.indexOf("export function ensureMenus"));
  assert.match(trimOnce, /const done = \(\) => Boolean\(db\.prepare\("SELECT 1 FROM meta_store WHERE key=\?"\)\.get\(HEADER_TRIM_KEY\)\);\s*if \(done\(\)\) return;\s*db\.transaction\(\(\) => \{\s*if \(done\(\)\) return;/, "the three-links change checks its own key before and inside its transaction");
  assert.match(trimOnce, /\}\)\.immediate\(\);/, "and takes the write lock first");
  assert.match(trimOnce, /const stored = readOne\(db, DEFAULT_MENU_IDS\.header\);\s*const changed = stored \? withoutRetiredHeaderLinks\(stored\) : null;/, "only the seeded main menu, by the rule in menus.ts");
  assert.match(trimOnce, /update = \{ \.\.\.changed, editedAt: later\(stored\.editedAt\) \}/, "an admin tab open on the old copy can't save the three links back");
  assert.match(trimOnce, /\} catch \{ update = null; \}\s*if \(update\) write\(db, update\);\s*db\.prepare\("INSERT INTO meta_store \(key,json,updated_at\) VALUES \(\?,\?,\?\)"\)\.run\(HEADER_TRIM_KEY,/, "the key is written whether or not anything changed, so a link the owner puts back stays");
  assert.doesNotMatch(trimOnce, /DIRECT_HEADER_LINKS/, "each change has its own key");
  assert.match(store, /export function ensureMenus\(.*\): boolean \{\s*dropHeaderPanelsOnce\(db, now\);\s*dropRetiredHeaderLinksOnce\(db, now\);\s*if \(db\.prepare\("SELECT 1 FROM meta_store WHERE key=\?"\)\.get\(PLACEMENT_KEY\)\) return false;/, "both run on every database before the seed, a new one included");
  for (const route of ["src/app/api/admin/menus/route.ts", "src/app/api/admin/menus/[id]/route.ts"]) {
    const source = read(route);
    for (const handler of source.split(/export async function /).slice(1)) assert.match(handler, /^\w+\([^)]*\)[^{]*\{\s*if \(!await getAdminSession\(\)\) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/, `${route}: every handler answers 401 first`);
  }
  assert.match(repository, /resetDemoData\(\) \{[^\n]*ensureMenus\(db\);/, "Reset demo data brings the menus back");
});

// ── Admin → Blog posts (src/lib/blog-content.ts, src/lib/blog-posts.ts) ──

test("blog posts: the body keeps only the tags the post page draws, and nothing that can run", () => {
  const clean = sanitizeBlogHtml;
  assert.equal(clean("<p>Hello <b>bold</b>, <i>it</i> and <u>u</u></p>"), "<p>Hello <strong>bold</strong>, <em>it</em> and <u>u</u></p>", "the browser's own bold and italic are stored as strong and em");
  assert.equal(clean("plain text"), "<p>plain text</p>", "text at the top level is a paragraph");
  assert.equal(clean("<p style=\"text-align: center;\">a</p><h2 align=\"right\">b</h2><p style=\"text-align:left\">c</p>"), "<p style=\"text-align:center\">a</p><h2 style=\"text-align:right\">b</h2><p>c</p>", "alignment is kept as one style, left as none");
  assert.equal(clean("<h1>a</h1><h5>b</h5><h6>c</h6>"), "<h2>a</h2><h4>b</h4><h4>c</h4>", "headings are H2 to H4: the post's title is the page's H1");
  for (const [input, expected] of [
    ["<p>x<script>alert(1)</script>y</p>", "<p>xy</p>"],
    ["<style>p{color:red}</style><p>a</p>", "<p>a</p>"],
    ["<p onclick=\"x()\" class=\"c\" id=\"i\">a</p>", "<p>a</p>"],
    ["<p><a href=\"javascript:alert(1)\">a</a></p>", "<p>a</p>"],
    ["<p><a href=\" JAVASCRIPT:alert(1)\">a</a></p>", "<p>a</p>"],
    ["<p><a href=\"//evil.example\">a</a></p>", "<p>a</p>"],
    ["<p><a href=\"data:text/html,x\">a</a></p>", "<p>a</p>"],
    ["<iframe src=\"https://evil.example\"></iframe><p>a</p>", "<p>a</p>"],
    ["<p><img src=\"x\" onerror=\"alert(1)\"></p>", ""],
    ["<p><img src=\"javascript:alert(1)\"></p>", ""],
    ["<p><img src=\"data:image/png;base64,AA\"></p>", ""],
    ["<p><span style=\"color:red;background:url(javascript:x)\">a</span></p>", "<p>a</p>"],
    ["<svg><script>alert(1)</script></svg><p>a</p>", "<p>a</p>"],
    ["<p>a < b & c > d</p>", "<p>a &lt; b &amp; c &gt; d</p>"],
    ["<p title=\"\"><a href=\"/x\" onmouseover=\"y\">a</a></p>", "<p><a href=\"/x\">a</a></p>"],
    ["<!-- <script>alert(1)</script> --><p>a</p>", "<p>a</p>"],
    ["<p>\"><script>alert(1)</script></p>", "<p>\"&gt;</p>"],
  ]) assert.equal(clean(input), expected, input);
  assert.equal(clean("<p><a href=\"https://x.com/a?b=1&amp;c=2\">a</a> <a href=\"/about#x\">b</a> <a href=\"mailto:a@b.co\">c</a> <a href=\"tel:+918849760876\">d</a></p>"), "<p><a href=\"https://x.com/a?b=1&amp;c=2\">a</a> <a href=\"/about#x\">b</a> <a href=\"mailto:a@b.co\">c</a> <a href=\"tel:+918849760876\">d</a></p>", "safe links are kept, their ampersands escaped once");
  assert.equal(clean("<p><span style=\"color: rgb(27, 56, 43);\">a</span> <span style=\"color:#123456\">b</span> <font color=\"#A3262A\">c</font></p>"), "<p><span style=\"color:#1b382b\">a</span> b <span style=\"color:#a3262a\">c</span></p>", "only the palette's colours are kept");
  for (const color of BLOG_COLORS) assert.match(color.value, /^#[0-9a-f]{6}$/);
  assert.equal(clean("<b style=\"font-weight:normal\" id=\"docs-internal\"><p><span style=\"font-weight:700\">Docs</span> text</p></b>"), "<p><strong>Docs</strong> text</p>", "a Google Docs paste keeps its bold and not its wrapper");
  assert.equal(clean("<b style=\"font-weight:normal;\" id=\"docs-internal\"><span style=\"font-weight:400\">one line</span></b>"), "<p>one line</p>", "a one-line Docs paste is not bold");
  assert.equal(clean("<ul><li><p>one</p></li><li>two</li></ul><li>orphan</li>"), "<ul><li>one</li><li>two</li></ul><ul><li>orphan</li></ul>");
  assert.equal(clean("<blockquote><p>one</p><p>two</p></blockquote>"), "<blockquote>one<br>two</blockquote>", "a quote's paragraphs are lines of one quote");
  assert.equal(clean("<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td><td></td></tr></tbody></table>"), "<table><tbody><tr><th>A</th></tr></tbody><tbody><tr><td>1</td><td><br></td></tr></tbody></table>");
  assert.equal(clean("<tr><td>no table</td></tr>"), "<p>no table</p>", "a row outside a table is no row, and its text is kept as a paragraph");
  assert.equal(clean("<div data-video=\"youtube:dQw4w9WgXcQ\" contenteditable=\"false\">YouTube video · <b>x</b></div><p>after</p>"), "<div data-video=\"youtube:dQw4w9WgXcQ\"></div><p>after</p>", "a video is one tag, whatever the editor drew inside it");
  assert.equal(clean("<div data-video=\"youtube:x&quot;onload\"></div>"), "", "a video with a bad id is dropped");
  assert.equal(clean("<p><img src=\"/media/abc123.webp\" alt=\"a &quot;ring&quot;\"> <img src=\"https://cdn.example/x.jpg\"></p>"), "<p><img src=\"/media/abc123.webp\" alt=\"a &quot;ring&quot;\"> <img src=\"https://cdn.example/x.jpg\" alt=\"\"></p>");
  assert.equal(clean("<p>unclosed <strong>bold"), "<p>unclosed <strong>bold</strong></p>");
  assert.equal(clean("</p></strong>stray"), "<p>stray</p>");
  assert.equal(clean("<a href=\"/x\"><a href=\"/y\">nested</a></a>"), "<p><a href=\"/x\">nested</a></p>", "no link inside a link");
  const samples = ["<p>a <b>b <i>c</i></b></p><ul><li>x</li></ul>", "<blockquote><p>q</p><p>r</p></blockquote><table><tr><td>1</td></tr></table>", "text<br>more<h3>h</h3>"];
  for (const sample of samples) assert.equal(clean(clean(sample)), clean(sample), "sanitizing twice changes nothing");
});

test("blog posts: old bodies, videos, the page's HTML and plain text", () => {
  assert.equal(legacyBodyToHtml("Intro with <strong>bold</strong>.\n\n<h3>Heading</h3>\n\nLine one\nline two <a href=\"/faq\">faq</a>"), "<p>Intro with <strong>bold</strong>.</p><h3>Heading</h3><p>Line one<br>line two <a href=\"/faq\">faq</a></p>", "a post saved before keeps its paragraphs, heading, line break and link");
  assert.equal(storedBodyToHtml("A thoughtful editorial note."), "<p>A thoughtful editorial note.</p>");
  assert.equal(storedBodyToHtml("<p>New</p>"), "<p>New</p>");
  assert.equal(storedBodyToHtml("   "), "");
  assert.deepEqual(parseVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3"), { provider: "youtube", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseVideoUrl("youtu.be/dQw4w9WgXcQ"), { provider: "youtube", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseVideoUrl("https://youtube.com/shorts/dQw4w9WgXcQ"), { provider: "youtube", id: "dQw4w9WgXcQ" });
  assert.deepEqual(parseVideoUrl("https://vimeo.com/76979871"), { provider: "vimeo", id: "76979871" });
  assert.deepEqual(parseVideoUrl("https://player.vimeo.com/video/76979871"), { provider: "vimeo", id: "76979871" });
  for (const bad of ["https://evil.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=<x>", "not a link", "https://vimeo.com/abc"]) assert.equal(parseVideoUrl(bad), null, bad);
  const page = renderBlogHtml("<div data-video=\"vimeo:76979871\"></div><p><a href=\"https://x.com\">x</a> <a href=\"/faq\">f</a><img src=\"/media/a1.webp\" alt=\"\"></p><table><tbody><tr><td>1</td></tr></tbody></table>");
  assert.match(page, /<div class="blog-video"><iframe src="https:\/\/player\.vimeo\.com\/video\/76979871" title="Vimeo video" loading="lazy"/);
  assert.match(renderBlogHtml("<div data-video=\"youtube:dQw4w9WgXcQ\"></div>"), /src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ"/, "YouTube plays from its no-cookie address");
  assert.match(page, /<a href="https:\/\/x\.com" rel="noopener noreferrer">x<\/a> <a href="\/faq">f<\/a>/, "links to other websites get rel, the site's own do not");
  assert.match(page, /<img loading="lazy" src="\/media\/a1\.webp" alt="">/);
  assert.match(page, /<div class="blog-table"><table>.*<\/table><\/div>/, "a wide table scrolls on its own on a phone");
  assert.doesNotMatch(renderBlogHtml("<p><script>x</script><img src=x onerror=y></p>"), /script|onerror/, "the page sanitizes again");
  assert.equal(blogHtmlToText("<h2>Title</h2><p>One &amp; two<br>three</p><div data-video=\"youtube:dQw4w9WgXcQ\"></div>"), "Title One & two three");
  assert.equal(textExcerpt(`<p>${"word ".repeat(60)}</p>`, 40), "word word word word word word word…");
  assert.match(blogHtmlToEditorHtml("<div data-video=\"youtube:dQw4w9WgXcQ\"></div>"), /contenteditable="false"/, "in the editor a video can't be typed into");
});

test("blog posts: a save is checked field by field, and visibility follows status and date", () => {
  const now = "2026-12-10T10:00:00.000Z";
  const context = (extra = {}) => ({ id: "blog-x", now, takenHandles: new Set(["taken-handle"]), defaultAuthor: "Asha", ...extra });
  const ok = checkBlogPost({ title: "  A  guide to  oval diamonds ", body: "<p>Hi<script>x</script></p>", tags: "Rings, rings, Guides ,", status: "published" }, context());
  assert.equal(ok.errors, undefined);
  assert.equal(ok.post.title, "A guide to oval diamonds");
  assert.equal(ok.post.slug, "a-guide-to-oval-diamonds", "the handle is made from the title");
  assert.equal(ok.post.body, "<p>Hi</p>", "the body is sanitized on save");
  assert.deepEqual(ok.post.tags, ["Rings", "Guides"], "tags are trimmed, one of each whatever the case");
  assert.equal(ok.post.author, "Asha", "an empty author is the signed-in admin");
  assert.equal(ok.post.category, DEFAULT_BLOG);
  assert.equal(ok.post.publishDate, now, "a post made visible without a date goes live now");
  assert.equal(ok.post.createdAt, now);
  assert.equal(checkBlogPost({ title: "T" }, context({ stored: { ...ok.post, createdAt: "2026-01-01T00:00:00.000Z" } })).post.createdAt, "2026-01-01T00:00:00.000Z");
  assert.equal(checkBlogPost({ title: "Crème brûlée’s day" }, context()).post.slug, "creme-brulees-day");

  const error = (value, field) => checkBlogPost({ title: "T", ...value }, context()).errors?.[field];
  assert.equal(checkBlogPost({ title: "" }, context()).errors.title, "Enter a title.");
  assert.equal(error({ title: "x".repeat(BLOG_LIMITS.title) }, "title"), undefined);
  assert.match(error({ title: "x".repeat(BLOG_LIMITS.title + 1) }, "title"), /up to 255/);
  assert.equal(error({ excerpt: "x".repeat(BLOG_LIMITS.excerpt) }, "excerpt"), undefined);
  assert.match(error({ excerpt: "x".repeat(BLOG_LIMITS.excerpt + 1) }, "excerpt"), /up to 500/);
  assert.equal(error({ seoTitle: "x".repeat(70) }, "seoTitle"), undefined);
  assert.match(error({ seoTitle: "x".repeat(71) }, "seoTitle"), /up to 70/);
  assert.equal(error({ seoDescription: "x".repeat(160) }, "seoDescription"), undefined);
  assert.match(error({ seoDescription: "x".repeat(161) }, "seoDescription"), /up to 160/);
  assert.match(error({ slug: "taken-handle" }, "slug"), /already uses the handle/);
  assert.match(error({ slug: "Bad Handle" }, "slug"), /lowercase letters/);
  assert.match(error({ cover: "javascript:alert(1)" }, "cover"), /Upload an image/);
  assert.equal(error({ cover: "/media/abc.webp" }, "cover"), undefined);
  assert.match(error({ tags: Array.from({ length: 21 }, (_, index) => `t${index}`) }, "tags"), /up to 20 tags/);
  assert.match(error({ tags: ["x".repeat(41)] }, "tags"), /up to 40/);
  assert.match(error({ author: "x".repeat(81) }, "author"), /up to 80/);
  assert.match(error({ category: "x".repeat(61) }, "category"), /up to 60/);
  assert.match(error({ publishDate: "soon" }, "publishDate"), /valid date/);
  assert.match(error({ body: `<p>${"x".repeat(200_001)}</p>` }, "body"), /at most 200,000/);

  assert.equal(blogVisibility({ status: "draft", publishDate: "2020-01-01" }, Date.parse(now)), "hidden");
  assert.equal(blogVisibility({ status: "published", publishDate: "2026-12-10T09:59:59.000Z" }, Date.parse(now)), "visible");
  assert.equal(blogVisibility({ status: "published", publishDate: now }, Date.parse(now)), "visible", "visible from that very moment");
  assert.equal(blogVisibility({ status: "published", publishDate: "2026-12-10T10:00:00.001Z" }, Date.parse(now)), "scheduled");
  assert.equal(blogVisibility({ status: "published", publishDate: "2026-12-03" }, Date.parse(now)), "visible", "a date saved before posts had times still reads");
  assert.equal(isPostLive({ status: "published", publishDate: "2027-01-01" }, Date.parse(now)), false);
  assert.equal(postListingTitle({ title: "T", seoTitle: " " }), "T");
  assert.equal(postListingDescription({ excerpt: "", body: "<p>First words</p>", seoDescription: "" }), "First words");
  assert.deepEqual(blogNames([{ category: "Style" }, { category: "Guides" }, { category: "Style" }]), ["Guides", "News", "Style"], "News is always a choice, as on Shopify");
  assert.deepEqual(blogNames([]), [DEFAULT_BLOG]);
});

test("blog posts: the journal shows live posts through the sanitizer, and posts change only through their own routes", () => {
  const post = read("src/app/blog/[slug]/page.tsx");
  assert.match(post, /dangerouslySetInnerHTML=\{\{ __html: renderBlogHtml\(post\.body\) \}\}/, "the post page draws the body through renderBlogHtml");
  assert.doesNotMatch(post, /sanitizeLimitedMarkup|post\.body\.split/, "the old line-by-line drawing is gone");
  assert.match(post, /if \(isPostLive\(post, Date\.now\(\)\)\) return \{ post, isPreview: false \};/);
  const asks = post.indexOf("adminRepository.resolveRedirect(`/blog/${slug}`)");
  assert.ok(asks > 0 && asks < post.indexOf("notFound();"), "a changed handle's old address redirects before 404");
  assert.match(read("src/app/blog/page.tsx"), /adminRepository\.blogPosts\(db => livePosts\(db\)\)/);
  assert.match(read("src/app/sitemap.ts"), /\.filter\(post => isPostLive\(post, now\)\)/, "a scheduled post is not in the sitemap before its time");
  const generic = read("src/app/api/admin/[resource]/route.ts");
  assert.equal(generic.split('if (resource === "blog") return NextResponse.json({ error: POSTS_ELSEWHERE }, { status: 400 });').length - 1, 2, "the generic route refuses to save or delete a post");
  const store = read("src/lib/blog-store.ts");
  assert.match(store, /if \(seenEditedAt !== \(stored\.editedAt \?\? null\)\) return \{ status: 409, error: STALE_POST/, "a save from an old copy is refused");
  assert.match(store, /const check = checkBlogPost\(value,/, "every save passes the checks, the sanitizer among them");
  for (const route of ["src/app/api/admin/blog-posts/route.ts", "src/app/api/admin/blog-posts/[id]/route.ts"]) {
    for (const handler of read(route).split(/export async function /).slice(1)) assert.match(handler, /^\w+\([^)]*\)[^{]*\{\s*(?:const session = await getAdminSession\(\);\s*if \(!session\)|if \(!await getAdminSession\(\)\)) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/, `${route}: 401 first`);
  }
  const editor = read("src/components/admin/blog/blog-content-editor.tsx");
  assert.match(editor, /const html = sanitizeBlogHtml\(element\.innerHTML\);/, "what the browser writes is read back through the sanitizer");
  assert.match(editor, /const \[initialMarkup\] = useState\(\(\) => \(\{ __html: blogHtmlToEditorHtml\(value\) \}\)\);/, "the editor's markup object is made once");
  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Blog posts", href: "\/admin\/blog", icon: "pen" \}/);
});

// ── Admin → Files (src/lib/files.ts) ──

const mediaFile = (id, extra = {}) => ({ id, src: `/media/${id}`, name: "", ext: "webp", mime: "image/webp", size: 1000, width: 10, height: 10, alt: "", folderId: null, createdAt: "2026-12-01T00:00:00.000Z", kept: false, references: [], ...extra });

test("files: names, sizes and where a file is used read as in Shopify's list", () => {
  assert.equal(cleanFileName("C:\\Users\\me\\Pictures\\Oval Ring  (final).JPG"), "Oval Ring (final)", "no folder path, no extension, one space");
  assert.equal(cleanFileName("ring<script>.webp"), "ringscript");
  assert.equal(cleanFileName("a\u0007b:c?.png"), "abc");
  assert.equal(cleanFileName(`${"x".repeat(130)}.png`).length, FILE_LIMITS.name);
  assert.equal(cleanFileName(42), "");
  assert.equal(displayFileName({ name: "", id: "0123456789abcdef01234567.webp" }), "image-01234567", "an upload saved before files had names");
  assert.equal(displayFileName({ name: "Oval", id: "x" }), "Oval");
  assert.equal(extensionFor("image/jpeg"), "jpg");
  assert.equal(extensionFor("image/png"), "png");
  assert.equal(extensionFor("image/webp"), "webp");
  assert.equal(formatFileSize(999), "999 B");
  assert.equal(formatFileSize(849_580), "849.58 KB");
  assert.equal(formatFileSize(1_620_000), "1.62 MB");
  assert.equal(formatFileSize(1_000_000), "1 MB");
  assert.equal(referenceSummary([]), "");
  assert.equal(referenceSummary([{ kind: "product", label: "A" }]), "1 product");
  assert.equal(referenceSummary([{ kind: "product", label: "A" }, { kind: "product", label: "B" }, { kind: "blog", label: "C" }]), "2 products, 1 blog post");
  assert.equal(referenceSummary([{ kind: "site-image", label: "Hero" }]), "1 site image");
});

test("files: a change and a folder are checked, and the list filters, sorts and pages like Shopify's", () => {
  const folders = [{ id: "f1", name: "Lookbook", createdAt: "" }];
  assert.deepEqual(checkFileChange({ name: " Oval ring.jpg ", alt: "  An  oval  ring ", folderId: "f1" }, folders).value, { name: "Oval ring", alt: "An oval ring", folderId: "f1" });
  assert.equal(checkFileChange({ name: "  ", alt: "" }, folders).errors.name, "Enter a file name.");
  assert.match(checkFileChange({ name: "a", alt: "x".repeat(FILE_LIMITS.alt + 1) }, folders).errors.alt, /up to 512/);
  assert.equal(checkFileChange({ name: "a", alt: "x".repeat(FILE_LIMITS.alt) }, folders).errors, undefined);
  assert.match(checkFileChange({ name: "a", folderId: "gone" }, folders).errors.folderId, /no longer exists/);
  assert.equal(checkFileChange({ name: "a", folderId: "" }, folders).value.folderId, null, "no folder is Files itself");
  assert.equal(folderNameError("  ", folders), "Enter a folder name.");
  assert.match(folderNameError("lookbook", folders), /already a folder named/, "folder names are unique whatever their case");
  assert.equal(folderNameError("Lookbook", folders, "f1"), null, "a folder keeps its own name");
  assert.match(folderNameError("a/b", folders), /can't contain/);
  assert.match(folderNameError("x".repeat(FILE_LIMITS.folder + 1), folders), /up to 60/);
  assert.match(folderNameError("new", Array.from({ length: FILE_LIMITS.folders }, (_, index) => ({ id: `f${index}`, name: `F${index}`, createdAt: "" }))), /up to 100 folders/);

  const files = [
    mediaFile("a", { name: "Zebra", size: 300, createdAt: "2026-12-03T00:00:00.000Z", references: [{ kind: "product", label: "Ring" }] }),
    mediaFile("b", { name: "apple", size: 100, createdAt: "2026-12-01T00:00:00.000Z", folderId: "f1", alt: "Oval diamond" }),
    mediaFile("c", { name: "Mango", size: 200, createdAt: "2026-12-02T00:00:00.000Z" }),
  ];
  assert.deepEqual(filterFiles(files, { view: "all", query: "" }).map(file => file.id), ["a", "b", "c"]);
  assert.deepEqual(filterFiles(files, { view: "used", query: "" }).map(file => file.id), ["a"]);
  assert.deepEqual(filterFiles(files, { view: "unused", query: "" }).map(file => file.id), ["b", "c"]);
  assert.deepEqual(filterFiles(files, { view: "all", query: "", folderId: null }).map(file => file.id), ["a", "c"], "Files lists the files outside any folder");
  assert.deepEqual(filterFiles(files, { view: "all", query: "", folderId: "f1" }).map(file => file.id), ["b"]);
  assert.deepEqual(filterFiles(files, { view: "all", query: "OVAL" }).map(file => file.id), ["b"], "search reads names and alt text, whatever the case");
  assert.deepEqual(filterFiles(files, { view: "all", query: "mango.webp" }).map(file => file.id), ["c"], "and the extension");
  assert.deepEqual(sortFiles(files, "date-desc").map(file => file.id), ["a", "c", "b"]);
  assert.deepEqual(sortFiles(files, "date-asc").map(file => file.id), ["b", "c", "a"]);
  assert.deepEqual(sortFiles(files, "name").map(file => file.id), ["b", "c", "a"], "names sort whatever their case");
  assert.deepEqual(sortFiles(files, "size-desc").map(file => file.id), ["a", "c", "b"]);
  assert.deepEqual(sortFiles(files, "size-asc").map(file => file.id), ["b", "c", "a"]);
  const many = Array.from({ length: 120 }, (_, index) => index);
  assert.deepEqual(pageOfFiles(many, 1), { items: many.slice(0, 50), page: 1, pages: 3, label: "1-50" });
  assert.equal(pageOfFiles(many, 3).label, "101-120");
  assert.equal(pageOfFiles(many, 9).page, 3, "a page past the end is the last page");
  assert.equal(pageOfFiles([], 1).label, "0");
  assert.equal(FILES_PER_PAGE, 50);
});

test("files: uploads are checked like the media route's, kept files are never cleaned up, and a used file is not deleted", () => {
  const upload = read("src/app/api/admin/files/route.ts");
  assert.ok(upload.indexOf("getAdminSession()", upload.indexOf("export async function POST")) < upload.indexOf("request.arrayBuffer()"), "the session is checked before the body is read");
  assert.match(upload, /const info = imageInfo\(bytes\);\s*if \(!info\) return NextResponse\.json\(\{ error: "Upload a JPG, PNG or WebP image\." \}, \{ status: 400 \}\);/, "the file type comes from the bytes");
  assert.doesNotMatch(upload, /headers\.get\("content-type"\)/i);
  assert.match(upload, /createHash\("sha256"\)\.update\(bytes\)/);
  for (const route of ["src/app/api/admin/files/route.ts", "src/app/api/admin/files/[id]/route.ts", "src/app/api/admin/files/bulk/route.ts", "src/app/api/admin/files/folders/route.ts"]) {
    for (const handler of read(route).split(/export async function /).slice(1)) assert.match(handler, /^\w+\([^)]*\)[^{]*\{\s*if \(!await getAdminSession\(\)\) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/, `${route}: 401 first`);
  }
  assert.match(repository, /SELECT id FROM media_store WHERE created_at < \? AND kept = 0/, "the clean-up of unused uploads leaves files uploaded through Files");
  assert.match(repository, /CREATE TABLE IF NOT EXISTS media_folders/);
  assert.match(repository, /DELETE FROM media_store; DELETE FROM media_folders;/, "Reset clears folders with the files");
  const store = read("src/lib/file-store.ts");
  assert.match(store, /if \(file\.references\.length\) \{\s*refused\.push/, "a file the site uses is not deleted");
  assert.match(store, /INSERT OR IGNORE INTO media_store \(id,mime,bytes,size,width,height,created_at,name,alt,folder_id,kept\) VALUES \(\?,\?,\?,\?,\?,\?,\?,\?,\?,\?,1\)/, "a file uploaded here is kept");
  assert.match(store, /UPDATE media_store SET folder_id=NULL WHERE folder_id=\?/, "deleting a folder keeps its files");
  assert.match(read("src/components/admin/image-upload.ts"), /"X-File-Name": encodeURIComponent\(file\.name\.slice\(0, 200\)\)/, "an upload carries its file's name");
  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Files", href: "\/admin\/files", icon: "files" \}/);
});

// ── Admin → Metaobjects (src/lib/metaobjects.ts) ──

const metaDefinition = (extra = {}) => ({ id: "d1", name: "Ring design", type: "ring_design", description: "", fields: [{ key: "name", name: "Name", type: "single_line_text", required: true }, { key: "swatch", name: "Swatch", type: "color", required: false }], displayKey: "name", storefront: true, createdAt: "2026-01-01T00:00:00.000Z", editedAt: "2026-01-01T00:00:00.000Z", ...extra });
const metaEntry = (id, name, extra = {}) => ({ id, definitionId: "d1", handle: name.toLowerCase(), status: "active", values: { name }, createdAt: "", editedAt: "", ...extra });

test("metaobjects: a definition is checked, and its type and the type of a field that holds values stay as saved", () => {
  const context = (extra = {}) => ({ id: "new", now: "2026-12-10T00:00:00.000Z", takenTypes: new Set(["gemstone_type"]), hasEntries: false, ...extra });
  const ok = checkDefinition({ name: " Ring  design ", fields: [{ name: "Name", type: "single_line_text", required: true }, { name: "Stone colour", type: "color" }] }, context());
  assert.equal(ok.errors, undefined);
  assert.equal(ok.definition.type, "ring_design", "the type is made from the name");
  assert.deepEqual(ok.definition.fields.map(field => field.key), ["name", "stone_colour"], "keys are made from the field names");
  assert.equal(ok.definition.displayKey, "name", "the first single line text field names the entries");
  assert.equal(ok.definition.storefront, true);
  assert.equal(checkDefinition({ name: "", fields: [] }, context()).errors.name, "Enter a name.");
  assert.match(checkDefinition({ name: "x".repeat(META_LIMITS.name + 1), fields: blankDefinitionFields() }, context()).errors.name, /up to 60/);
  assert.match(checkDefinition({ name: "Gemstone type", fields: blankDefinitionFields() }, context()).errors.type, /already has the type "gemstone_type"/);
  assert.match(checkDefinition({ name: "A", type: "Bad Type", fields: blankDefinitionFields() }, context()).errors.type, /starts with a letter/);
  assert.equal(checkDefinition({ name: "A", fields: [] }, context()).errors.fields, "Add at least one field.");
  assert.match(checkDefinition({ name: "A", fields: Array.from({ length: META_LIMITS.fields + 1 }, (_, index) => ({ name: `F${index}`, type: "single_line_text" })) }, context()).errors.fields, /up to 20 fields/);
  assert.match(checkDefinition({ name: "A", fields: [{ name: "Name", type: "single_line_text" }, { name: "name", type: "number" }] }, context()).errors["field.1.key"], /can't share the key "name"/);
  assert.equal(checkDefinition({ name: "A", fields: [{ name: "Name", type: "rich" }] }, context()).errors["field.0.type"], "Choose a type.");
  assert.match(checkDefinition({ name: "A", fields: [{ name: "Size", type: "number" }] }, context()).errors.displayKey, /single line text field/, "an entry needs a text field to be named by");
  const stored = metaDefinition();
  assert.equal(checkDefinition({ name: "Renamed", type: "other", fields: stored.fields }, context({ stored })).definition.type, "ring_design", "the type stays as first saved");
  assert.match(checkDefinition({ name: "Ring design", fields: [stored.fields[0], { ...stored.fields[1], type: "single_line_text" }] }, context({ stored, hasEntries: true })).errors["field.1.type"], /holds values already/);
  assert.equal(checkDefinition({ name: "Ring design", fields: [stored.fields[0], { ...stored.fields[1], type: "single_line_text" }] }, context({ stored, hasEntries: false })).errors, undefined, "with no entries a field's type may change");
  assert.equal(checkDefinition({ name: "R", fields: blankDefinitionFields() }, context({ stored })).definition.createdAt, stored.createdAt);
  assert.equal(typeFromName("Crème brûlée 2!"), "creme_brulee_2");
  assert.equal(typeFromName("9 carat"), "_9_carat".slice(0, 40).replace(/^_/, "_"), "a type does not start with a digit");
});

test("metaobjects: an entry's values are checked by their field's type, and it is named by its display field", () => {
  const definition = { ...metaDefinition(), fields: [
    { key: "name", name: "Name", type: "single_line_text", required: true }, { key: "notes", name: "Notes", type: "multi_line_text", required: false },
    { key: "carats", name: "Carats", type: "number", required: false }, { key: "featured", name: "Featured", type: "boolean", required: false },
    { key: "swatch", name: "Swatch", type: "color", required: false }, { key: "link", name: "Link", type: "url", required: false }, { key: "picture", name: "Picture", type: "image", required: false },
  ] };
  const context = (extra = {}) => ({ id: "e1", now: "2026-12-10T00:00:00.000Z", takenHandles: new Set(["taken"]), ...extra });
  const ok = checkEntry({ values: { name: "  Hidden   halo ", notes: "a\r\nb", carats: "1.5", featured: "true", swatch: "#C5A880", link: "/collections/halo", picture: "/media/0123456789abcdef01234567.webp" }, status: "draft" }, definition, context());
  assert.equal(ok.errors, undefined);
  assert.deepEqual(ok.entry.values, { name: "Hidden halo", notes: "a\nb", carats: 1.5, featured: true, swatch: "#c5a880", link: "/collections/halo", picture: "/media/0123456789abcdef01234567.webp" });
  assert.equal(ok.entry.handle, "hidden-halo", "the handle is made from the name");
  assert.equal(ok.entry.status, "draft");
  assert.equal(entryLabel(ok.entry, definition), "Hidden halo");
  const error = (values, key) => checkEntry({ values: { name: "A", ...values } }, definition, context()).errors?.[key];
  assert.match(checkEntry({ values: {} }, definition, context()).errors.name, /Enter name/, "a required field");
  const needsCarats = { ...definition, fields: definition.fields.map(field => field.key === "carats" ? { ...field, required: true } : field) };
  assert.equal(checkEntry({ values: { name: "A" } }, needsCarats, context()).errors.carats, "Enter carats.", "a required field other than the name");
  assert.equal(checkEntry({ values: { name: "A", carats: "0.5" } }, needsCarats, context()).errors, undefined);
  assert.match(error({ carats: "two" }, "carats"), /enter a number/);
  assert.match(error({ swatch: "red" }, "swatch"), /#c5a880/);
  assert.match(error({ link: "javascript:alert(1)" }, "link"), /https:\/\//);
  assert.match(error({ link: "//evil.example" }, "link"), /https:\/\//);
  assert.match(error({ picture: "data:image/png;base64,AA" }, "picture"), /Files/);
  assert.match(error({ name: "x".repeat(META_LIMITS.singleLine + 1) }, "name"), /up to 255/);
  assert.match(error({ notes: "x\u0007" }, "notes"), /control characters/);
  assert.equal(error({ featured: false }, "featured"), undefined);
  assert.match(checkEntry({ values: { name: "Taken" } }, definition, context()).errors.handle, /already has the handle "taken"/);
  assert.match(checkEntry({ values: { name: "A" }, handle: "Bad Handle" }, definition, context()).errors.handle, /lowercase letters/);
  const stored = { ...ok.entry, createdAt: "2026-01-01T00:00:00.000Z" };
  assert.equal(checkEntry({ values: { name: "Renamed" } }, definition, context({ stored })).entry.handle, "hidden-halo", "a saved entry keeps its handle when its name changes");
  assert.equal(checkEntry({ values: { name: "Renamed" } }, definition, context({ stored })).entry.createdAt, "2026-01-01T00:00:00.000Z");
});

test("metaobjects: products keep known entries, the product page lists active ones, and collections can match them", () => {
  const definitions = [metaDefinition(), metaDefinition({ id: "d2", name: "Admin notes", type: "admin_notes", storefront: false })];
  const entries = [metaEntry("e1", "Halo"), metaEntry("e2", "Solitaire", { status: "draft" }), { ...metaEntry("e3", "Internal"), definitionId: "d2" }];
  assert.deepEqual(cleanProductMetaobjects({ d1: ["e1", "e1", "e3", "nope", 4], d2: ["e3"], gone: ["e1"] }, definitions, entries), { d1: ["e1"], d2: ["e3"] }, "only entries of their own list, once each");
  assert.deepEqual(cleanProductMetaobjects("junk", definitions, entries), {});
  assert.deepEqual(cleanProductMetaobjects({ d1: Array.from({ length: 30 }, (_, index) => `e${index}`) }, definitions, Array.from({ length: 30 }, (_, index) => metaEntry(`e${index}`, `N${index}`))).d1.length, META_LIMITS.perProduct);
  assert.deepEqual(productDetailRows({ d1: ["e1", "e2"], d2: ["e3"] }, definitions, entries), [{ label: "Ring design", values: ["Halo"] }], "drafts and admin-only lists stay off the product page");
  assert.deepEqual(productDetailRows(undefined, definitions, entries), []);

  assert.equal(detailConditionValue("d1", "e1"), "d1:e1");
  assert.deepEqual(parseDetailCondition("d1:e1"), { definitionId: "d1", entryId: "e1" });
  assert.equal(parseDetailCondition("d1:e1:x"), null);
  assert.deepEqual(detailConditionOptions(definitions, entries).map(option => option.label), ["Admin notes: Internal", "Ring design: Halo", "Ring design: Solitaire"]);
  const field = ruleFields.find(item => item.id === "metaobject");
  assert.equal(field.label, "Product detail");
  assert.equal(ruleError({ match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:e1" }] }), null);
  assert.match(ruleError({ match: "all", conditions: [{ field: "metaobject", relation: "is", value: "" }] }), /choose a detail/);
  const product = { jewelryType: "ring", shape: "Oval", setting: "Halo", metal: ["Platinum"], priceUsd: 1000, readyToShip: false, badges: [], name: "R", metaobjects: { d1: ["e1"] } };
  assert.equal(matchesRule(product, { match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:e1" }] }), true);
  assert.equal(matchesRule(product, { match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:e2" }] }), false);
  assert.equal(matchesRule(product, { match: "all", conditions: [{ field: "metaobject", relation: "is-not", value: "d1:e2" }] }), true);
  assert.equal(matchesRule({ ...product, metaobjects: undefined }, { match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:e1" }] }), false, "a product saved before has none");

  const stats = metaobjectStats(definitions, entries, [{ metaobjects: { d1: ["e1"] } }, {}]);
  assert.deepEqual(stats, { storefront: 1, onProducts: 1, active: 2, draft: 1 });
  const seed = defaultMetaobjects("2026-12-10T00:00:00.000Z");
  assert.deepEqual(seed.definitions.map(definition => definition.name), ["Ring design", "Gemstone type", "Target gender"]);
  for (const definition of seed.definitions) {
    assert.equal(checkDefinition(definition, { id: definition.id, now: "", takenTypes: new Set(), hasEntries: false }).errors, undefined, `${definition.name} passes its own check`);
    for (const entry of seed.entries.filter(item => item.definitionId === definition.id)) assert.equal(checkEntry(entry, definition, { id: entry.id, now: "", takenHandles: new Set() }).errors, undefined, `${entry.handle} passes its own check`);
  }
  assert.equal(new Set(seed.entries.map(entry => entry.id)).size, seed.entries.length);
});

test("metaobjects: lists change only through their routes, a used entry is never deleted, and saves carry a product's entries", async () => {
  const { conditionsText } = await import("../src/lib/catalog-index.ts");
  assert.equal(conditionsText({ match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:e1" }] }, { "d1:e1": "Ring design: Halo" }), "Product detail is Ring design: Halo");
  assert.equal(conditionsText({ match: "all", conditions: [{ field: "metaobject", relation: "is", value: "d1:gone" }] }), "Product detail is a detail that was removed");
  const store = read("src/lib/metaobject-store.ts");
  assert.match(store, /const used = entries\.find\(entry => uses\.has\(entry\.id\)\);\s*if \(used\) return \{ status: 400/, "a definition with a used entry is not deleted");
  assert.match(store, /const use = entryUses\(db\)\.get\(id\);\s*if \(use\) return \{ status: 400/, "a used entry is not deleted");
  assert.match(store, /if \(stored && seenEditedAt !== stored\.editedAt\) return \{ status: 409, error: STALE_METAOBJECT \};/);
  for (const route of ["src/app/api/admin/metaobjects/route.ts", "src/app/api/admin/metaobjects/definitions/route.ts", "src/app/api/admin/metaobjects/definitions/[id]/route.ts", "src/app/api/admin/metaobjects/definitions/[id]/entries/route.ts", "src/app/api/admin/metaobjects/entries/[id]/route.ts"]) {
    for (const handler of read(route).split(/export async function /).slice(1)) assert.match(handler, /^\w+\([^)]*\)[^{]*\{\s*if \(!await getAdminSession\(\)\) return NextResponse\.json\(\{ error: "Unauthorized" \}, \{ status: 401 \}\);/, `${route}: 401 first`);
  }
  assert.match(read("src/app/api/admin/[resource]/route.ts"), /entity === "products" \? \{ \.\.\.body\.value, metaobjects: adminRepository\.metaobjects\(db => cleanProductMetaobjects\(body\.value\?\.metaobjects, listDefinitions\(db\), listEntries\(db\)\)\) \}/, "a product keeps only entries that exist");
  const editor = read("src/components/admin/connected-product-editor.tsx");
  assert.match(editor, /<ProductMetaobjectsCard value=\{metaobjects\} onChange=\{setMetaobjects\}\/>/);
  assert.match(editor, /        details,\r?\n        metaobjects,\r?\n/, "the product's entries are saved with it");
  assert.match(editor, /const fingerprint = JSON\.stringify\(\[metaobjects, /, "a change of entries is an unsaved change");
  assert.match(read("src/app/products/[slug]/page.tsx"), /detailRows=\{adminRepository\.metaobjects\(db => productDetailRows\(adminProduct\.metaobjects, listDefinitions\(db\), listEntries\(db\)\)\)\}/);
  assert.match(read("src/components/commerce/product-detail.tsx"), /\{detailRows\.map\(row => <Fragment key=\{row\.label\}><span>\{row\.label\}<\/span><b>\{row\.values\.join\(", "\)\}<\/b><\/Fragment>\)\}<\/div><\/details>/);
  assert.match(repository, /ensureMenus\(db\); ensureMetaobjects\(db\);/, "Reset demo data brings the starting lists back");
  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Metaobjects", href: "\/admin\/metaobjects", icon: "metaobjects" \}/);
});
