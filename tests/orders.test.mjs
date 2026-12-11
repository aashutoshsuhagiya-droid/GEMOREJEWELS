// The rules of Admin → Orders (src/lib/order-index.ts) and the places that use them.
// Run with: node --test tests/orders.test.mjs   (npm run test:domain runs it too)

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BULK_MAX, CARRIERS, COMMENT_MAX, DEFAULT_ORDER_QUERY, NOTE_MAX, ORDER_COLUMNS, ORDER_VIEWS, TAGS_MAX, TAG_MAX, TRACKING_MAX,
  changePercent, durationText, filterOrders, fulfilmentLabel, fulfilmentOf, inOrderView, isUnfulfilled, mergeTags, orderQueryString, orderStats,
  orderTags, orderViewCounts, paymentLabel, readComment, readNote, readOrderIds, readOrderQuery, readTags, readTracking, stageAt, trackingLink,
} from "../src/lib/order-index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = path => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const NOW = Date.parse("2026-12-11T12:00:00.000Z");
const DAY = 86_400_000;
const daysAgo = days => new Date(NOW - days * DAY).toISOString();
let serial = 0;
const row = (overrides = {}) => {
  serial += 1;
  return {
    id: `order-${serial}`, code: `GM-2026-${String(serial).padStart(4, "0")}`, createdAt: daysAgo(1), customerId: "c1", customerName: "Priya Shah", customerEmail: "priya@example.com",
    totalUsd: 1200, status: "Processing", paymentStatus: "Paid", items: 1, carrier: "", trackingCode: "", tags: [], archived: false, source: "Online Store", shippedAt: null, ...overrides,
  };
};
const query = (overrides = {}) => ({ ...DEFAULT_ORDER_QUERY, ...overrides });
const codes = rows => rows.map(item => item.code);

test("orders: the fulfilment badge follows the order's status, and crafting is still unfulfilled", () => {
  assert.deepEqual(["Pending", "Processing", "Crafting", "Shipped", "Delivered", "Cancelled"].map(fulfilmentOf), ["unfulfilled", "unfulfilled", "crafting", "fulfilled", "delivered", "cancelled"]);
  assert.deepEqual(["Pending", "Processing", "Crafting", "Shipped", "Delivered", "Cancelled"].map(isUnfulfilled), [true, true, true, false, false, false]);
  assert.equal(fulfilmentLabel("Crafting"), "In crafting");
  assert.equal(fulfilmentLabel("Shipped"), "Fulfilled");
  assert.equal(paymentLabel("Pending"), "Payment pending");
  assert.equal(paymentLabel("Paid"), "Paid");
});

test("orders: a stage's time is its last timeline entry, and a comment is never a stage", () => {
  const timeline = [
    { stage: "Order created", at: "2026-12-01T10:00:00.000Z" },
    { stage: "Shipped", at: "2026-12-02T10:00:00.000Z" },
    { stage: "Shipped", at: "2026-12-03T10:00:00.000Z", comment: true, by: "a@b.c" },
    { stage: "Shipped", at: "2026-12-04T10:00:00.000Z" },
  ];
  assert.equal(stageAt({ timeline }, "Shipped"), "2026-12-04T10:00:00.000Z");
  assert.equal(stageAt({ timeline }, "Delivered"), null);
  assert.equal(stageAt({ timeline: [{ stage: "Shipped", at: "2026-12-03T10:00:00.000Z", comment: true }] }, "Shipped"), null);
  assert.equal(stageAt({}, "Shipped"), null);
});

test("orders: each view holds the right orders", () => {
  const open = row();
  const crafting = row({ status: "Crafting", paymentStatus: "Pending" });
  const shipped = row({ status: "Shipped" });
  const unpaidShipped = row({ status: "Shipped", paymentStatus: "Pending" });
  const cancelled = row({ status: "Cancelled", paymentStatus: "Pending" });
  const archived = row({ archived: true, paymentStatus: "Pending" });
  const rows = [open, crafting, shipped, unpaidShipped, cancelled, archived];
  const inView = view => codes(rows.filter(item => inOrderView(item, view)));
  assert.deepEqual(inView("all"), codes(rows));
  assert.deepEqual(inView("unfulfilled"), codes([open, crafting]));
  assert.deepEqual(inView("unpaid"), codes([crafting, unpaidShipped]), "a cancelled or archived order is not waiting for payment");
  assert.deepEqual(inView("open"), codes([open, crafting, shipped, unpaidShipped]));
  assert.deepEqual(inView("archived"), codes([archived]));
  assert.deepEqual(orderViewCounts(rows, query()), { all: 6, unfulfilled: 2, unpaid: 2, open: 4, archived: 1 });
  assert.equal(inOrderView(row({ status: "Delivered", paymentStatus: "Refunded" }), "unpaid"), false, "a refunded order is not waiting for payment");
  assert.deepEqual(ORDER_VIEWS.map(view => view.id), ["all", "unfulfilled", "unpaid", "open", "archived"]);
});

