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

const root = resolve(import.meta.dirname, "..");
const read = (relativePath) => readFileSync(resolve(root, relativePath), "utf8");

const repository = read("src/lib/admin-repository.ts");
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
    "src/components/admin/repository-discounts-screen.tsx",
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
  assert.match(read("src/components/admin/repository-marketing-content.tsx"), /uploadImage\(file, BLOG_COVER_SIZE\)/);

  assert.match(read("src/components/admin/sidebar.tsx"), /\{ label: "Site images", href: "\/admin\/site-images", icon: "image" \}/);
  assert.equal(existsSync(resolve(root, "src/app/admin/site-images/page.tsx")), true);
  const screen = read("src/components/admin/site-images-screen.tsx");
  assert.match(screen, /sizeLabel\(slot\.width, slot\.height\)/, "every card states the size to upload");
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
  assert.match(repository, /database\(\)\.transaction/, "checkout must use a SQLite transaction");
  assert.match(repository, /discountForSelections/, "checkout must validate discounts in the repository");
  assert.match(repository, /createStorefrontOrder/, "storefront order creation is missing");
  assert.match(repository, /put\(db, "orders", order\)/, "order persistence is missing");
  assert.match(repository, /put\(db, "invoices", invoice\)/, "invoice persistence is missing");
  assert.match(repository, /put\(db, "craft",/, "craft persistence is missing");
});

