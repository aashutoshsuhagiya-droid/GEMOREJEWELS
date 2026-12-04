import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import Database from "better-sqlite3";
import { cardMetalOptions, caratChoices, cartLineKey, diamondShapes, metalChoices, metalError, metalOptions, metalSurcharge, parseMetal, parseShape, productHref, productPrice, purityLabels } from "../src/lib/product-options.ts";
import { DIAMOND_SIZES, caratValue, diamondSizeChoices, diamondSizeError } from "../src/lib/diamond-sizes.ts";
import { RING_SIZES, isRingSize, ringSizeText } from "../src/lib/ring-sizes.ts";
import { ENGRAVING_MAX_LENGTH, engravingError, engravingText, normalizeEngraving } from "../src/lib/engraving.ts";
import { collectionSubcategories } from "../src/data/collection-subcategories.ts";
import { collectionContent } from "../src/data/collection-content.ts";
import { PRODUCTS_PER_PAGE, clampPage, pageCount, paginationItems, parsePage } from "../src/lib/pagination.ts";
import { collectionSearch, parseSort, readFilters } from "../src/lib/collection-url.ts";
import { MIN_SESSION_SECRET_LENGTH, adminPassword, sessionSecret, usesDemoPassword } from "../src/lib/auth-config.ts";
import { sqliteDatabasePath } from "../src/lib/sqlite-storage.ts";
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

test("an order's subtotal, discount, GST, shipping and total are worked out by one function", async () => {
  const { STANDARD_SHIPPING_USD, orderTotals } = await import("../src/lib/order-totals.ts");
  const seed = { gstRate: 18, freeShippingThreshold: 26 };
  // The same three orders placed through POST /api/checkout before this function existed.
  assert.deepEqual(orderTotals({ ...seed, lines: [{ price: 2831, quantity: 1 }] }), { subtotal: 2831, discountAmount: 0, taxableSubtotal: 2831, gstAmount: 510, shipping: 0, totalUsd: 3341 }, "Kavya Emerald Halo in platinum: shown at $2,831, ordered at $3,341");
  assert.deepEqual(orderTotals({ ...seed, lines: [{ price: 3474, quantity: 1 }], discount: { amount: 347, shippingFree: false } }), { subtotal: 3474, discountAmount: 347, taxableSubtotal: 3127, gstAmount: 563, shipping: 0, totalUsd: 3690 }, "GST is worked out after the discount");
  assert.deepEqual(orderTotals({ ...seed, lines: [{ price: 85, quantity: 1 }, { price: 85, quantity: 2 }] }), { subtotal: 255, discountAmount: 0, taxableSubtotal: 255, gstAmount: 46, shipping: 0, totalUsd: 301 });
  assert.equal(STANDARD_SHIPPING_USD, 16);
  assert.equal(orderTotals({ ...seed, lines: [{ price: 20, quantity: 1 }] }).shipping, 16, "below the free-shipping threshold");
  assert.equal(orderTotals({ ...seed, lines: [{ price: 20, quantity: 1 }], discount: { amount: 0, shippingFree: true } }).shipping, 0, "a free-shipping code");
  assert.equal(orderTotals({ ...seed, lines: [{ price: 30, quantity: 1 }], discount: { amount: 10, shippingFree: false } }).shipping, 16, "the threshold applies after the discount");
  const create = repository.slice(repository.indexOf("createStorefrontOrder("), repository.indexOf("markOrderPaid("));
  assert.match(create, /orderTotals\(\{ lines: products, discount: discountQuote, gstRate: settings\.billing\.gstRate, freeShippingThreshold: settings\.freeShippingThreshold \}\)/, "the normal checkout uses the shared function");
  assert.doesNotMatch(create, /gstRate \/ 100|\? 0 : 16|sum \+ item\.price \* item\.quantity/, "and works out no amount of its own");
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
  const { orderTotals } = await import("../src/lib/order-totals.ts");
  const totals = orderTotals({ lines: [{ price: 2831, quantity: 1 }], gstRate: 18, freeShippingThreshold: 26 });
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
  assert.match(repository, /function shopPayTotals\(price: number, settings: StoreSettings\) \{\s*return orderTotals\(\{ lines: \[\{ price, quantity: 1 \}\], gstRate: settings\.billing\.gstRate, freeShippingThreshold: settings\.freeShippingThreshold \}\);/, "the totals function the normal checkout uses");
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
  assert.match(repository, /cancelShopPayOrder\(orderId: string\) \{[\s\S]*?if \(!order\?\.shopPay \|\| order\.paymentStatus !== "Pending" \|\| order\.status === "Cancelled"\) return \{ cancelled: false \};[\s\S]*?stock: product\.stock \+ item\.qty[\s\S]*?orderCount: Math\.max\(0, customer\.orderCount - 1\)/, "a cancel puts the stock and the order count back and never touches a paid order");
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
  assert.match(page, /<ProductDetail [^>]*shopPay=\{shopPay\}\/>/);
  assert.match(server, /export function shopPayForProductPage\(slug: string, metal\?: Metal\) \{\s*const settings = shopPaySettings\(process\.env\);\s*if \(!settings\) return undefined;/, "nothing goes to the page while Shop Pay is off");
  assert.match(detail, /\{saved \? "♥" : "♡"\}<\/button><\/div>\{shopPay \? <ShopPayButton settings=\{shopPay\.settings\} openingRequest=\{shopPay\.openingRequest\} selection=\{shopPaySelection\} blockedReason=\{shopPayBlocked\}\/> : null\}<ShareProduct /, "straight under the Add to cart row, before the share row, and nothing at all while it is off");
  assert.match(detail, /const shopPayBlocked = isRing && !ringSize \? "[^"]+" : engravingProblem \? /, "off for the two reasons Add to cart stops");
  const css = storefrontCss.replace(/\r\n/g, "\n");
  assert.match(css, /\.shop-pay\[data-state="gone"\] \{\n  display: none;\n\}/, "no gap when Shopify removes the button");
  assert.match(css, /\.shop-pay-slot \{\n  --shop-pay-button-height: 52px;\n  --shop-pay-button-border-radius: 26px;\n  min-height: 52px;\n\}/, "the Add to cart button's height and shape, reserved while the script loads");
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

test("rings offer a free engraving under the ring size buttons, and an empty or unusable engraving never reaches the bag", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  const sizes = page.indexOf("RING_SIZES.map(");
  const box = page.indexOf('{isRing ? <div className="engraving-option">');
  const buttons = page.indexOf('<div className="pdp-buttons">');
  assert.ok(sizes > 0 && sizes < box && box < buttons, "the engraving box sits between the ring size buttons and Add to cart, on rings only");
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
  assert.match(page, /RING_SIZES\.map\(size => <button type="button"[^>]*aria-pressed=\{ringSize === size\}/);
  assert.match(page, /useState<RingSize>\(\)/, "no ring size is chosen until the shopper picks one");
  assert.match(page, /if \(isRing && !ringSize\) \{[^}]*setRingSizeMissing\(true\);[^}]*return;/, "a ring without a size must not reach the bag");
  assert.match(page, /addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize[,} ]/);
  assert.match(page, /<Link href="\/ring-sizing">Size guide<\/Link>/);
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