test("orders: the list's state is read from the address and written back without its defaults", () => {
  assert.deepEqual(readOrderQuery({}), DEFAULT_ORDER_QUERY);
  assert.equal(orderQueryString(DEFAULT_ORDER_QUERY), "");
  const state = readOrderQuery({ view: "unfulfilled", q: " priya ", payment: "Pending", fulfilment: "crafting", tag: " gift ", sort: "total-desc", page: "3" });
  assert.deepEqual(state, { view: "unfulfilled", q: " priya ", payment: "Pending", fulfilment: "crafting", tag: "gift", sort: "total-desc", page: 3 });
  assert.equal(orderQueryString(state), "?view=unfulfilled&q=priya&payment=Pending&fulfilment=crafting&tag=gift&sort=total-desc&page=3");
  assert.deepEqual(readOrderQuery(Object.fromEntries(new URLSearchParams(orderQueryString(state)))), { ...state, q: "priya" });
  assert.deepEqual(readOrderQuery({ view: "nope", payment: "paid", fulfilment: "Shipped", sort: "x", page: "0" }), DEFAULT_ORDER_QUERY, "unknown values fall back to the defaults");
  assert.deepEqual(readOrderQuery({ view: ["archived", "open"], page: "2.5" }), { ...DEFAULT_ORDER_QUERY, view: "archived" });
  assert.equal(readOrderQuery({ q: "x".repeat(500) }).q.length, 200);
});

test("orders: search and filters leave the matching rows, and the views count what is left", () => {
  const a = row({ code: "GM-2026-0101", customerName: "Priya Shah", customerEmail: "priya@example.com", tags: ["Gift", "rush"] });
  const b = row({ code: "GM-2026-0102", customerName: "Arjun Mehta", customerEmail: "arjun@example.com", status: "Shipped", trackingCode: "1Z999AA10123456784", paymentStatus: "Pending" });
  const c = row({ code: "GM-2026-0103", customerName: "Priya Nair", customerEmail: "pn@example.com", status: "Crafting", archived: true });
  const rows = [a, b, c];
  assert.deepEqual(codes(filterOrders(rows, query({ q: "priya" }))).sort(), [a.code, c.code]);
  assert.deepEqual(codes(filterOrders(rows, query({ q: "PRIYA shah" }))), [a.code], "every word must match, in any case");
  assert.deepEqual(codes(filterOrders(rows, query({ q: "0102" }))), [b.code]);
  assert.deepEqual(codes(filterOrders(rows, query({ q: "1z999" }))), [b.code], "the tracking number is searched");
  assert.deepEqual(codes(filterOrders(rows, query({ q: "arjun@" }))), [b.code]);
  assert.deepEqual(codes(filterOrders(rows, query({ q: "rush" }))), [a.code], "tags are searched");
  assert.deepEqual(codes(filterOrders(rows, query({ payment: "Pending" }))), [b.code]);
  assert.deepEqual(codes(filterOrders(rows, query({ fulfilment: "crafting" }))), [c.code]);
  assert.deepEqual(codes(filterOrders(rows, query({ tag: "gift" }))), [a.code], "a tag matches whatever its case");
  assert.deepEqual(codes(filterOrders(rows, query({ tag: "gif" }))), [], "a tag filter is the whole tag");
  assert.deepEqual(orderViewCounts(rows, query({ q: "priya" })), { all: 2, unfulfilled: 1, unpaid: 0, open: 1, archived: 1 });
  assert.deepEqual(codes(filterOrders(rows, query({ q: "priya", view: "archived" }))), [c.code]);
  assert.deepEqual(orderTags(rows), ["Gift", "rush"]);
  assert.deepEqual(orderTags([{ tags: ["rush", "Gift"] }, { tags: ["RUSH", "vip"] }]), ["Gift", "rush", "vip"], "one tag per spelling, A to Z");
});

