// The rules of Admin → SEO (src/lib/seo-rules.ts) and the places that use them.
// Run with: node --test tests/seo.test.mjs   (npm run test:domain runs it too)

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALT_LIMIT, DESCRIPTION_LIMIT, REDIRECT_IMPORT_MAX, ROBOTS_BLOCKED, ROBOTS_MAX, TITLE_LIMIT,
  altIsMissing, auditSeo, claimPathWrites, defaultRobots, movedPathWrites, parseRedirectCsv, readAlt, readAnalyticsId,
  readGoogleVerification, readListingText, readRobotsInput, robotsBlocksEverything, robotsText, suggestAlt,
} from "../src/lib/seo-rules.ts";
import { normalizeRedirect } from "../src/lib/redirect-rules.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = path => readFileSync(join(root, path), "utf8");
const page = (overrides = {}) => ({
  kind: "product", id: "p1", name: "Aaria Ring", path: "/products/aaria-ring", editHref: "/admin/products/aaria-ring#seo-title",
  title: "Round Lab Diamond Solitaire Ring in Platinum", description: "A round lab-grown diamond solitaire in platinum, made to order in two weeks and sent with its IGI certificate. Free resizing for a year.",
  alts: ["Aaria Ring in Platinum"], live: true, ...overrides,
});
const codes = row => row.issues.map(issue => issue.code);
const rule = (id, from, to, extra = {}) => ({ id, from, to, type: 301, hits: 0, active: true, ...extra });

test("SEO checklist: a complete page is green and each gap has its own colour", () => {
  const complete = auditSeo([page()]);
  assert.deepEqual(complete.rows[0].issues, []);
  assert.equal(complete.rows[0].status, "green");
  assert.deepEqual(complete.counts, { red: 0, yellow: 0, green: 1 });
  assert.equal(complete.score, 100);
  assert.equal(auditSeo([]).score, 100);

  // Red: nothing to show, or a photo without alt text.
  assert.deepEqual(codes(auditSeo([page({ title: "  " })]).rows[0]), ["title-missing"]);
  assert.equal(auditSeo([page({ title: "" })]).rows[0].status, "red");
  assert.deepEqual(codes(auditSeo([page({ description: "" })]).rows[0]), ["description-missing"]);
  const alts = auditSeo([page({ alts: ["", "Aaria Ring, view 2", "Placeholder product photography for Aaria"] })]).rows[0];
  assert.deepEqual(codes(alts), ["alt-missing"]);
  assert.equal(alts.issues[0].text, "2 of 3 photos have no alt text.");
  assert.equal(alts.status, "red");
  assert.equal(auditSeo([page({ alts: [""] })]).rows[0].issues[0].text, "1 of 1 photo has no alt text.");

  // Yellow: it works, and can be better.
  const long = auditSeo([page({ title: "x".repeat(TITLE_LIMIT + 1), description: "y".repeat(DESCRIPTION_LIMIT + 1) })]).rows[0];
  assert.deepEqual(codes(long), ["title-long", "description-long"]);
  assert.equal(long.status, "yellow");
  assert.deepEqual(codes(auditSeo([page({ title: "x".repeat(TITLE_LIMIT), description: "y".repeat(DESCRIPTION_LIMIT) })]).rows[0]), []);
  const short = auditSeo([page({ description: "y".repeat(69) })]).rows[0];
  assert.deepEqual(codes(short), ["description-short"]);
  assert.match(short.issues[0].text, /only 69 characters/);
  assert.deepEqual(codes(auditSeo([page({ description: "y".repeat(70) })]).rows[0]), []);
  // A product whose page title is only its name. Other kinds of page may be titled by their name.
  assert.deepEqual(codes(auditSeo([page({ title: " aaria  RING " })]).rows[0]), ["title-plain"]);
  assert.deepEqual(codes(auditSeo([page({ kind: "collection", title: "Aaria Ring" })]).rows[0]), []);
});

