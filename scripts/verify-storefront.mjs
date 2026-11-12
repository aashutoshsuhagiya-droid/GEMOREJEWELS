import assert from "node:assert/strict";
import postcss from "postcss";
import { catalogFiltersFromQuery, filterCatalog } from "../src/components/cj/catalog-filters.ts";
import { storefrontNavigation } from "../src/components/cj/navigation.ts";

// Local acceptance only. Temporary records below are deleted in finally.
const origin = process.env.CJ_ORIGIN || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname), "Use a local server for acceptance fixtures.");
const decode = value => value.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const documentOnly = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").replace(/<!--[\s\S]*?-->/g, "");
const textOnly = html => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const cards = html => [...html.matchAll(/<article class="product-card[^>]*>[\s\S]*?<\/article>/g)].map(([card]) => card);
const cardSlugs = html => cards(html).map(card => decode(card.match(/href="\/products\/([^?"/]+)/)[1]));
let requests = 0;
let cookie = "";
const cleanup = new Map();
const proof = "cj-acceptance-" + Date.now();

async function request(path, expected = 200, init = {}) {
  const response = await fetch(new URL(path, origin), { redirect: "manual", signal: AbortSignal.timeout(60000), ...init });
  requests++;
  assert.equal(response.status, expected, path + ": HTTP " + response.status);
  return response;
}
async function getDoc(path) { return documentOnly(await (await request(path)).text()); }
async function admin(resource) { return (await request("/api/admin/" + resource, 200, { headers: { cookie } })).json(); }
async function post(path, body, expected = 200, authenticated = false) {
  return (await request(path, expected, { method: "POST", headers: { "content-type": "application/json", ...(authenticated ? { cookie } : {}) }, body: JSON.stringify(body) })).json();
}
async function save(resource, value) {
  cleanup.set(resource + "/" + value.id, [resource, value.id]);
  return post("/api/admin/" + resource, { value }, 200, true);
}
function includesText(html, expected, context) { assert.ok(textOnly(html).includes(expected), context || expected); }