test("orders: every sort, with ties going to the newer order", () => {
  const old = row({ code: "A", createdAt: daysAgo(5), totalUsd: 500, customerName: "Zara" });
  const mid = row({ code: "B", createdAt: daysAgo(3), totalUsd: 900, customerName: "arjun" });
  const recent = row({ code: "C", createdAt: daysAgo(1), totalUsd: 500, customerName: "Meera" });
  const rows = [mid, old, recent];
  const sorted = sort => codes(filterOrders(rows, query({ sort })));
  assert.deepEqual(sorted("newest"), ["C", "B", "A"]);
  assert.deepEqual(sorted("oldest"), ["A", "B", "C"]);
  assert.deepEqual(sorted("total-desc"), ["B", "C", "A"], "equal totals: the newer order first");
  assert.deepEqual(sorted("total-asc"), ["C", "A", "B"]);
  assert.deepEqual(sorted("customer-asc"), ["B", "C", "A"], "names are compared without their case");
  assert.deepEqual(sorted("customer-desc"), ["A", "C", "B"]);
  assert.deepEqual(codes(rows), ["B", "A", "C"], "the list it was given is not reordered");
});

test("orders: the numbers above the table count the chosen period and the one before it", () => {
  const rows = [
    row({ createdAt: daysAgo(1), items: 2, totalUsd: 1000.5 }),
    row({ createdAt: daysAgo(2), status: "Shipped", shippedAt: new Date(NOW - 2 * DAY + 6 * 3_600_000).toISOString(), items: 1, totalUsd: 400 }),
    row({ createdAt: daysAgo(3), status: "Delivered", shippedAt: new Date(NOW - 3 * DAY + 18 * 3_600_000).toISOString(), items: 3, totalUsd: 600 }),
    row({ createdAt: daysAgo(4), status: "Cancelled", items: 5, totalUsd: 9999 }),
    row({ createdAt: daysAgo(7), items: 1, totalUsd: 100 }),
    row({ createdAt: new Date(NOW - 7 * DAY - 1).toISOString(), items: 4, totalUsd: 50 }),
    row({ createdAt: daysAgo(10), status: "Shipped", shippedAt: new Date(NOW - 10 * DAY + 48 * 3_600_000).toISOString(), items: 1, totalUsd: 70 }),
    row({ createdAt: daysAgo(14), items: 9, totalUsd: 1 }),
    row({ createdAt: new Date(NOW + 1000).toISOString(), items: 50, totalUsd: 5 }),
  ];
  const stats = orderStats(rows, NOW, 7);
  assert.equal(stats.orders, 4, "placed in the last 7 days, cancelled ones included; exactly 7 days ago is outside");
  assert.equal(stats.cancelled, 1);
  assert.equal(stats.items, 6, "the cancelled order's pieces are not counted");
  assert.equal(stats.salesCents, 200050);
  assert.equal(stats.fulfilled, 2, "delivered orders have shipped too");
  assert.equal(stats.delivered, 1);
  assert.equal(stats.fulfilHours, 12, "the average of 6 and 18 hours");
  assert.deepEqual({ orders: stats.previous.orders, items: stats.previous.items, fulfilled: stats.previous.fulfilled, fulfilHours: stats.previous.fulfilHours }, { orders: 3, items: 6, fulfilled: 1, fulfilHours: 48 }, "the 7 days before: 7 days ago is inside, 14 days ago outside");
  assert.equal(orderStats([], NOW, 30).fulfilHours, null);
  assert.equal(orderStats([row({ status: "Shipped", shippedAt: daysAgo(9) })], NOW, 7).fulfilHours, null, "a shipping time before the order is not used");
});

test("orders: change against the period before, and the time to fulfil in words", () => {
  assert.equal(changePercent(12, 10), 20);
  assert.equal(changePercent(5, 10), -50);
  assert.equal(changePercent(10, 10), 0);
  assert.equal(changePercent(4, 0), null, "nothing to compare with");
  assert.equal(changePercent(NaN, 3), null);
  assert.equal(durationText(null), "—");
  assert.equal(durationText(0.2), "Under 1 hour");
  assert.equal(durationText(1), "1 hour");
  assert.equal(durationText(23.4), "23 hours");
  assert.equal(durationText(24), "1 day");
  assert.equal(durationText(30), "1 day 6 hours");
  assert.equal(durationText(49), "2 days 1 hour");
  assert.equal(durationText(24 * 9 + 5), "9 days");
});