test("SEO checklist: pages that share a title or a description name each other, worst rows first", () => {
  const audit = auditSeo([
    page({ id: "c", name: "Zed", kind: "blog", path: "/blog/zed", title: "Zed story", description: "z".repeat(100) }),
    page({ id: "a", name: "Kavya", title: "Same Title", description: "Shared words. ".repeat(8) }),
    page({ id: "b", name: "Aaria", title: " same  title ", description: "Shared words. ".repeat(8) }),
    page({ id: "d", name: "Mira", title: "Same title", description: "m".repeat(100) }),
    page({ id: "h", name: "Home page", kind: "home", path: "/", title: "Gemoire", description: "h".repeat(69) }),
  ]);
  const row = id => audit.rows.find(item => item.id === id);
  assert.deepEqual(codes(row("a")), ["title-duplicate", "description-duplicate"]);
  assert.equal(row("a").issues[0].text, "Same page title as Aaria and 1 more.");
  assert.equal(row("a").issues[0].level, "red");
  assert.equal(row("a").issues[1].text, "Same meta description as Aaria.");
  assert.equal(row("a").issues[1].level, "yellow");
  assert.deepEqual(codes(row("d")), ["title-duplicate"]);
  assert.deepEqual(audit.counts, { red: 3, yellow: 1, green: 1 });
  assert.equal(audit.score, 20);
  // Red rows by name, then the yellow home page, then the green blog post.
  assert.deepEqual(audit.rows.map(item => item.id), ["b", "a", "d", "h", "c"]);
});

test("Alt text: what counts as missing, what the fill button writes, and what can be saved", () => {
  for (const missing of ["", "   ", undefined, null, 5, "Placeholder product photography for Aaria", "Hover placeholder for Aaria"]) assert.equal(altIsMissing(missing), true, String(missing));
  assert.equal(altIsMissing("Aaria ring in platinum"), false);

  const product = { name: "Aaria Classic Solitaire", shape: "Round", metal: ["Platinum", "18ct Yellow Gold"] };
  assert.equal(suggestAlt(product, 0), "Aaria Classic Solitaire, Round, in Platinum");
  assert.equal(suggestAlt(product, 1), "Aaria Classic Solitaire, Round, in Platinum, view 2");
  // The shape and the metal are not said twice.
  assert.equal(suggestAlt({ name: "Round Solitaire Ring", shape: "round", metal: ["Platinum"] }, 0), "Round Solitaire Ring in Platinum");
  assert.equal(suggestAlt({ name: "Platinum Band", shape: "", metal: ["Platinum"] }, 0), "Platinum Band");
  assert.equal(suggestAlt({ name: "Platinum Band", shape: "Oval", metal: ["Platinum"] }, 0), "Platinum Band, Oval");
  assert.equal(suggestAlt({ name: "1.20ct Oval Lab Diamond", shape: "Oval", metal: [] }, 2), "1.20ct Oval Lab Diamond, view 3");
  assert.equal(suggestAlt({ name: "n".repeat(200) }, 0).length, ALT_LIMIT);
  assert.equal(altIsMissing(suggestAlt(product, 0)), false);

  assert.deepEqual(readAlt("  Aaria   ring\n in platinum "), { alt: "Aaria ring in platinum" });
  assert.deepEqual(readAlt(""), { alt: "" });
  assert.deepEqual(readAlt("a".repeat(ALT_LIMIT)), { alt: "a".repeat(ALT_LIMIT) });
  assert.match(readAlt("a".repeat(ALT_LIMIT + 1)).error, /125 characters/);
  assert.match(readAlt(7).error, /must be text/);

  assert.deepEqual(readListingText(undefined, "Page title", 150), { text: "" });
  assert.deepEqual(readListingText("  A  title ", "Page title", 150), { text: "A title" });
  assert.match(readListingText("x".repeat(151), "Page title", 150).error, /Page title can have 150/);
  assert.match(readListingText(3, "Meta description", 500).error, /Meta description must be text/);
});