test("store payment state controls invoice creation and pending-order messaging", () => {
  const checkout = read("src/app/checkout/page.tsx");
  const settingsRoute = read("src/app/api/storefront/settings/route.ts");

  assert.match(repository, /const paymentCaptured = settings\.paymentEnabled/, "checkout must read the live payment toggle");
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
    "api/discounts/validate/route.ts",
    "api/storefront/bookings/route.ts",
    "api/storefront/latest-invoice/route.ts",
    "api/storefront/navigation/route.ts",
    "api/storefront/newsletter/route.ts",
    "api/storefront/quiz/route.ts",
    "api/storefront/settings/route.ts",
    "api/storefront/welcome-offer/route.ts",
    "api/test-redirect/route.ts",
    "sitemap.ts",
    "robots.ts",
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
  assert.match(rule(".related-track .product-info h3"), /flex-basis: 100%;/, "five across, the name needs the whole width of the card");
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
  const { WELCOME_OFFER_DEFAULTS, discountIsUsable, discountProblem, offerText, welcomeOfferConfig, welcomeOfferState } = await import("../src/lib/welcome-offer.ts");
  const now = Date.parse("2026-12-04T10:00:00Z");
  const code = { id: "discount-1", code: "WELCOME10", type: "percentage", value: 10, scope: "sitewide", expiresAt: "2027-12-31", usageCount: 3, usageCap: 100, status: "active" };
  assert.equal(discountIsUsable(code, now), true, "active and in date");
  assert.equal(discountProblem({ ...code, status: "scheduled" }, now), "inactive");
  assert.equal(discountProblem({ ...code, status: "expired" }, now), "inactive");
  assert.equal(discountProblem({ ...code, expiresAt: "2026-12-03" }, now), "expired", "an expiry of yesterday");
  assert.equal(discountProblem({ ...code, usageCount: 100 }, now), "used-up", "usageCount === usageCap");
  // An expiry date ends when that day begins in UTC, because that is how checkout reads it.
  assert.equal(discountIsUsable({ ...code, expiresAt: "2026-12-04" }, now), false);
  assert.equal(discountIsUsable({ ...code, expiresAt: "2026-12-05" }, now), true);
  // The same three checks, written the same way, as the engine that prices a code.
  assert.match(repository, /item\.status === "active" && item\.code\.toUpperCase\(\) === normalized/);
  assert.match(repository, /new Date\(discount\.expiresAt\)\.getTime\(\) < Date\.now\(\)/);
  assert.match(repository, /discount\.usageCount >= discount\.usageCap/);

  const on = { ...WELCOME_OFFER_DEFAULTS, enabled: true, discountId: "discount-1" };
  assert.deepEqual(welcomeOfferState(on, [code], now), { discount: code, live: true, problem: null });
  assert.deepEqual(welcomeOfferState({ ...on, enabled: false }, [code], now), { discount: code, live: false, problem: null }, "switched off is not a problem");
  assert.equal(welcomeOfferState({ ...on, discountId: "" }, [code], now).problem, "No discount code is chosen.");
  assert.equal(welcomeOfferState({ ...on, discountId: "gone" }, [code], now).problem, "The chosen discount code no longer exists.");
  assert.equal(welcomeOfferState(on, [{ ...code, status: "scheduled" }], now).problem, "WELCOME10 is not active.");
  assert.equal(welcomeOfferState(on, [{ ...code, expiresAt: "2026-12-03" }], now).problem, "WELCOME10 expired on 2026-12-03.");
  assert.equal(welcomeOfferState(on, [{ ...code, usageCount: 100 }], now).problem, "WELCOME10 has reached its usage limit (100 of 100).");
  for (const broken of [{ ...code, status: "scheduled" }, { ...code, expiresAt: "2026-12-03" }, { ...code, usageCount: 100 }]) assert.equal(welcomeOfferState(on, [broken], now).live, false);

  const money = usd => "$" + usd.toFixed(2);
  assert.equal(offerText({ type: "percentage", value: 10 }, money), "10% off");
  assert.equal(offerText({ type: "fixed", value: 50 }, money), "$50.00 off");
  assert.equal(offerText({ type: "shipping", value: 0 }, money), "Free shipping");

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
  assert.match(layout, /<CartProvider>.*<Footer \/><WelcomeOffer config=\{welcomeOffer\} picture=\{welcomePicture\}\/><\/CartProvider>/);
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

  // The bag applies the claimed code through the same route as a typed code, once per bag, and stops when it is over.
  assert.match(cartStore, /const code = claimedWelcomeCode\(\);/);
  assert.match(cartStore, /fetch\("\/api\/discounts\/validate"/);
  assert.match(cartStore, /if \(lastAttempt\.current === attempt\) return;/);
  assert.match(cartStore, /if \(!items\.length \|\| promotion\) return;/, "a code that is applied stays");
  assert.match(cartStore, /response\.status === 404 \|\| response\.status === 410 \|\| response\.status === 409\) \{ markWelcomeCodeUsed\(\); return; \}/);
  assert.match(cartStore, /bagRef\.current !== bag \|\| promotionRef\.current\) return;/, "a late answer is ignored");
  assert.match(cartDrawer, /Discount · \{promotion\.code\}/);
  assert.match(checkout, /markWelcomeCodeUsedIfItIs\(promotion\?\.code\);\s+clear\(\);/, "an order placed with the code spends it");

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
  assert.match(detail, /aria-pressed=\{saved\}[^\n]*<\/button><\/div>[^\n]*<ShareProduct slug=\{product\.slug\} name=\{product\.name\} image=\{gallery\[0\]\?\.src\}\/>\s*<div className="delivery-estimator">/, "after the Add to cart row, before the delivery estimator");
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
  assert.match(detail, /<div className="pdp-buttons"><button type="button" className="button pdp-add" onClick=\{addToBag\}>Add to cart<\/button><button type="button" className=\{`pdp-wishlist \$\{saved \? "saved" : ""\}`\} aria-pressed=\{saved\}[^\n]*\{saved \? "Added to Wishlist" : "Add to Wishlist"\}<\/button><button type="button" className="pdp-shop" aria-label="Buy with Shop" onClick=\{buyNow\}><span>Buy with<\/span><ShopWordmark\/><\/button><\/div>/, "three buttons in this order");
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
test("an automatic collection reads eight product fields, and a rule that cannot be read is refused", () => {
  // An older record: metal names from before 10K and 14K, a shape and a setting typed with stray spaces and capitals.
  const ring = { jewelryType: "ring", shape: "radiant ", setting: " Halo", metal: ["18ct Yellow Gold", "18ct White Gold"], priceUsd: 2500, readyToShip: true, badges: ["Bestseller"], name: "Kavya Radiant Bloom" };
  const cases = [
    ["jewelryType", "is", "ring", true], ["jewelryType", "is", "earring", false], ["jewelryType", "is-not", "ring", false], ["jewelryType", "is-not", "earring", true],
    ["shape", "is", "Radiant", true], ["shape", "is", "Oval", false], ["shape", "is-not", "Radiant", false], ["shape", "is-not", "Oval", true],
    ["setting", "is", "halo", true], ["setting", "is", " HALO ", true], ["setting", "is", "Bezel", false], ["setting", "is-not", "Halo", false], ["setting", "is-not", "Bezel", true],
    ["metal", "includes", "18K Yellow Gold", true], ["metal", "includes", "14K Yellow Gold", false], ["metal", "does-not-include", "18K Yellow Gold", false], ["metal", "does-not-include", "14K Yellow Gold", true],
    ["priceUsd", "greater-than", "2000", true], ["priceUsd", "greater-than", "2500", false], ["priceUsd", "less-than", "3000", true], ["priceUsd", "less-than", "2500", false],
    ["readyToShip", "is", "yes", true], ["readyToShip", "is", "no", false],
    ["badge", "includes", "Bestseller", true], ["badge", "includes", "Sale", false], ["badge", "does-not-include", "Sale", true], ["badge", "does-not-include", "Bestseller", false],
    ["title", "contains", "radiant", true], ["title", "contains", " BLOOM ", true], ["title", "contains", "trilogy", false], ["title", "does-not-contain", "trilogy", true], ["title", "does-not-contain", "Kavya", false],
  ];
  for (const [field, relation, value, expected] of cases) {
    const rule = { match: "all", conditions: [{ field, relation, value }] };
    assert.equal(ruleError(rule), null, `${field} ${relation} ${value} is a condition the editor can save`);
    assert.equal(matchesRule(ring, rule), expected, `${field} ${relation} "${value}"`);
  }
  // Every field is tried with every relation it offers.
  assert.deepEqual(ruleFields.map(field => field.label), ["Product type", "Diamond shape", "Setting", "Metal", "Price (USD)", "Ready to ship", "Badge", "Title"]);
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
  assert.match(read("src/components/admin/repository-discounts-screen.tsx"), /collections\.filter\(item => !isBuiltInSlug\(item\.slug\)\)\.map/, "a discount cannot be tied to a built-in page's record");

  // Every write of a collection or a product passes the rules, inside the repository's one transaction.
  assert.match(repository, /if \(kind === "collections"\) \{ value = saveCollection\(db, value as Collection, options\) as EntityMap\[K\]; return; \}/);
  assert.match(repository, /if \(kind === "products"\) \{ value = saveProduct\(db, value as AdminProduct\) as EntityMap\[K\]; synchronizeProductSeo\(value as AdminProduct\); return; \}/);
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
  assert.match(removal, /filter\(discount => discount\.scope === "category" && discount\.scopeId === id\)\.map\(discount => discount\.code\);\s+if \(codes\.length\) throw new Error\(/, "a collection a discount code is tied to is not deleted");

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

test("the bag keeps one line per product, metal and diamond size, and stock is counted per product", () => {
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
  assert.doesNotMatch(repository, /products\.forEach\(item => put\(db, "products"/, "two lines of one product must not overwrite each other's stock");
  assert.match(repository, /sold\.forEach\(\(\{ product, quantity \}\) => put\(db, "products", \{ \.\.\.product, stock: product\.stock - quantity \}\)\)/);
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
  assert.match(read("src/app/cart/page.tsx"), /ringSize: item\.ringSize, engraving: item\.engraving \}\)\)/, "the discount quote must send the engraving");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/validate/route.ts"]) {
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
  assert.match(read("src/app/cart/page.tsx"), /carat: item\.carat, ringSize: item\.ringSize[,} ]/, "the discount quote must send the ring size");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/validate/route.ts"]) {
    const source = read(file);
    assert.match(source, /carat: item\.carat, ringSize: item\.ringSize[,} ]/, `${file} must pass the ring size on`);
    assert.doesNotMatch(source, /setting/, `${file} must not take a setting from the browser`);
  }
  assert.match(repository, /const ringSize = orderedRingSize\(product, item\);/);
  assert.match(repository, /const variant = \[[^;]*?(product\.metal\[0\]|metal), product\.setting, ringSize && ringSizeText\(ringSize\)[,\]]/, "the order records the metal, the product's own setting and the ring size");
  assert.match(repository, /type StorefrontLineInput = \{ slug: string; quantity: number; usdPrice\?: number; metal\?: string; carat\?: string; ringSize\?: string; engraving\?: string \};/);
  assert.doesNotMatch(repository, /item\.setting/, "checkout no longer takes a setting from the browser");
  assert.match(repository, /if \(product\.jewelryType !== "ring"\) return undefined;\s*if \(!isRingSize\(item\.ringSize\)\) throw new Error/, "checkout must refuse a ring without a valid size");
});
