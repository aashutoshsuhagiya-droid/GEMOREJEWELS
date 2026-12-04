import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { cardMetalOptions, caratChoices, cartLineKey, diamondShapes, metalChoices, metalError, metalOptions, metalSurcharge, parseMetal, parseShape, productHref, productPrice, purityLabels } from "../src/lib/product-options.ts";
import { DIAMOND_SIZES, caratValue, diamondSizeChoices, diamondSizeError } from "../src/lib/diamond-sizes.ts";
import { RING_SIZES, isRingSize, ringSizeText } from "../src/lib/ring-sizes.ts";
import { TYPEAHEAD_RESET_MS, typeaheadMatch } from "../src/lib/option-select.ts";
import { ENGRAVING_MAX_LENGTH, engravingError, engravingText, normalizeEngraving } from "../src/lib/engraving.ts";
import { collectionSubcategories } from "../src/data/collection-subcategories.ts";
import { collectionContent } from "../src/data/collection-content.ts";
import { PRODUCTS_PER_PAGE, clampPage, pageCount, paginationItems, parsePage } from "../src/lib/pagination.ts";
import { collectionSearch, parseSort, readFilters } from "../src/lib/collection-url.ts";
import { MIN_SESSION_SECRET_LENGTH, adminPassword, sessionSecret, usesDemoPassword } from "../src/lib/auth-config.ts";
import { sqliteDatabasePath } from "../src/lib/sqlite-storage.ts";
import { BLOG_COVER_SIZE, PRODUCT_IMAGE_SIZE, imageNeedsUnoptimized, isAllowedImageSrc, isMediaId, mediaIdFromSrc, resolveSiteImage, resolveSiteImages, shapeImageKey, siteImageGroups, siteImageSlots, sizeLabel, sizeVerdict, subcategoryImageKey, subcategorySlots, uploadDimensions } from "../src/lib/site-images.ts";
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
  for (const slot of siteImageSlots) if (!slot.key.startsWith("shape.")) assert.ok(used.includes(slot.key), slot.key + " is a slot that no page reads");
  assert.match(files.home, /images\[shapeImageKey\(shape\)\]/, "the homepage shape picker gets each shape's slot");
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

  assert.match(repository, /DELETE FROM entity_store; DELETE FROM meta_store; DELETE FROM media_store;"\); db\.exec\("DELETE FROM video_store; DELETE FROM video_upload_store;"\); fs\.rmSync\(videoDirectory\(\), \{ recursive: true, force: true \}\);/, "Reset clears stored videos, their files and unfinished uploads");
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
  const collections = read("src/components/admin/repository-catalog-extras.tsx");
  assert.match(client, /export async function uploadImage\(file: File, target: ImageTarget, format: ImageFormat = "webp"\)/, "the format is an option; every existing call still stores WebP");
  assert.match(client, /if \(format === "jpeg"\) \{ context\.fillStyle = "#ffffff"; context\.fillRect\(0, 0, size\.width, size\.height\); \}\s*context\.drawImage\(/, "a transparent PNG gets a white background, not black, before it is drawn");
  assert.match(client, /jpeg = await toBlob\(canvas, "image\/jpeg", quality\);/);
  assert.match(client, /const keepable = format === "webp" \|\| file\.type === "image\/jpeg";/, "a small file is kept as it is only when it is already a JPEG");
  assert.match(share, /await uploadImage\(file, SHARE_IMAGE_SIZE, "jpeg"\)/, "share pictures are stored as JPEG at the share size");
  assert.match(share, /Share picture size: \{SHARE_IMAGE_LABEL\}/, "the size is stated next to the field");
  assert.match(editor, /<ShareImageUpload onUploaded=\{setOgImage\} \/>/, "product: Open Graph image");
  assert.match(editor, /uploadImage\(file, PRODUCT_IMAGE_SIZE\)/, "product photos still upload as before");
  assert.match(seo, /<ShareImageUpload onUploaded=\{src => patchCurrent\(\{ ogImage: src \}\)\}\/>/, "SEO: each page's Open Graph image");
  assert.match(seo, /<ShareImageUpload onUploaded=\{src => setSite\(currentSite => currentSite \? \{ \.\.\.currentSite, defaultOg: \{ \.\.\.currentSite\.defaultOg, image: src \} \} : currentSite\)\}\/>/, "SEO: the site-wide default");
  assert.match(collections, /<ShareImageUpload note="Shown on this collection's card here, and when the collection's link is shared\." onUploaded=\{\(coverImage\) => setEditing\(\(current\) => current \? \{ \.\.\.current, coverImage \} : current\)\}\/>/, "collections: the cover image");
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
    "api/discounts/validate/route.ts",
    "api/storefront/bookings/route.ts",
    "api/storefront/latest-invoice/route.ts",
    "api/storefront/navigation/route.ts",
    "api/storefront/newsletter/route.ts",
    "api/storefront/quiz/route.ts",
    "api/storefront/settings/route.ts",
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
  // The built-in collection pages are the keys of `copy` in the page file. Aaria, Kavya and Mira are the seeded admin collections.
  const page = read("src/app/collections/[slug]/page.tsx");
  const builtIn = [...page.matchAll(/^ {2}"?([a-z0-9-]+)"?: \{ title: "/gm)].map(match => match[1]);
  assert.ok(builtIn.length >= 16 && builtIn.includes("engagement") && builtIn.includes("fine-jewelry"), "could not read the collection slugs from the page file");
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

test("rings offer the India sizes of the ring size guide, written the same way everywhere", () => {
  const guide = read("src/app/ring-sizing/page.tsx");
  assert.deepEqual([...RING_SIZES], [...guide.matchAll(/\{ india: (\d+),/g)].map(match => match[1]), "the product page and the size guide must list the same India sizes");
  assert.equal(RING_SIZES.length, 13);
  assert.ok(isRingSize("12"));
  for (const value of [12, "12.5", "5", "19", "", " 12", undefined, null]) assert.equal(isRingSize(value), false, JSON.stringify(value));
  assert.equal(ringSizeText("12"), "Ring size 12 (India)");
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
  const sizes = ["Select", ...RING_SIZES];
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