test("robots.txt: the site's own text, the admin's text, and the edits that are refused", () => {
  const sitemap = "https://gemoire.test/sitemap.xml";
  const own = defaultRobots(sitemap);
  for (const path of ["/admin", "/api", "/cart", "/checkout", "/account", "/search"]) {
    assert.ok(ROBOTS_BLOCKED.includes(path), path);
    assert.ok(own.split("\n").includes(`Disallow: ${path}`), path);
  }
  assert.ok(own.startsWith("User-agent: *\nAllow: /\n"));
  assert.ok(own.endsWith(`Sitemap: ${sitemap}`));
  assert.equal(robotsBlocksEverything(own), false);
  assert.deepEqual(readRobotsInput(own), { text: own });

  // What /robots.txt answers.
  assert.equal(robotsText(undefined, sitemap), `${own}\n`);
  assert.equal(robotsText("  ", sitemap), `${own}\n`);
  assert.equal(robotsText("User-agent: *\nDisallow: /cart", sitemap), `User-agent: *\nDisallow: /cart\n\nSitemap: ${sitemap}\n`);
  assert.equal(robotsText("User-agent: *\nDisallow: /cart\nsitemap: https://x.test/s.xml", sitemap), "User-agent: *\nDisallow: /cart\nsitemap: https://x.test/s.xml\n");

  // What the admin may save. "" goes back to the site's own text.
  assert.deepEqual(readRobotsInput("  \r\n "), { text: "" });
  assert.deepEqual(readRobotsInput("# ours\r\nUser-agent: *  \r\nDisallow: /cart # bag\r\nCrawl-delay: 5\r\n\r\nUser-agent: GPTBot\r\nDisallow: /\r\n"), { text: "# ours\nUser-agent: *\nDisallow: /cart # bag\nCrawl-delay: 5\n\nUser-agent: GPTBot\nDisallow: /" });
  assert.deepEqual(readRobotsInput("Sitemap: https://x.test/s.xml\nUser-agent: *\nDisallow:"), { text: "Sitemap: https://x.test/s.xml\nUser-agent: *\nDisallow:" });
  assert.match(readRobotsInput(4).error, /must be text/);
  assert.match(readRobotsInput(`User-agent: *\n${"#".repeat(ROBOTS_MAX)}`).error, /5,000 characters/);
  assert.match(readRobotsInput("User-agent: *\nNoindex: /cart").error, /cannot have the line "noindex: \/cart"/);
  assert.match(readRobotsInput("User-agent: *\njust words").error, /cannot have the line "just words"/);
  assert.match(readRobotsInput("Disallow: /cart").error, /needs a "User-agent:" line/);
  assert.match(readRobotsInput("Disallow: /cart\nUser-agent: *\nDisallow: /api").error, /needs a "User-agent:" line/);
  assert.match(readRobotsInput("User-agent: *\nDisallow: cart").error, /"cart" is not a path/);

  // Hiding the whole site from everyone is refused; hiding it from one crawler, or with an Allow beside it, is not.
  assert.match(readRobotsInput("User-agent: *\nDisallow: /").error, /hide the whole site/);
  assert.match(readRobotsInput("User-agent: Googlebot\nUser-agent: *\nDisallow: /cart\nDisallow: /").error, /hide the whole site/);
  assert.equal(robotsBlocksEverything("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart"), false);
  assert.equal(robotsBlocksEverything("User-agent: *\nDisallow: /\nAllow: /products"), false);
  assert.equal(robotsBlocksEverything("User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /"), true);
  assert.equal(robotsBlocksEverything("User-agent: *\nDisallow: /admin\n# Disallow: /"), false);
});

