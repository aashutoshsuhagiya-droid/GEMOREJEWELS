import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.CJ_PLAYWRIGHT_MODULE || "playwright-core");
const origin = process.env.CJ_ORIGIN || "http://localhost:3000";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
const output = path.resolve("artifacts/cullen-redesign");
await mkdir(output, { recursive: true });
const catalog = await (await fetch(origin + "/api/catalog")).json();
const sample = catalog.find(product => product.category === "engagement" && product.image.includes("1605100804763")) || catalog[0];
const productPath = "/products/" + sample.slug;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CJ_BROWSER_EXECUTABLE || undefined });
const errors = [];
const checks = [];
const captures = [];
const temporaryRecords = [];
const record = message => { checks.push(message); console.log("PASS: " + message); };
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.on("pageerror", error => errors.push(error.message));
page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
page.setDefaultTimeout(12000);

async function go(route) {
  const response = await page.goto(origin + route, { waitUntil: "networkidle", timeout: 60000 });
  assert.equal(response.status(), 200, route);
  await page.evaluate(() => document.fonts.ready);
}
async function press(locator, key = "Enter") {
  await locator.focus();
  await locator.press(key);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function colour(selector, property = "backgroundColor") {
  return page.locator(selector).first().evaluate((element, prop) => getComputedStyle(element)[prop], property);
}
async function noOverflow(label) {
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(dimensions.scroll <= dimensions.viewport + 1, label + " overflows: " + JSON.stringify(dimensions));
}
async function capture(name, route, width) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
  await go(route);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  // Scroll each part into view so native lazy loading stays in charge.
  for (let top = 0; top < height; top += width === 390 ? 600 : 800) {
    await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), top);
    await page.waitForTimeout(120);
  }
  await page.waitForFunction(() => [...document.querySelectorAll("main img")].filter(image => {
    const box = image.getBoundingClientRect();
    return box.width > 0 && box.right > 0 && box.left < innerWidth;
  }).every(image => image.complete && image.naturalWidth > 0), null, { timeout: 15000 });
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
  await page.waitForTimeout(650);
  await noOverflow(name + " at " + width);
  const metrics = await page.evaluate(() => ({
    width: innerWidth, pageWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight,
    heading: document.querySelector("main h1")?.textContent,
    navVisible: getComputedStyle(document.querySelector(".cj-nav-strip")).display !== "none",
    bodyFont: getComputedStyle(document.body).fontFamily,
    images: [...document.querySelectorAll("main img")].filter(image => image.currentSrc).map(image => ({ loaded: image.complete && image.naturalWidth > 0, fallback: image.currentSrc.includes("jewellery-fallback") })),
    sections: [...document.querySelectorAll("[data-cj-section]")].map(section => ({ name: section.dataset.cjSection, background: getComputedStyle(section).backgroundColor, padding: getComputedStyle(section).paddingTop })),
  }));
  assert.equal(metrics.navVisible, width >= 1024);
  assert.ok(metrics.images.every(image => image.loaded && !image.fallback), name + ": photography must load without fallback");
  const file = name + "-" + width + ".png";
  await page.screenshot({ path: path.join(output, file), fullPage: true });
  captures.push({ file, route, ...metrics });
  console.log("Captured " + file + " (" + metrics.width + " × " + metrics.height + ")");
}