const home = await getDoc("/");
const catalog = await (await request("/api/catalog")).json();
assert.ok(catalog.length > 0, "Catalogue must contain active pieces.");
assert.deepEqual([...home.matchAll(/data-cj-section="([^"]+)"/g)].map(match => match[1]), [
  "hero", "styles", "ready-to-ship", "showrooms", "reviews", "faqs", "beyond", "instagram", "trust", "newsletter",
]);
assert.equal([...home.matchAll(/<h1\b/g)].length, 1);
assert.equal(cards(home).length, 0, "Home uses editorial tiles; product cards belong on collections.");
assert.doesNotMatch(home, /cdn\.shopify\.com|cullenjewellery\.com/);
for (const label of storefrontNavigation([]).map(item => item.label)) includesText(home, label);
assert.equal([...home.matchAll(/class="cj-icon-card cj-icon-card--portrait/g)].length, 6);

const stylesheetPaths = [...home.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].map(([tag]) => decode(tag.match(/href="([^"]+)"/)[1]));
assert.ok(stylesheetPaths.length > 0);
const css = (await Promise.all(stylesheetPaths.map(async path => (await request(path)).text()))).join("\n");
const sheet = postcss.parse(css);
function declaration(selector, property) {
  let value;
  sheet.walkRules(rule => {
    if (rule.parent.type !== "root" || !rule.selectors.includes(selector)) return;
    rule.walkDecls(property, entry => { value = entry.value; });
  });
  return value;
}
for (const [name, value] of Object.entries({
  "--cj-navy-50": "#f2f5fa", "--cj-navy-100": "#e3e8f0", "--cj-navy-200": "#c4cfdf",
  "--cj-navy-400": "#41587a", "--cj-navy-500": "#1f2e44", "--cj-navy-600": "#2a3c58",
  "--cj-navy-900": "#16233a", "--cj-back-marketing": "#fefaf5", "--cj-gold": "#c5a880",
})) assert.equal(declaration(":root", name)?.toLowerCase(), value, name);
assert.equal(declaration(".shell", "max-width"), "1500px");
assert.equal(declaration(".cj-section", "padding-block"), "80px");
assert.equal(declaration(".cj-section--spacious", "padding-block"), "120px");
assert.equal(declaration(".cj-nav-strip", "height"), "48px");
assert.equal(declaration(".cj-nav-strip", "background"), "var(--cullen-navy)");
assert.equal(declaration(".cj-button", "border-radius"), "999px");
assert.equal(declaration(".brand-headline", "font-size"), "14px");
assert.equal(declaration(".brand-headline", "font-weight"), "600");
assert.match(declaration(".cj-accordion-panel", "transition"), /(?:0?\.4s|400ms)/);
assert.match(css, /prefers-reduced-motion/);
assert.doesNotMatch(css, /#1b382b|#13291f|--cullen-forest/i);
assert.doesNotMatch(css, /fonts\.googleapis\.com|fonts\.gstatic\.com|api\.fontshare\.com/);
const fontFiles = new Set();
sheet.walkAtRules("font-face", rule => rule.walkDecls("src", entry => {
  for (const match of entry.value.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) fontFiles.add(match[1]);
}));
const { default: fontkitModule } = await import("next/dist/compiled/@next/font/dist/fontkit/index.js");
const loadFont = fontkitModule.default?.default ?? fontkitModule.default ?? fontkitModule;
const families = [];
for (const fontFile of fontFiles) {
  const bytes = Buffer.from(await (await request(fontFile)).arrayBuffer());
  assert.equal(bytes.subarray(0, 4).toString(), "wOF2");
  const font = loadFont(bytes);
  assert.ok(font.variationAxes.wght);
  families.push(font.familyName);
}
assert.ok(families.some(name => name.startsWith("Jost")), "A real Jost variable font must be served.");
assert.ok(families.some(name => name.startsWith("Cormorant Garamond")));
for (const path of ["/images/editorial/ring.webp", "/images/editorial/jewellery.webp", "/images/editorial/gold.webp", "/images/editorial/details.webp", "/images/editorial/showroom.webp", "/images/jewellery-fallback.svg"]) await request(path);
console.log("PASS: homepage structure, navy CSS, local fonts and image assets.");

await request("/api/admin/settings", 401);
const unauthenticatedAdmin = await request("/admin", 307);
assert.match(unauthenticatedAdmin.headers.get("location"), /\/login/);
const login = await request("/api/auth/login", 200, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "storefront-review@example.test", password: "demo123", role: "Admin" }) });
cookie = login.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie);
const [settings, products, faqs, reviews, instagram, collections, posts, invoices, discounts] = await Promise.all(
  ["settings", "products", "faqs", "reviews", "instagram", "collections", "blog", "invoices", "discounts"].map(admin)
);
assert.equal(settings.cities.length, 5);
const publicSettings = await (await request("/api/storefront/settings")).json();
assert.deepEqual(publicSettings.cities, settings.cities);
for (const city of settings.cities) {
  includesText(home, city);
  assert.ok(home.includes(decode("/showroom?" + new URLSearchParams({ city }))) || home.includes("/showroom?city=" + encodeURIComponent(city)), "Footer must use live city links: " + city);
  includesText(await getDoc("/showroom?" + new URLSearchParams({ city })), city);
}
const faqPage = await getDoc("/faq");
for (const faq of faqs.filter(item => item.published)) includesText(faqPage, faq.question);
const rawFaq = await (await request("/faq")).text();
if (faqs.some(item => item.published)) assert.match(rawFaq, /application\/ld\+json/);
for (const review of reviews.filter(item => item.status === "published").sort((a, b) => b.rating - a.rating || b.createdAt.localeCompare(a.createdAt)).slice(0, 6)) includesText(home, review.customerName);
assert.equal([...home.matchAll(/class="cj-icon-card cj-icon-card--square/g)].length, instagram.filter(item => !item.underReview).slice(0, 12).length);

const routes = ["/collections/all", ...collections.map(item => "/collections/" + item.slug), "/cart", "/checkout", "/showroom", "/blog", "/account", "/login", "/custom-design", "/gifts", "/our-promise", "/our-difference", "/our-makers", "/policies/terms", "/policies/privacy", "/api/storefront/navigation", "/api/storefront/quiz"];
for (const route of routes) await request(route);
for (const post of posts.filter(item => item.status === "published")) await request("/blog/" + post.slug);
await request("/this-page-does-not-exist", 404);
await request("/collections/unknown-collection", 404);
await request("/products/unknown-product", 404);
await request("/policies/constructor", 404);
if (invoices.length) await request("/invoice/" + invoices[0].number, 200, { headers: { cookie } });

// URL filters must change the server-rendered collection, including OR facets.
const enriched = catalog.map(product => ({ ...product, metals: products.find(item => item.slug === product.slug)?.metal }));
const queries = [
  { shape: ["Oval"] }, { shape: ["Round", "Oval"], metal: ["Platinum"] },
  { price: ["under-3000"] }, { price: ["3000-5000"] }, { carat: ["2-plus"] }, { q: "pave oval" }, { q: "earring, hoop, drop" },
];
for (const query of queries) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const entry of Array.isArray(value) ? value : [value]) params.append(key, entry);
  const filtered = filterCatalog(enriched, catalogFiltersFromQuery(query), { search: query.q || "" });
  const rendered = cardSlugs(await getDoc("/collections/all?" + params));
  assert.equal(rendered.length, Math.min(9, filtered.length), params.toString());
  for (const slug of rendered) assert.ok(filtered.some(product => product.slug === slug), "Unexpected filtered product " + slug);
}
const sample = catalog[0];
for (const metal of ["18ct Yellow Gold", "18ct Rose Gold", "18ct White Gold", "Platinum"]) {
  const page = await getDoc("/products/" + sample.slug + "?" + new URLSearchParams({ metal }));
  const picker = page.match(/<div class="metal-swatches"[^>]*aria-label="Choose precious metal"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(picker);
  const selected = [...picker.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag).filter(tag => tag.includes('aria-pressed="true"'));
  assert.equal(selected.length, 1);
  assert.ok(selected[0].includes('aria-label="' + metal + '"'));
  includesText(page, "Build this ring");
  assert.match(page, /pdp-ar-dialog/);
}
const discount = discounts.find(item => item.status === "active" && item.scope === "sitewide" && Date.parse(item.expiresAt) > Date.now() && item.usageCount < item.usageCap);
if (discount) {
  const quote = await post("/api/discounts/validate", { code: discount.code, items: [{ slug: sample.slug, quantity: 1, metal: sample.metal, carat: sample.carat }] });
  assert.ok(quote.amount >= 0 || quote.shippingFree || quote.discountAmount >= 0);
}
await post("/api/checkout", { items: [] }, 400);
await post("/api/storefront/subscribers", { email: "invalid" }, 400);
await post("/api/storefront/bookings", {}, 400);
await post("/api/storefront/bookings", { name: proof, email: proof + "@example.test", city: "Not a showroom", date: "2027-01-15" }, 422);
console.log("PASS: storefront routes, collection filters, variant URLs, authentication and API validation.");

try {
  const review = { id: proof + "-review", productId: products[0].id, customerName: proof + " reviewer", city: settings.cities[0], rating: 5, quote: "A temporary local review for storefront acceptance.", status: "published", createdAt: "2099-01-01T00:00:00Z" };
  await save("reviews", review);
  includesText(await getDoc("/"), review.customerName, "An admin-published review must appear on the next request.");
  await save("reviews", { ...review, status: "hidden" });
  assert.ok(!textOnly(await getDoc("/")).includes(review.customerName), "A hidden review must disappear.");

  const faq = { id: proof + "-faq", question: proof + " question", answer: "Temporary acceptance answer.", position: -1, published: true };
  await save("faqs", faq);
  includesText(await getDoc("/"), faq.question);
  includesText(await getDoc("/faq"), faq.question);
  await save("faqs", { ...faq, published: false });
  assert.ok(!textOnly(await getDoc("/faq")).includes(faq.question));

  const tile = { id: proof + "-instagram", src: "/images/editorial/ring.webp?proof=" + proof, position: -1, underReview: false };
  await save("instagram", tile);
  assert.ok((await getDoc("/")).includes(proof), "Approved Instagram content must appear.");
  await save("instagram", { ...tile, underReview: true });
  assert.ok(!(await getDoc("/")).includes(proof), "Moderation must hide Instagram content.");

  const product = { ...products.find(item => item.status === "active"), id: proof + "-product", slug: proof, name: proof + " ring", featured: false, rating: 0, reviewCount: 0 };
  await save("products", product);
  includesText(await getDoc("/products/" + product.slug), product.name);
  const changed = { ...product, name: proof + " updated", priceAud: product.priceAud + 250 };
  await save("products", changed);
  includesText(await getDoc("/products/" + product.slug), changed.name);

  const signup = await post("/api/storefront/subscribers", { email: proof + "@example.test" }, 201);
  cleanup.set("subscribers/" + signup.subscriber.id, ["subscribers", signup.subscriber.id]);
  assert.ok((await admin("subscribers")).some(item => item.id === signup.subscriber.id));
  const duplicate = await post("/api/storefront/subscribers", { email: proof + "@example.test" });
  assert.equal(duplicate.subscriber.id, signup.subscriber.id);

  const booking = await post("/api/storefront/bookings", { name: proof, email: proof + "@example.test", city: settings.cities[0], date: "2027-01-15", preferredTime: "11:00" }, 201);
  cleanup.set("bookings/" + booking.booking.id, ["bookings", booking.booking.id]);
  assert.equal(booking.booking.status, "New");
  assert.ok((await admin("bookings")).some(item => item.id === booking.booking.id));
} finally {
  const results = await Promise.allSettled([...cleanup.values()].map(([resource, id]) => request("/api/admin/" + resource, 200, { method: "DELETE", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ id }) })));
  for (const result of results) if (result.status === "rejected") console.error("Fixture cleanup failed:", result.reason.message);
  assert.ok(results.every(result => result.status === "fulfilled"), "All temporary acceptance records must be removed.");
}
console.log("PASS: " + requests + " HTTP checks at " + origin + "; ten sections, navy tokens, local Jost/Cormorant, live admin content, filters, metal links, protected routes, subscriptions and bookings. Temporary records removed.");