test("Redirect import: reads the file's lines and says what is wrong with the others", () => {
  const read = parseRedirectCsv("\uFEFFRedirect from,Redirect to,Type\r\n/old-ring,/products/aaria,301\r\n\"/old, ring\",\"/products/a\"\"b\",302\r\n\r\nhttps://old.example/rings/x?y=1;/collections/aaria\r\n//double//slash,/a//b\r\n");
  assert.deepEqual(read.errors, []);
  assert.deepEqual(read.rows, [
    { line: 2, from: "/old-ring", to: "/products/aaria", type: 301 },
    { line: 3, from: "/old, ring", to: "/products/a\"b", type: 302 },
    { line: 5, from: "/rings/x", to: "/collections/aaria", type: 301 },
    { line: 6, from: "/double/slash", to: "/a/b", type: 301 },
  ]);
  // No header row: the first line is a redirect.
  assert.deepEqual(parseRedirectCsv("/a\t/b").rows, [{ line: 1, from: "/a", to: "/b", type: 301 }]);

  const bad = parseRedirectCsv("/a,/b\nold-ring,/b\n/,/b\n/c\n/d,https://other.example/x\n/e,products/x\n/f,/g,307\n/a,/z");
  assert.deepEqual(bad.rows, [{ line: 1, from: "/a", to: "/b", type: 301 }]);
  assert.deepEqual(bad.errors.map(error => error.line), [2, 3, 4, 5, 6, 7, 8]);
  assert.match(bad.errors[0].error, /"old-ring" is not an old address/);
  assert.match(bad.errors[1].error, /is not an old address/);
  assert.equal(bad.errors[2].error, "The new address is missing.");
  assert.match(bad.errors[3].error, /must be a page of this site/);
  assert.match(bad.errors[4].error, /"products\/x" is not an address on this site/);
  assert.match(bad.errors[5].error, /"307" is not a redirect type/);
  assert.equal(bad.errors[6].error, "/a is already on line 1.");

  const many = parseRedirectCsv(Array.from({ length: REDIRECT_IMPORT_MAX + 3 }, (_, index) => `/old-${index},/new-${index}`).join("\n"));
  assert.equal(many.rows.length, REDIRECT_IMPORT_MAX);
  assert.equal(many.errors.length, 1);
  assert.equal(many.errors[0].line, REDIRECT_IMPORT_MAX + 1);
  assert.match(many.errors[0].error, /Only the first 500/);
  assert.deepEqual(parseRedirectCsv(""), { rows: [], errors: [] });
});

test("A page that moves or is deleted leaves a 301 behind, without chains or loops", () => {
  const created = movedPathWrites([], "/products/old", "/products/new", "redirect-1");
  assert.deepEqual(created, [rule("redirect-1", "/products/old", "/products/new")]);
  // Every written rule is one the Redirects list itself would accept.
  assert.deepEqual(normalizeRedirect(created[0], []), created[0]);
  assert.deepEqual(movedPathWrites([], "/products/a", "/products/a", "x"), []);
  assert.deepEqual(movedPathWrites([], "/", "/products/a", "x"), []);
  assert.deepEqual(movedPathWrites([], "products/a", "/products/b", "x"), []);

  // Moving on again: the first old address now points straight at the newest one.
  const second = movedPathWrites(created, "/products/new", "/products/newer", "redirect-2");
  assert.deepEqual(second, [rule("redirect-1", "/products/old", "/products/newer"), rule("redirect-2", "/products/new", "/products/newer")]);

  // Moving back: the redirect away from the address the page returns to is switched off, and the saved one is reused
  // with its hits.
  const back = movedPathWrites([rule("r1", "/products/a", "/products/b", { hits: 7 }), rule("r0", "/products/b", "/elsewhere", { active: false, type: 302, hits: 3 })], "/products/b", "/products/a", "unused");
  assert.deepEqual(back, [rule("r1", "/products/a", "/products/b", { hits: 7, active: false }), rule("r0", "/products/b", "/products/a", { hits: 3 })]);

  // A deleted page (claim = false) does not switch off a redirect that starts at the page it now points to…
  const kept = [rule("c1", "/collections/aaria", "/collections/rings")];
  assert.deepEqual(movedPathWrites(kept, "/products/gone", "/collections/aaria", "d1", false), [rule("d1", "/products/gone", "/collections/aaria")]);
  // …switches off one that pointed back at the deleted page…
  assert.deepEqual(movedPathWrites([rule("c1", "/collections/aaria", "/products/gone")], "/products/gone", "/collections/aaria", "d1", false), [rule("c1", "/collections/aaria", "/products/gone", { active: false }), rule("d1", "/products/gone", "/collections/aaria")]);
  // …and writes nothing when that would send the visitor round in a circle.
  assert.deepEqual(movedPathWrites([rule("c1", "/collections/aaria", "/x"), rule("c2", "/x", "/collections/aaria")], "/products/gone", "/collections/aaria", "d1", false), []);
  // The same circle with claim: the page lives at the new address, so the redirect away from it goes.
  assert.deepEqual(movedPathWrites([rule("c1", "/products/b", "/products/a")], "/products/a", "/products/b", "d1"), [rule("c1", "/products/b", "/products/a", { active: false }), rule("d1", "/products/a", "/products/b")]);

  assert.deepEqual(claimPathWrites([rule("r1", "/products/a", "/x"), rule("r2", "/products/a", "/y", { active: false }), rule("r3", "/products/b", "/products/a")], "/products/a"), [rule("r1", "/products/a", "/x", { active: false })]);
});