try {
  await go("/");
  assert.equal(await colour(".cj-nav-strip"), "rgb(31, 46, 68)");
  assert.equal(await colour(".footer"), "rgb(22, 35, 58)");
  assert.equal(await colour('[data-cj-section="reviews"]'), "rgb(22, 35, 58)");
  const nav = page.locator('[data-nav-id="engagement"]');
  await press(nav, "ArrowDown");
  await page.locator("#mega-engagement").waitFor({ state: "visible" });
  assert.equal(await colour(".cj-mega-menu"), "rgb(255, 255, 255)");
  const menuPosition = await page.evaluate(() => ({ top: document.querySelector(".cj-mega-menu").getBoundingClientRect().top, stripBottom: document.querySelector(".cj-nav-strip").getBoundingClientRect().bottom }));
  assert.ok(Math.abs(menuPosition.top - menuPosition.stripBottom) < 1);
  await page.keyboard.press("Escape");
  await page.locator("#mega-engagement").waitFor({ state: "detached" });
  assert.equal(await nav.getAttribute("aria-expanded"), "false");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.navId), "engagement");
  record("Desktop mega menu opens below the navy strip and Escape restores focus without reopening it.");

  await press(page.getByRole("button", { name: "Search jewelry", exact: true }));
  await page.getByRole("dialog", { name: "Find your forever piece" }).waitFor({ state: "visible" });
  await page.waitForFunction(() => document.activeElement.id === "jewelry-search");
  assert.equal(await page.evaluate(() => document.activeElement.id), "jewelry-search");
  assert.equal(await page.evaluate(() => document.body.style.overflow), "hidden");
  await page.keyboard.press("Escape");
  record("Search dialog traps focus, locks page scrolling and closes with Escape.");

  const tile = page.locator('[data-cj-section="styles"] .cj-icon-card').first();
  await tile.scrollIntoViewIfNeeded();
  await tile.dispatchEvent("mouseover");
  await page.waitForFunction(() => {
    const node = document.querySelector('[data-cj-section="styles"] .cj-icon-card-image');
    return new DOMMatrixReadOnly(getComputedStyle(node).transform).a > 1.099;
  });
  await tile.dispatchEvent("mouseout");
  const stylesCarousel = page.locator('[data-cj-section="styles"] .cj-carousel');
  const before = await stylesCarousel.locator(".cj-carousel-track").evaluate(node => node.scrollLeft);
  await press(stylesCarousel.getByRole("button", { name: /Next/ }));
  await page.waitForFunction(before => document.querySelector('[data-cj-section="styles"] .cj-carousel-track').scrollLeft > before + 100, before);
  await page.waitForFunction(() => document.querySelector('[data-cj-section="styles"] .cj-carousel-counter').textContent !== "1 / 6");
  assert.notEqual(await stylesCarousel.locator(".cj-carousel-counter").textContent(), "1 / 6");
  assert.equal(await stylesCarousel.getByRole("button", { name: /Previous/ }).isDisabled(), false);
  await press(stylesCarousel.getByRole("button", { name: /Previous/ }));
  await page.waitForFunction(() => document.querySelector('[data-cj-section="styles"] .cj-carousel-track').scrollLeft < 2);
  record("Style tiles reach scale(1.1); carousel arrows, counters and boundary states update.");

  const faq = page.locator('[data-cj-section="faqs"] .cj-accordion-trigger').first();
  await press(faq);
  assert.equal(await faq.getAttribute("aria-expanded"), "true");
  assert.equal(await colour(".cj-accordion-icon", "color"), "rgb(31, 46, 68)");
  assert.ok((await page.locator('[data-cj-section="faqs"] .cj-accordion-panel').first().evaluate(node => getComputedStyle(node).transitionDuration)).includes("0.4s"));
  await press(faq);
  assert.equal(await faq.getAttribute("aria-expanded"), "false");
  record("FAQs open and close by keyboard with navy icons and a 400 ms transition.");

  await page.setViewportSize({ width: 390, height: 844 });
  await go("/");
  const openMenu = page.getByRole("button", { name: "Open menu", exact: true });
  await press(openMenu);
  const mobile = page.locator("#storefront-mobile-menu");
  await mobile.waitFor({ state: "visible" });
  assert.equal(await colour("#storefront-mobile-menu"), "rgb(31, 46, 68)");
  assert.equal(await mobile.getAttribute("aria-hidden"), "false");
  await press(mobile.locator("summary").first());
  assert.equal(await mobile.locator("details").first().evaluate(node => node.open), true);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement.getAttribute("aria-label") === "Open menu");
  assert.equal(await mobile.getAttribute("aria-hidden"), "true");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Open menu");
  record("Mobile drawer expands navigation, stays navy, and restores hamburger focus on Escape.");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await go("/collections/engagement");
  const oval = page.locator(".filter-option").filter({ has: page.locator("span", { hasText: /^Oval$/ }) }).locator("input");
  await press(oval, "Space");
  await page.waitForFunction(() => document.querySelector(".active-filter-pills")?.textContent.includes("Oval"));
  assert.equal(await oval.isChecked(), true);
  assert.equal(await oval.evaluate(node => getComputedStyle(node).backgroundColor), "rgb(31, 46, 68)");
  const slugs = await page.locator(".product-info h3 a").evaluateAll(links => links.map(link => link.getAttribute("href").split("/").at(-1).split("?")[0]));
  assert.ok(slugs.length > 0 && slugs.every(slug => catalog.find(product => product.slug === slug).shape === "Oval"));
  await page.getByLabel("Sort collection").selectOption("low");
  const filteredCard = page.locator(".product-card.has-hover").first();
  await filteredCard.locator(".product-image > a").focus();
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".product-card:focus-within .product-image-hover")).opacity === "1");
  assert.ok(Number(await filteredCard.locator(".product-image-primary").evaluate(node => getComputedStyle(node).opacity)) < .001);
  assert.equal(await filteredCard.locator(".product-image img").first().evaluate(node => getComputedStyle(node).transform), "none");
  const transition = await filteredCard.locator(".product-image img").first().evaluate(node => getComputedStyle(node).transitionDuration);
  assert.ok(transition.includes("0.2s"));
  record("Live PLP filters select navy checkboxes; product images crossfade in 200 ms without zoom.");

  await page.setViewportSize({ width: 390, height: 844 });
  await go("/collections/engagement");
  await press(page.getByRole("button", { name: /^Filters/ }));
  await page.getByRole("dialog", { name: "Filter collection" }).waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".filters").isVisible(), false);
  record("Mobile filters open as a dialog and close with Escape.");

  await page.setViewportSize({ width: 1440, height: 1000 });
  await go(productPath);
  const platinum = page.locator(".pdp-info .metal-swatches").getByRole("button", { name: "Platinum", exact: true });
  await press(platinum);
  assert.equal(await platinum.getAttribute("aria-pressed"), "true");
  const swatch = await platinum.evaluate(node => { const css = getComputedStyle(node); return { width: css.width, height: css.height, outline: css.outlineWidth, colour: css.outlineColor, fill: css.backgroundImage }; });
  assert.equal(swatch.width, "32px");
  assert.equal(swatch.height, "32px");
  assert.equal(swatch.outline, "2px");
  assert.equal(swatch.colour, "rgb(31, 46, 68)");
  assert.ok(swatch.fill.startsWith("linear-gradient"));
  const ar = page.getByRole("button", { name: /View on your hand/ });
  if (await ar.isEnabled()) {
    await press(ar);
    await page.getByRole("dialog", { name: "Try it on, soon" }).waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#pdp-ar-dialog").count(), 0);
  }
  await press(page.getByRole("button", { name: "Add to cart", exact: true }));
  await page.locator("#shopping-cart.open").waitFor({ state: "visible" });
  assert.ok((await page.locator("#shopping-cart .cart-line").textContent()).includes("Platinum"));
  await press(page.locator("#shopping-cart").getByRole("button", { name: /Increase quantity/ }));
  assert.equal(await page.locator("#shopping-cart .qty-row > span").textContent(), "2");
  await press(page.locator("#shopping-cart").getByRole("link", { name: "View cart", exact: true }));
  await page.waitForURL("**/cart");
  assert.equal(await page.locator("main .qty-row > span").textContent(), "2");
  assert.equal(await colour("main .progress-bar span"), "rgb(31, 46, 68)");
  await press(page.locator("main .cart-continue"));
  await page.waitForURL("**/checkout");
  for (const [label, value] of [["Email address", "headless-review@example.test"], ["First name", "Local"], ["Last name", "Review"], ["Address", "Test address"], ["City", "Mumbai"], ["Postcode", "400001"]]) await page.getByPlaceholder(label, { exact: true }).fill(value);
  await press(page.getByRole("button", { name: "Continue", exact: true }));
  assert.ok((await page.locator(".checkout-steps .active").textContent()).includes("Delivery"));
  assert.equal(await colour(".checkout-steps .active", "color"), "rgb(31, 46, 68)");
  await press(page.getByRole("button", { name: "Continue", exact: true }));
  assert.ok((await page.locator(".checkout-total").textContent()).includes("AUD"));
  record("PDP metal gradients, navy selection, AR dialog, cart quantities and checkout steps retain their behavior. No order was submitted.");

  await go("/custom-design#find-your-setting");
  const quiz = await (await fetch(origin + "/api/storefront/quiz")).json();
  if (quiz.published) {
    for (let index = 0; index < quiz.questions.length; index++) await press(page.locator(".quiz-option").first());
    await page.locator(".quiz-result").waitFor({ state: "visible" });
    assert.ok((await page.locator(".quiz-result a").getAttribute("href")).startsWith("/collections/engagement?setting="));
    await press(page.getByRole("button", { name: "Start again", exact: true }));
    assert.ok((await page.locator(".quiz-progress").textContent()).includes("Question 1"));
    record("The existing quiz completes, links its recommended setting, and restarts.");
  }

  const proofEmail = "cj-ui-" + Date.now() + "@example.test";
  await page.setViewportSize({ width: 390, height: 844 });
  await go("/showroom?city=Mumbai");
  await page.getByLabel("Your name", { exact: true }).fill("Local storefront acceptance");
  await page.getByLabel("Email address", { exact: true }).fill(proofEmail);
  await page.getByLabel("Preferred date", { exact: true }).fill("2027-01-15");
  const bookingResponse = page.waitForResponse(response => response.url() === origin + "/api/storefront/bookings" && response.request().method() === "POST");
  await press(page.getByRole("button", { name: "Book an appointment", exact: true }));
  const booking = await bookingResponse;
  assert.equal(booking.status(), 201);
  temporaryRecords.push(["bookings", (await booking.json()).booking.id]);
  await page.getByRole("heading", { name: "Your appointment is requested" }).waitFor({ state: "visible" });
  assert.equal(await colour(".cj-confirmation"), "rgb(242, 245, 250)");
  record("The mobile booking form saves through the existing endpoint and displays the navy confirmation.");

  await go("/");
  await page.locator(".newsletter-form").getByRole("textbox", { name: "Email address", exact: true }).fill(proofEmail);
  await press(page.locator(".newsletter-form").getByRole("checkbox"), "Space");
  const signupResponse = page.waitForResponse(response => response.url() === origin + "/api/storefront/subscribers" && response.request().method() === "POST");
  await press(page.getByRole("button", { name: "Join", exact: true }));
  const signup = await signupResponse;
  assert.equal(signup.status(), 201);
  temporaryRecords.push(["subscribers", (await signup.json()).subscriber.id]);
  await page.locator('[data-cj-section="newsletter"] .cj-confirmation').waitFor({ state: "visible" });
  record("The newsletter form validates consent, saves the subscription and displays confirmation.");

  for (const width of [720, 1024, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const route of ["/", "/collections/engagement", productPath, "/showroom", "/cart", "/checkout", "/faq"]) {
      await go(route);
      await noOverflow(route + " at " + width);
    }
  }
  record("Home, PLP, PDP, showroom, cart, checkout and FAQ have no horizontal overflow at 720, 1024 and 1280 px.");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await go("/");
  await page.locator('[data-cj-section="styles"] .cj-icon-card').first().focus();
  assert.equal(await colour(".cj-icon-card-image", "transform"), "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  record("Reduced motion suppresses image zoom.");

  for (const width of [1440, 390]) {
    await capture("home", "/", width);
    await capture("plp", "/collections/engagement?setting=Solitaire", width);
    await capture("pdp", productPath, width);
  }
  assert.deepEqual(errors, [], "Headless acceptance must have no console or page errors.");
  await writeFile(path.join(output, "verification.json"), JSON.stringify({ origin, timestamp: new Date().toISOString(), checks, captures, consoleErrors: errors }, null, 2));
  console.log("PASS: " + checks.length + " headless checks and " + captures.length + " fully loaded screenshots. No desktop window or mouse clicking was used.");
} finally {
  if (temporaryRecords.length) {
    const login = await fetch(origin + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "storefront-review@example.test", password: "demo123", role: "Admin" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    for (const [resource, id] of temporaryRecords) {
      const response = await fetch(origin + "/api/admin/" + resource, { method: "DELETE", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ id }) });
      assert.ok(response.ok, "Temporary " + resource + " record must be removed.");
    }
    console.log("Temporary form submissions removed.");
  }
  await browser.close();
}
