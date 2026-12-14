import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  PENDING_REVIEW_CAP, REVIEW_LIMITS, checkReviewSubmission, pageOfReviews, readReviewQuery, reviewsHref, summarizeReviews,
} from "../src/lib/client-reviews.ts";
import { FOOTER_REVIEWS_LINK, defaultMenus, walkItems, withFooterReviewsLink } from "../src/lib/menus.ts";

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

test("the footer's Client care column gets the reviews link: new menus from the seed, saved menus once", () => {
  const seed = defaultMenus("2026-12-14T00:00:00.000Z").menus.find(menu => menu.handle === "footer");
  const care = seed.items.find(item => item.title === "Client care");
  assert.deepEqual(care.children.at(-1) && { title: care.children.at(-1).title, url: care.children.at(-1).url }, { title: FOOTER_REVIEWS_LINK.title, url: "/reviews" });
  assert.equal(withFooterReviewsLink(seed), null, "a menu that has the link already is left alone");

  const old = { ...seed, items: seed.items.map(item => item === care ? { ...item, children: care.children.slice(0, -1) } : item) };
  const updated = withFooterReviewsLink(old);
  const column = updated.items.find(item => item.title === "Client care");
  assert.deepEqual(column.children.map(item => item.url), ["/shipping-policy", "/return-exchange-policy", "/ring-sizing", "/faq", "/reviews"]);
  assert.equal(column.children.at(-1).id, "item-client-reviews");
  assert.deepEqual(updated.items.filter(item => item.title !== "Client care"), old.items.filter(item => item.title !== "Client care"), "the other columns are untouched");
  assert.equal(old.items.find(item => item.title === "Client care").children.length, 4, "the stored menu object is not changed in place");

  const renamed = { ...old, items: old.items.map(item => item.title === "Client care" ? { ...item, title: "  CLIENT CARE " } : item) };
  assert.ok(withFooterReviewsLink(renamed), "the column is found whatever its case");
  const taken = { ...old, items: [...old.items, { id: "item-client-reviews", title: "Other", url: "/about", children: [] }] };
  const ids = [...walkItems(withFooterReviewsLink(taken).items)].map(entry => entry.item.id);
  assert.equal(new Set(ids).size, ids.length, "the new link's id is not one the menu uses");
  assert.equal(withFooterReviewsLink({ ...old, items: old.items.filter(item => item.title !== "Client care") }), null, "no Client care column: the owner decides where the link goes");
  for (const url of ["/reviews?rating=5", "/reviews/", "/reviews#write-review"]) {
    const linked = { ...old, items: [...old.items, { id: "x", title: "Reviews", url, children: [] }] };
    assert.equal(withFooterReviewsLink(linked), null, url);
  }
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