test("orders: tracking is optional, tidy, and its link is a web address", () => {
  assert.deepEqual(readTracking({}), { values: { carrier: "", trackingCode: "", trackingUrl: "" } });
  assert.deepEqual(readTracking(undefined), { values: { carrier: "", trackingCode: "", trackingUrl: "" } });
  assert.deepEqual(readTracking({ carrier: " FedEx ", trackingCode: " 7712  3456 7890 " }), { values: { carrier: "FedEx", trackingCode: "7712 3456 7890", trackingUrl: "https://www.fedex.com/fedextrack/?trknbr=7712%203456%207890" } });
  assert.deepEqual(readTracking({ carrier: "Blue Dart", trackingCode: "BD123" }).values.trackingUrl, "", "no link is made up for a carrier whose page is not known");
  assert.equal(readTracking({ carrier: "FedEx", trackingCode: "77", trackingUrl: " https://example.com/t/77 " }).values.trackingUrl, "https://example.com/t/77", "a typed link is kept");
  assert.equal(readTracking({ carrier: "FedEx" }).values.trackingUrl, "", "no number, no link");
  assert.match(readTracking({ trackingCode: "AB<1>" }).error, /letters, digits, spaces and hyphens/);
  assert.match(readTracking({ trackingCode: "-AB1" }).error, /letters, digits/);
  assert.ok("values" in readTracking({ trackingCode: "A".repeat(TRACKING_MAX) }));
  assert.match(readTracking({ trackingCode: "A".repeat(TRACKING_MAX + 1) }).error, /up to 60/);
  assert.match(readTracking({ carrier: "x".repeat(41) }).error, /up to 40/);
  assert.match(readTracking({ carrier: "<b>" }).error, /cannot contain/);
  for (const bad of ["javascript:alert(1)", "ftp://carrier.example/1", "carrier.example/track", "https://localhost"]) assert.match(readTracking({ trackingUrl: bad }).error, /starts with https/, bad);
  assert.match(readTracking({ trackingUrl: `https://a.example/${"x".repeat(300)}` }).error, /up to 300/);
  assert.match(readTracking({ carrier: 5 }).error, /must be text/);
  assert.equal(trackingLink("UPS", "1Z 9"), "https://www.ups.com/track?tracknum=1Z%209");
  assert.equal(trackingLink("Nobody", "1"), "");
  assert.ok(CARRIERS.every(carrier => !carrier.link || carrier.link("X1").startsWith("https://")));
});

test("orders: tags, notes, comments and bulk choices are checked", () => {
  assert.deepEqual(readTags([" gift ", "Rush", "GIFT", "", "  "]), { values: ["gift", "Rush"] });
  assert.deepEqual(readTags([]), { values: [] });
  assert.match(readTags("gift").error, /list/);
  assert.match(readTags(["ok", 4]).error, /list/);
  assert.match(readTags(["a,b"]).error, /comma/);
  assert.match(readTags(["<i>"]).error, /comma, < or >/);
  assert.ok("values" in readTags(["t".repeat(TAG_MAX)]));
  assert.match(readTags(["t".repeat(TAG_MAX + 1)]).error, /up to 40/);
  assert.equal(readTags(Array.from({ length: TAGS_MAX }, (_, index) => `tag ${index}`)).values.length, TAGS_MAX);
  assert.match(readTags(Array.from({ length: TAGS_MAX + 1 }, (_, index) => `tag ${index}`)).error, /up to 20 tags/);
  assert.deepEqual(mergeTags(["Gift", "vip"], ["gift", "rush"]), { values: ["Gift", "vip", "rush"] }, "the first spelling stays");
  assert.match(mergeTags(Array.from({ length: TAGS_MAX }, (_, index) => `tag ${index}`), ["one more"]).error, /up to 20 tags/);

  assert.deepEqual(readNote("  Call first.\r\nRing size 6.  "), { values: "Call first.\nRing size 6." });
  assert.deepEqual(readNote(""), { values: "" });
  assert.match(readNote(7).error, /must be text/);
  assert.ok("values" in readNote("n".repeat(NOTE_MAX)));
  assert.match(readNote("n".repeat(NOTE_MAX + 1)).error, /up to 2,000/);

  assert.deepEqual(readComment(" Called the client. "), { values: "Called the client." });
  assert.match(readComment("   ").error, /Write a comment/);
  assert.match(readComment(null).error, /Write a comment/);
  assert.ok("values" in readComment("c".repeat(COMMENT_MAX)));
  assert.match(readComment("c".repeat(COMMENT_MAX + 1)).error, /up to 1,000/);

  assert.deepEqual(readOrderIds(["a", "b", "a"]), { values: ["a", "b"] });
  for (const bad of [[], "a", [""], [1], null]) assert.match(readOrderIds(bad).error, /at least one order/);
  assert.equal(readOrderIds(Array.from({ length: BULK_MAX }, (_, index) => `o${index}`)).values.length, BULK_MAX);
  assert.match(readOrderIds(Array.from({ length: BULK_MAX + 1 }, (_, index) => `o${index}`)).error, /Up to 500/);
});

