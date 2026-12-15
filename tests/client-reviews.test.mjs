import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PENDING_REVIEW_CAP, REVIEW_LIMITS, checkReviewSubmission, pageOfReviews, readReviewQuery, reviewsHref, summarizeReviews,
} from "../src/lib/client-reviews.ts";
import { defaultMenus, walkItems, withFooterLayout } from "../src/lib/menus.ts";

const root = resolve(import.meta.dirname, "..");
const read = relativePath => readFileSync(resolve(root, relativePath), "utf8");

const review = (id, rating, day) => ({ id, rating, createdAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z` });

test("the reviews page reads its view from the address, and anything else is the default", () => {
  assert.deepEqual(readReviewQuery({}), { rating: null, sort: "newest", page: 1 });
  assert.deepEqual(readReviewQuery({ rating: "5", sort: "lowest", page: "2" }), { rating: 5, sort: "lowest", page: 2 });
  assert.deepEqual(readReviewQuery({ rating: ["4", "5"], sort: ["highest"] }), { rating: 4, sort: "highest", page: 1 });
  for (const rating of ["0", "6", "4.5", "five", " 5", ""]) assert.equal(readReviewQuery({ rating }).rating, null, rating);
  for (const page of ["0", "-1", "1.5", "abc", "9999999"]) assert.equal(readReviewQuery({ page }).page, 1, page);
  assert.equal(readReviewQuery({ sort: "oldest" }).sort, "newest");
});

test("a link to the reviews page leaves out the defaults", () => {
  assert.equal(reviewsHref({ rating: null, sort: "newest", page: 1 }), "/reviews");
  assert.equal(reviewsHref({ rating: 5, sort: "newest", page: 1 }), "/reviews?rating=5");
  assert.equal(reviewsHref({ rating: 3, sort: "lowest", page: 2 }, "#reviews-list"), "/reviews?rating=3&sort=lowest&page=2#reviews-list");
  const query = { rating: 4, sort: "highest", page: 3 };
  assert.deepEqual(readReviewQuery(Object.fromEntries(new URL(reviewsHref(query), "https://x.test").searchParams)), query, "a link reads back as the same view");
});

test("the summary counts each star rating and averages to one decimal", () => {
  const summary = summarizeReviews([{ rating: 5 }, { rating: 5 }, { rating: 4 }, { rating: 5 }, { rating: 0 }, { rating: 4.5 }]);
  assert.equal(summary.count, 4, "ratings outside 1–5 are left out");
  assert.equal(summary.average, 4.8);
  assert.deepEqual(summary.byRating, { 5: 3, 4: 1, 3: 0, 2: 0, 1: 0 });
  assert.deepEqual(summarizeReviews([]), { count: 0, average: 0, byRating: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });
});

test("the list filters by stars, sorts, and splits into pages", () => {
  const reviews = Array.from({ length: 30 }, (_, index) => review(`r${index + 1}`, [5, 4, 3, 5, 1][index % 5], index + 1));
  const newest = pageOfReviews(reviews, { rating: null, sort: "newest", page: 1 });
  assert.equal(newest.total, 30);
  assert.equal(newest.pageCount, 3);
  assert.deepEqual(newest.items.map(item => item.id).slice(0, 3), ["r30", "r29", "r28"]);
  assert.equal(newest.items.length, 12);
  assert.equal(newest.from, 1);
  const last = pageOfReviews(reviews, { rating: null, sort: "newest", page: 3 });
  assert.equal(last.items.length, 6);
  assert.equal(last.from, 25);
  assert.equal(pageOfReviews(reviews, { rating: null, sort: "newest", page: 40 }).page, 3, "a page past the end shows the last page");
  const highest = pageOfReviews(reviews, { rating: null, sort: "highest", page: 1 }).items;
  assert.ok(highest.every((item, index) => index === 0 || highest[index - 1].rating >= item.rating));
  assert.equal(highest[0].id, "r29", "equal ratings: newest first");
  const lowest = pageOfReviews(reviews, { rating: null, sort: "lowest", page: 1 }).items;
  assert.equal(lowest[0].rating, 1);
  const fives = pageOfReviews(reviews, { rating: 5, sort: "newest", page: 1 });
  assert.equal(fives.total, 12);
  assert.ok(fives.items.every(item => item.rating === 5));
  const none = pageOfReviews(reviews, { rating: 2, sort: "newest", page: 1 });
  assert.deepEqual([none.total, none.pageCount, none.from, none.items.length], [0, 1, 0, 0]);
  assert.equal(reviews[0].id, "r1", "the list it was given is not reordered");
});

test("a review from the form is checked field by field", () => {
  const pieces = new Set(["prod-001"]);
  const good = { rating: 5, name: "  Asha   K. ", city: " Mumbai ", email: " Asha@Example.COM ", productId: "prod-001", quote: "  Beautiful ring,\r\n\r\n\r\n\r\nperfectly made.  " };
  assert.deepEqual(checkReviewSubmission(good, pieces).review, { rating: 5, name: "Asha K.", city: "Mumbai", email: "asha@example.com", productId: "prod-001", quote: "Beautiful ring,\n\nperfectly made." });
  assert.equal(checkReviewSubmission({ ...good, rating: "4" }, pieces).review?.rating, 4, "a rating sent as text");
  assert.equal(checkReviewSubmission({ ...good, productId: "", city: "" }, pieces).review?.productId, "", "a review of the whole experience, without a city");

  const errors = value => checkReviewSubmission(value, pieces).errors ?? {};
  assert.deepEqual(Object.keys(errors({})).sort(), ["email", "name", "quote", "rating"]);
  assert.deepEqual(Object.keys(errors(null)).sort(), ["email", "name", "quote", "rating"]);
  for (const rating of [0, 6, 4.5, "", "5 ", null]) assert.ok(errors({ ...good, rating }).rating, String(rating));
  assert.ok(errors({ ...good, name: "   " }).name);
  assert.ok(errors({ ...good, name: "x".repeat(REVIEW_LIMITS.name + 1) }).name);
  assert.ok(errors({ ...good, city: "x".repeat(REVIEW_LIMITS.city + 1) }).city);
  for (const email of ["", "asha", "asha@example", "a b@example.com"]) assert.ok(errors({ ...good, email }).email, email);
  assert.ok(errors({ ...good, productId: "prod-999" }).productId, "a piece that is not on sale");
  assert.ok(errors({ ...good, quote: "Too short." }).quote);
  assert.ok(!errors({ ...good, quote: "x".repeat(REVIEW_LIMITS.quoteMin) }).quote);
  assert.ok(errors({ ...good, quote: "x".repeat(REVIEW_LIMITS.quoteMax + 1) }).quote);
  assert.ok(errors({ ...good, quote: " \n\n ".repeat(30) }).quote, "only blank lines");
  assert.equal(checkReviewSubmission({ ...good, name: "Asha\u0000\u0007K." }, pieces).review?.name, "Asha K.", "control characters are dropped");
});

// The footer had a "Client reviews" link from 2026-12-14; the owner's list of 2026-12-15 has none (src/lib/menus.ts,
// withFooterLayout). The /reviews page itself stays.
test("the footer follows the owner's list of 2026-12-15: new menus from the seed, the old seeded footer once", () => {
  const seed = defaultMenus("2026-12-15T00:00:00.000Z").menus.find(menu => menu.handle === "footer");
  const links = menu => menu.items.map(column => [column.title, column.children.map(link => [link.title, link.url])]);
  assert.deepEqual(links(seed), [
    ["Shop", [["Engagement Rings", "/collections/engagement"], ["Wedding Rings", "/collections/wedding"], ["Fine Jewelry", "/collections/fine-jewelry"], ["Best Sellers", "/collections/best-sellers"], ["Ready-to-Ship", "/collections/ready-to-ship"]]],
    ["About Us", [["Our Story", "/about"], ["Diamond Origins", "/about#origins"], ["Our Craftsmanship", "/about#craftsmanship"], ["Journal", "/blog"]]],
    ["Client Care", [["Shipping Policy", "/shipping-policy"], ["Returns & Exchanges", "/return-exchange-policy"], ["Ring Sizing", "/ring-sizing"], ["FAQs", "/faq"], ["Contact Us", "/contact"]]],
    ["Policies", [["Payment Policy", "/payment-policy"], ["Privacy Policy", "/privacy-policy"], ["Terms of Service", "/terms-of-service"]]],
  ]);
  assert.equal(withFooterLayout(seed), null, "the new footer is left alone");

  // The footer seeded from 2026-12-10 to 2026-12-14, as a database stores it, with its own ids.
  let n = 100;
  const item = (title, url, children = []) => ({ id: `item-seed-${++n}`, title, url, children });
  const oldFooter = withReviewsLink => ({ ...seed, createdAt: "2026-12-10T00:00:00.000Z", editedAt: "2026-12-14T10:00:00.000Z", items: [
    item("Shop", "", [item("Engagement rings", "/collections/engagement"), item("Wedding rings", "/collections/wedding"), item("Fine jewellery", "/collections/fine-jewelry"), item("Ring styles", "/ring-styles"), item("Ready-to-ship", "/collections/ready-to-ship")]),
    item("About us", "", [item("Our story", "/about"), item("Diamond origins", "/about#origins"), item("Our ateliers", "/about#ateliers"), item("Journal", "/blog")]),
    item("Client care", "", [item("Shipping Policy", "/shipping-policy"), item("Returns & exchanges", "/return-exchange-policy"), item("Ring sizing", "/ring-sizing"), item("FAQs", "/faq"), ...(withReviewsLink ? [item("Client reviews", "/reviews")] : [])]),
    item("Policies", "", [item("Payment Policy", "/payment-policy"), item("Privacy Policy", "/privacy-policy"), item("Terms of Service", "/terms-of-service"), item("Contact us", "/contact")]),
  ] });
  for (const withReviewsLink of [false, true]) {
    const old = oldFooter(withReviewsLink);
    const updated = withFooterLayout(old);
    assert.deepEqual(links(updated), links(seed), `the old seeded footer ${withReviewsLink ? "with" : "without"} the Client reviews link gets the owner's list`);
    const { items: _new, ...kept } = updated;
    const { items: _old, ...before } = old;
    assert.deepEqual(kept, before, "id, title, handle and dates stay (menu-store moves editedAt on when it writes)");
    assert.equal(old.items[0].children[0].title, "Engagement rings", "the stored menu object is not changed in place");
    const ids = [...walkItems(updated.items)].map(entry => entry.item.id);
    assert.equal(new Set(ids).size, ids.length, "every link has its own id");
  }

  // A footer the owner changed in Admin → Menus is theirs.
  const old = oldFooter(true);
  const changeColumn = (index, change) => ({ ...old, items: old.items.map((column, at) => at === index ? change(column) : column) });
  const edited = {
    "a column taken out": { ...old, items: old.items.slice(0, 3) },
    "a link taken out": changeColumn(0, column => ({ ...column, children: column.children.slice(1) })),
    "a link added": changeColumn(1, column => ({ ...column, children: [...column.children, item("Showroom", "/showroom")] })),
    "a column renamed": changeColumn(1, column => ({ ...column, title: "About" })),
    "a link renamed": changeColumn(2, column => ({ ...column, children: column.children.map(link => link.url === "/faq" ? { ...link, title: "Help" } : link) })),
    "a link pointed elsewhere": changeColumn(3, column => ({ ...column, children: column.children.map(link => link.url === "/contact" ? { ...link, url: "/showroom" } : link) })),
    "a column heading made a link": changeColumn(0, column => ({ ...column, url: "/collections/all" })),
    "a sub-link added under a link": changeColumn(0, column => ({ ...column, children: column.children.map((link, at) => at === 0 ? { ...link, children: [item("Solitaire", "/collections/engagement")] } : link) })),
    "the columns reordered": { ...old, items: [...old.items].reverse() },
    "the reviews link moved": { ...old, items: old.items.map(column => column.title === "Client care" ? { ...column, children: [column.children.at(-1), ...column.children.slice(0, -1)] } : column) },
  };
  for (const [change, menu] of Object.entries(edited)) assert.equal(withFooterLayout(menu), null, change);

  const store = read("src/lib/menu-store.ts");
  const once = store.slice(store.indexOf("export function updateFooterLayoutOnce"));
  assert.match(once, /const done = \(\) => Boolean\(db\.prepare\("SELECT 1 FROM meta_store WHERE key=\?"\)\.get\(FOOTER_LAYOUT_KEY\)\);\s*if \(done\(\)\) return;\s*db\.transaction\(\(\) => \{\s*if \(done\(\)\) return;/, "its key is checked before and inside the transaction");
  assert.match(once, /const footerId = menuPlacement\(db\)\.footer;\s*const stored = footerId \? readOne\(db, footerId\) : undefined;\s*const changed = stored \? withFooterLayout\(stored\) : null;/, "the menu shown in the footer, by the rule in menus.ts");
  assert.match(once, /update = \{ \.\.\.changed, editedAt: later\(stored\.editedAt\) \}/, "an admin tab open on the old copy can't save the old links back");
  assert.match(once, /\} catch \{ update = null; \}\s*if \(update\) write\(db, update\);\s*db\.prepare\("INSERT INTO meta_store \(key,json,updated_at\) VALUES \(\?,\?,\?\)"\)\.run\(FOOTER_LAYOUT_KEY,/, "the key is written whether or not anything changed");
  assert.match(once, /\}\)\.immediate\(\);/, "and it takes the write lock first");
  assert.doesNotMatch(store, /withFooterReviewsLink|FOOTER_REVIEWS_KEY/, "nothing adds the Client reviews link back");
  assert.match(read("src/lib/admin-repository.ts"), /try \{ ensureMenus\(db\); updateFooterLayoutOnce\(db\); \}/, "it runs after the seed, so a new database already has the new links");
});