test("Google codes: the verification code is taken out of a pasted tag, and wrong codes are refused", () => {
  const code = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde";
  assert.deepEqual(readGoogleVerification(`<meta name="google-site-verification" content="${code}" />`), { code });
  assert.deepEqual(readGoogleVerification(`  ${code} `), { code });
  assert.deepEqual(readGoogleVerification(""), { code: "" });
  assert.deepEqual(readGoogleVerification(undefined), { code: "" });
  assert.match(readGoogleVerification("\"><script>alert(1)</script>").error, /not a Google verification code/);
  assert.match(readGoogleVerification("short").error, /not a Google verification code/);
  assert.match(readGoogleVerification(9).error, /must be text/);

  assert.deepEqual(readAnalyticsId(" g-ab12cd34ef "), { id: "G-AB12CD34EF" });
  assert.deepEqual(readAnalyticsId(""), { id: "" });
  assert.deepEqual(readAnalyticsId(null), { id: "" });
  assert.match(readAnalyticsId("UA-12345-1").error, /not a Google Analytics measurement ID/);
  assert.match(readAnalyticsId("G-');alert(1);//").error, /not a Google Analytics measurement ID/);
});

test("The storefront and the server use these rules", () => {
  // robots.txt is answered by a route that reads the saved text, and the old fixed file is gone.
  assert.equal(existsSync(join(root, "src/app/robots.ts")), false);
  const robots = source("src/app/robots.txt/route.ts");
  assert.match(robots, /robotsText\(adminRepository\.getSeoSite\(\)\.robotsTxt, siteUrl\("\/sitemap\.xml"\)\)/);

  // A product page and a blog post follow a saved redirect before answering 404.
  for (const file of ["src/app/products/[slug]/page.tsx", "src/app/blog/[slug]/page.tsx"]) {
    const text = source(file);
    assert.ok(text.indexOf("resolveRedirect(") > 0 && text.indexOf("resolveRedirect(") < text.lastIndexOf("notFound()"), file);
  }

  // The repository leaves the redirects when a product or a blog post moves or is deleted.
  const repository = source("src/lib/admin-repository.ts");
  assert.match(repository, /movedPathWrites\(/);
  assert.match(repository, /claimPathWrites\(/);

  // Pages carry Twitter card tags, and the home page says who the organisation is.
  const seo = source("src/lib/seo.ts");
  assert.match(seo, /twitter: \{ card: "summary_large_image"/);
  assert.match(seo, /"@type": "Organization"/);

  // The routes answer 401 before reading anything.
  for (const file of ["src/app/api/admin/seo-checklist/route.ts", "src/app/api/admin/image-alt/route.ts", "src/app/api/admin/redirect-import/route.ts"]) {
    const text = source(file);
    const guard = text.indexOf("status: 401");
    assert.ok(guard > 0, file);
    const body = text.indexOf("request.json()");
    if (body > 0) assert.ok(guard < body, file);
  }
});

test("Site-wide SEO save: only the sent fields are read, each in its stored form, and a bad one stops the save", async () => {
  const { readSeoSiteExtras } = await import("../src/lib/seo-rules.ts");
  assert.deepEqual(readSeoSiteExtras({ titleTemplate: "{page} · Gemoire" }), { values: {} });
  assert.deepEqual(readSeoSiteExtras({ robotsTxt: "User-agent: *  \r\nDisallow: /cart\r\n", gaMeasurementId: "g-ab12cd34ef", googleVerification: "content=\"AbCdEfGhIjKlMnOpQrStUvWxYz012345\"" }), { values: { robotsTxt: "User-agent: *\nDisallow: /cart", gaMeasurementId: "G-AB12CD34EF", googleVerification: "AbCdEfGhIjKlMnOpQrStUvWxYz012345" } });
  assert.deepEqual(readSeoSiteExtras({ robotsTxt: null, googleVerification: "", gaMeasurementId: "" }), { values: { robotsTxt: "", googleVerification: "", gaMeasurementId: "" } });
  assert.match(readSeoSiteExtras({ robotsTxt: "User-agent: *\nDisallow: /" }).error, /hide the whole site/);
  assert.match(readSeoSiteExtras({ gaMeasurementId: "UA-1" }).error, /measurement ID/);
  assert.match(readSeoSiteExtras({ googleVerification: "<script>" }).error, /verification code/);
  // The route checks before it stores.
  const route = source("src/app/api/admin/[resource]/route.ts");
  assert.ok(route.indexOf("readSeoSiteExtras(body.value)") > 0 && route.indexOf("readSeoSiteExtras(body.value)") < route.indexOf("adminRepository.updateSeoSite("));
});

test("The address the site gives search engines is never the placeholder on Vercel", () => {
  const config = source("next.config.ts");
  // NEXT_PUBLIC_SITE_URL when it is set, otherwise the production domain Vercel provides, written into the build.
  assert.match(config, /process\.env\.VERCEL_PROJECT_PRODUCTION_URL/);
  assert.match(config, /const siteOrigin = process\.env\.NEXT_PUBLIC_SITE_URL\?\.trim\(\) \|\| \(vercelDomain \? `https:\/\/\$\{vercelDomain\}` : ""\);/);
  assert.match(config, /env: \{ NEXT_PUBLIC_SITE_URL: siteOrigin \}/);
  assert.match(source("src/shared/site-config.ts"), /process\.env\.NEXT_PUBLIC_SITE_URL\?\.trim\(\) \|\| "https:\/\/gemoirejewels\.example"/);
});

test("SEO checklist and listing fields: the order within one colour, and a text of exactly the limit", () => {
  // Rows of the same colour: the home page, then products, collections and blog stories, each by name.
  const audit = auditSeo([
    page({ id: "b", kind: "blog", name: "A story", title: "" }),
    page({ id: "c", kind: "collection", name: "A collection", title: "" }),
    page({ id: "p2", kind: "product", name: "Zed", title: "" }),
    page({ id: "p1", kind: "product", name: "Able", title: "" }),
    page({ id: "h", kind: "home", name: "Home page", title: "" }),
  ]);
  assert.deepEqual(audit.rows.map(row => row.id), ["h", "p1", "p2", "c", "b"]);
  assert.deepEqual(readListingText("x".repeat(150), "Page title", 150), { text: "x".repeat(150) });
});