test("orders: the columns the list offers", () => {
  assert.deepEqual(ORDER_COLUMNS.filter(column => column.shown).map(column => column.id), ["date", "customer", "total", "payment", "fulfilment", "items"]);
  assert.deepEqual(ORDER_COLUMNS.filter(column => !column.shown).map(column => column.id), ["tracking", "tags", "channel"]);
});

test("orders: the server checks every change, and no tracking number is made up", () => {
  const store = source("src/lib/order-store.ts");
  const route = source("src/app/api/admin/order-actions/route.ts");
  const repository = source("src/lib/admin-repository.ts");
  assert.doesNotMatch(repository + store, /trackingCode: [^,]*Math\.random|Math\.random\(\) \* 89999999/, "a shipped order keeps only the tracking that was typed");
  assert.match(store, /const typed = readTracking\(tracking\);\s*if \("error" in typed\) return refuse\(400, typed\.error\);\s*return change\(db, id, order => \{\s*if \(!isOpenOrder\(order\.status\)\) return refuse\(409,/, "tracking is checked, then the order's state, before anything is written");
  assert.match(store, /if \(order\.status === "Delivered"\) return refuse\(409,[^\n]*\n\s*if \(order\.status !== "Shipped"\) return refuse\(409,/, "only a shipped order can be marked as delivered");
  assert.match(store, /if \(order\.status !== "Shipped" && order\.status !== "Delivered"\) return refuse\(409,/, "tracking is edited only on an order that has shipped");
  for (const [name, check] of [["saveOrderNote", "readNote"], ["saveOrderTags", "readTags"], ["addOrderComment", "readComment"], ["setOrdersArchived", "readOrderIds"], ["addOrdersTags", "readOrderIds"]]) {
    const body = store.slice(store.indexOf(`export function ${name}(`));
    assert.ok(body.indexOf(`${check}(`) > 0 && body.indexOf(`${check}(`) < body.indexOf("db.transaction") + 400, `${name} reads its input with ${check}`);
  }
  assert.match(store, /comment: true \}\] \}\)\);/, "a comment is stored as a comment, never as a stage");
  const post = route.slice(route.indexOf("export async function POST"));
  assert.ok(post.indexOf('if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });') < post.indexOf("request.json()"), "signed-out requests are refused before the body is read");
  assert.match(repository, /if \(order\.status === "Cancelled" && order\.paymentStatus !== "Paid"\) throw new Error\(/, "a cancelled order is not marked as paid");
  assert.match(repository, /source: input\.admin \? "Draft order" : "Online Store", shipTo: \{ name: customerName, address: input\.customer\.address\.trim\(\)/, "a new order keeps where it came from and where it goes");
});

test("orders: the screens use the rules and show the customer's text as text", () => {
  const list = source("src/components/admin/orders/orders-list.tsx");
  const detail = source("src/components/admin/orders/order-detail.tsx");
  assert.match(list, /filterOrders\(rows, query\)/);
  assert.match(list, /orderViewCounts\(rows, query\)/);
  assert.match(list, /orderStats\(rows, now, days\)/);
  assert.match(list, /window\.history\.replaceState\(window\.history\.state, "", `\$\{window\.location\.pathname\}\$\{withDays\}`\)/, "the list's state is kept in the address");
  assert.doesNotMatch(list + detail, /dangerouslySetInnerHTML/, "notes, comments, tags and names are never written as HTML");
  assert.match(detail, /rel="noreferrer noopener"/, "the tracking link opens without handing over the admin page");
  assert.match(source("src/app/admin/orders/[id]/page.tsx"), /if \(!detail\) notFound\(\);/);
});

// ── Draft orders ──

const drafts = await import("../src/lib/draft-orders.ts");
const checkouts = await import("../src/lib/abandoned-checkouts.ts");
const line = (overrides = {}) => ({ productId: "p1", metal: "Platinum (950)", carat: "1.00ct", ringSize: "6", engraving: "", quantity: 1, ...overrides });
const draftValue = (overrides = {}) => ({ lines: [line()], customer: { name: "Priya Shah", email: "Priya@Example.com", phone: "", address: "" }, codes: [], note: "", tags: [], ...overrides });

test("drafts: what the editor sends is tidied, and a half-finished draft can be saved", () => {
  const read = drafts.readDraft(draftValue({ customer: { name: "  Priya   Shah ", email: " Priya@Example.COM ", phone: " +1 (512) 555-0142 ", address: " 12 Lane\r\nAustin " }, codes: [" save10 ", "SAVE10", ""], note: " Gift ", tags: ["vip", "VIP"] }));
  assert.deepEqual(read.values.customer, { name: "Priya Shah", email: "priya@example.com", phone: "+1 (512) 555-0142", address: "12 Lane\nAustin" });
  assert.deepEqual(read.values.codes, ["save10"], "a code typed twice in any case is kept once");
  assert.equal(read.values.note, "Gift");
  assert.deepEqual(read.values.tags, ["vip"]);
  assert.deepEqual(drafts.readDraft({ lines: [], customer: {} }).values, { lines: [], customer: { name: "", email: "", phone: "", address: "" }, codes: [], note: "", tags: [] }, "an empty draft is fine");
});

test("drafts: refusals", () => {
  const refused = value => drafts.readDraft(value).error ?? "";
  assert.match(refused(null), /could not be read/);
  assert.match(refused({ lines: "x" }), /products could not be read/);
  assert.match(refused(draftValue({ lines: Array.from({ length: drafts.DRAFT_LINES_MAX + 1 }, () => line()) })), /up to 20 lines/);
  assert.ok("values" in drafts.readDraft(draftValue({ lines: Array.from({ length: drafts.DRAFT_LINES_MAX }, () => line()) })));
  assert.match(refused(draftValue({ lines: [line({ productId: "" })] })), /Choose a product/);
  for (const quantity of [0, 10, 1.5, "two", -1]) assert.match(refused(draftValue({ lines: [line({ quantity })] })), /1 to 9/, String(quantity));
  assert.ok("values" in drafts.readDraft(draftValue({ lines: [line({ quantity: 9 })] })));
  assert.match(refused(draftValue({ lines: [line({ engraving: "x".repeat(81) })] })), /too long/);
  assert.match(refused(draftValue({ customer: { email: "priya@" } })), /like name@example.com/);
  assert.match(refused(draftValue({ customer: { email: "a@b.c" } })), /like name@example.com/);
  assert.match(refused(draftValue({ customer: { phone: "call me" } })), /digits/);
  assert.match(refused(draftValue({ customer: { phone: "12345" } })), /digits/, "fewer than 6 digits");
  assert.match(refused(draftValue({ customer: { name: "<b>Priya</b>" } })), /cannot contain/);
  assert.match(refused(draftValue({ customer: { name: "n".repeat(121) } })), /up to 120/);
  assert.match(refused(draftValue({ customer: { address: "a".repeat(501) } })), /up to 500/);
  assert.match(refused(draftValue({ codes: "SAVE" })), /codes could not be read/);
  assert.match(refused(draftValue({ codes: ["A", "B", "C", "D", "E", "F"] })), /up to 5 discount codes/);
  assert.match(refused(draftValue({ codes: ["x".repeat(41)] })), /up to 40/);
  assert.match(refused(draftValue({ note: "n".repeat(2001) })), /up to 2,000/);
  assert.match(refused(draftValue({ tags: ["a,b"] })), /comma/);
});

test("drafts: what an order needs, the next number, and the list", () => {
  assert.equal(drafts.draftProblem({ lines: [], customer: { email: "a@b.co" } }), "Add at least one product.");
  assert.equal(drafts.draftProblem({ lines: [line()], customer: { email: "" } }), "Add the customer's email address.");
  assert.equal(drafts.draftProblem({ lines: [line()], customer: { email: "a@b.co" } }), null);
  assert.equal(drafts.nextDraftCode([]), "D1");
  assert.equal(drafts.nextDraftCode(["D1", "D9", "D10", "X40"]), "D11");
  assert.equal(drafts.draftPieces({ lines: [line({ quantity: 2 }), line({ quantity: 3 })] }), 5);
  const row = (code, status, editedAt, customerName = "", customerEmail = "", orderCode = "") => ({ id: code, code, status, customerName, customerEmail, items: 1, editedAt, orderId: orderCode ? "o" : "", orderCode, totalUsd: 10 });
  const rows = [row("D1", "completed", "2026-12-01T00:00:00Z", "Priya", "p@x.co", "GM-2026-0070"), row("D2", "open", "2026-12-03T00:00:00Z", "Arjun"), row("D3", "open", "2026-12-02T00:00:00Z")];
  assert.deepEqual(drafts.filterDrafts(rows, "open", "").map(item => item.code), ["D2", "D3"], "open drafts, the one changed last first");
  assert.deepEqual(drafts.filterDrafts(rows, "all", "").map(item => item.code), ["D2", "D3", "D1"]);
  assert.deepEqual(drafts.filterDrafts(rows, "all", "0070").map(item => item.code), ["D1"], "the order's number is searched");
  assert.deepEqual(drafts.filterDrafts(rows, "completed", "arjun"), []);
  assert.deepEqual(drafts.draftViewCounts(rows), { open: 2, completed: 1, all: 3 });
});

test("drafts: the server makes the order through checkout's own code, with the draft, in one transaction", () => {
  const admin = source("src/lib/draft-order-admin.ts");
  const store = source("src/lib/draft-order-store.ts");
  const repository = source("src/lib/admin-repository.ts");
  const complete = admin.slice(admin.indexOf("export function completeDraftOrder("));
  assert.match(complete, /return adminRepository\.orders\(db => db\.transaction\(\(\): CompleteAnswer => \{/);
  assert.ok(complete.indexOf("if (draft.status !== \"open\")") < complete.indexOf("createStorefrontOrder("), "a completed draft cannot make a second order");
  assert.ok(complete.indexOf("if (seenEditedAt !== draft.editedAt)") < complete.indexOf("createStorefrontOrder("), "a draft changed in another tab is not ordered");
  assert.ok(complete.indexOf("const problem = draftProblem(draft);") < complete.indexOf("createStorefrontOrder("));
  assert.ok(complete.indexOf("createStorefrontOrder(") < complete.indexOf("completeDraft(db, draft, placed.order);"), "the draft is marked only once its order exists");
  assert.match(complete, /if \(typeof paid !== "boolean"\) return/);
  assert.match(repository, /const paymentCaptured = input\.admin \? input\.admin\.paid : settings\.paymentEnabled;/, "a draft is paid only when the admin says so");
  assert.match(repository, /changeStock\(db, \{ event: "Order placed", actor: placedBy \?\? CHECKOUT_ACTOR/, "the stock history names who made the order");
  for (const name of ["updateDraft", "deleteDraft"]) assert.match(store.slice(store.indexOf(`export function ${name}(`)), /if \(stored\.status !== "open"\) return \{ status: 409/, `${name} leaves a completed draft alone`);
  assert.match(store, /if \(seenEditedAt !== stored\.editedAt\) return \{ status: 409, error: STALE_DRAFT/);
  assert.doesNotMatch(source("src/app/api/admin/[resource]/route.ts"), /draftOrders/, "the generic route cannot write drafts");
});

// ── Abandoned checkouts ──

test("abandoned checkouts: a checkout's state follows its last step and its order", () => {
  const at = "2026-12-11T10:00:00.000Z";
  const t = Date.parse(at);
  assert.equal(checkouts.checkoutState({ updatedAt: at }, t + checkouts.ABANDONED_AFTER_MS - 1), "in-progress");
  assert.equal(checkouts.checkoutState({ updatedAt: at }, t + checkouts.ABANDONED_AFTER_MS), "abandoned", "an hour after the last step");
  assert.equal(checkouts.checkoutState({ updatedAt: at, orderId: "o1" }, t + 9e9), "completed");
  assert.equal(checkouts.checkoutState({ updatedAt: at, orderId: "o1", recoveryOpenedAt: at }, t), "recovered", "placed after the recovery link was opened");
  assert.equal(checkouts.checkoutState({ updatedAt: at, recoveryOpenedAt: at }, t + 9e9), "abandoned", "opening the link alone recovers nothing");
  const row = (id, state, updatedAt, name = "", email = `${id}@x.co`) => ({ id, state, updatedAt, name, email, subtotal: 1, items: 1 });
  const rows = [row("a", "abandoned", "2026-12-01T00:00:00Z", "Priya"), row("b", "in-progress", "2026-12-05T00:00:00Z"), row("c", "recovered", "2026-12-03T00:00:00Z"), row("d", "abandoned", "2026-12-04T00:00:00Z"), row("e", "completed", "2026-12-02T00:00:00Z")];
  assert.deepEqual(checkouts.filterCheckouts(rows, "abandoned", "").map(item => item.id), ["d", "a"]);
  assert.deepEqual(checkouts.filterCheckouts(rows, "recovered", "").map(item => item.id), ["c"]);
  assert.deepEqual(checkouts.filterCheckouts(rows, "all", "").map(item => item.id), ["b", "d", "c", "e", "a"]);
  assert.deepEqual(checkouts.filterCheckouts(rows, "all", "priya").map(item => item.id), ["a"]);
  assert.deepEqual(checkouts.checkoutViewCounts(rows), { abandoned: 2, recovered: 1, all: 5 });
});

test("abandoned checkouts: nothing is kept without an email and a piece", () => {
  const read = checkouts.readProgress({ customer: { name: " Priya <b>Shah</b> ", email: " PRIYA@example.com ", address: " 12 Lane " }, items: [{ slug: "a" }, "junk", { slug: "b" }], codes: [" save10 ", "save10", "", 4] });
  assert.deepEqual({ ...read.values, items: read.values.items.length }, { name: "Priya bShah/b", email: "priya@example.com", address: "12 Lane", items: 2, codes: ["save10"] });
  assert.match(checkouts.readProgress({ customer: { email: "nope" }, items: [{ slug: "a" }] }).error, /email/);
  assert.match(checkouts.readProgress({ customer: { email: "a@b.co" }, items: [] }).error, /empty/);
  assert.match(checkouts.readProgress({ customer: { email: "a@b.co" }, items: ["x"] }).error, /empty/);
  assert.match(checkouts.readProgress(null).error, /could not be read/);
  assert.equal(checkouts.readProgress({ customer: { email: "a@b.co" }, items: Array.from({ length: 40 }, () => ({ slug: "a" })) }).values.items.length, checkouts.CHECKOUT_LINES_MAX);
});

test("abandoned checkouts: the recovery email names the pieces and carries the link", () => {
  const mail = checkouts.recoveryEmail({ name: "Priya Shah", lines: [{ name: "Aaria Ring", quantity: 1 }, { name: "Mira Hoops", quantity: 2 }] }, "https://shop.example/checkout/recover/abc", "GEMOIRE");
  assert.equal(mail.subject, "Your GEMOIRE bag is waiting");
  assert.match(mail.body, /^Hi Priya,/);
  assert.match(mail.body, /- Aaria Ring\n- Mira Hoops × 2/);
  assert.match(mail.body, /https:\/\/shop\.example\/checkout\/recover\/abc/);
  assert.match(checkouts.recoveryEmail({ name: "", lines: [] }, "x", "S").body, /^Hi there,/);
  const href = checkouts.mailtoLink("p+1@x.co", { subject: "A & B", body: "line 1\nline 2" });
  assert.equal(href, "mailto:p%2B1@x.co?subject=A%20%26%20B&body=line%201%0Aline%202");
});

test("abandoned checkouts: the browser holds an httpOnly id, the link a separate token, and an order completes the checkout", () => {
  const progress = source("src/app/api/checkout/progress/route.ts");
  const recover = source("src/app/api/checkout/recover/route.ts");
  const checkout = source("src/app/api/checkout/route.ts");
  const store = source("src/lib/abandoned-checkout-store.ts");
  assert.match(progress, /response\.cookies\.set\(CHECKOUT_COOKIE, record\.id, \{ httpOnly: true, sameSite: "lax"/);
  assert.match(progress, /const response = NextResponse\.json\(\{ ok: true \}\);/, "the answer says nothing about the record");
  assert.match(recover, /if \(!\/\^\[a-f0-9\]\{32\}\$\/\.test\(token\)\)/);
  const answer = recover.slice(recover.indexOf("NextResponse.json({ lines"), recover.indexOf("response.cookies.set"));
  assert.doesNotMatch(answer, /email|address|record\.name/, "the recovery answer carries no contact details");
  assert.match(recover, /if \(found\.orderId\) return NextResponse\.json\(\{ error: [^}]+\}, \{ status: 410 \}\);/);
  assert.match(checkout, /completeCheckout\(db, request\.cookies\.get\(CHECKOUT_COOKIE\)\?\.value, result\.order\)/);
  assert.match(checkout, /response\.cookies\.delete\(CHECKOUT_COOKIE\);/);
  assert.match(store, /token: base\?\.token \?\? crypto\.randomUUID\(\)\.replace\(\/-\/g, ""\)/);
  assert.match(store, /const base = existing && !existing\.orderId \? existing : undefined;/, "a checkout that became an order is never reused");
  assert.match(store, /index >= CHECKOUTS_MAX \|\| Date\.parse\(record\.updatedAt\) < cutoff/, "old checkouts are deleted");
});