test("a sent review waits: saved as pending, and every storefront list shows published reviews only", () => {
  const route = read("src/app/api/storefront/reviews/route.ts");
  assert.match(route, /status: "pending"/);
  assert.match(route, /checkReviewSubmission\(body, pieces\)/, "the server checks every field again");
  assert.match(route, /PENDING_REVIEW_CAP/);
  assert.ok(PENDING_REVIEW_CAP > 0);
  for (const page of ["src/app/reviews/page.tsx", "src/app/page.tsx", "src/app/products/[slug]/page.tsx"]) {
    assert.match(read(page), /list\("reviews"\)\.filter\(review => (review\.productId === adminProduct\.id && )?review\.status === "published"\)/, page);
  }
  assert.match(read("src/lib/admin-repository.ts"), /review\.productId === productId && review\.status === "published"/, "a piece's rating counts published reviews only");
  assert.doesNotMatch(read("src/app/reviews/page.tsx"), /\.email/, "the reviews page never prints an email address");
});

test("a review sent from the form is never labelled verified", () => {
  assert.match(read("src/app/products/[slug]/page.tsx"), /review\.source === "reviews-page" \? "" : "Verified Purchase"/);
  assert.match(read("src/app/page.tsx"), /verified: review\.source !== "reviews-page"/);
  assert.match(read("src/components/marketing/testimonials.tsx"), /review\.verified !== false \? \(\s*<span className="review-verified">/);
  assert.doesNotMatch(read("src/app/reviews/page.tsx"), /Verified/, "the reviews page claims nothing about who wrote a review");
});
