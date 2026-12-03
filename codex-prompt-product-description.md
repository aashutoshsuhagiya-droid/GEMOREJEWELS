# Codex prompt: Product Description and Product Specifications on product pages

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> Product Details
> Add a new dropdown button named Product Description at the top. We will add detailed product content here for SEO.
> Change the existing The Details heading to Product Specifications.

A screenshot came with it. It is not in the repo. It shows the product page's info column under the delivery estimator ("Enter a postcode for estimated delivery"). The empty space just above "The Details" is boxed in red, and the "The Details" row is boxed too. Under it are Care & provenance, Certification and Shipping & Returns, all closed.

## What the site does today

- `src/components/commerce/product-detail.tsx` ends the info column with `<div className="detail-accordions">`, a stack of native `<details>` elements: **The Details** (open on load), **Care & provenance** (only when the product has care text), **Certification**, **Shipping & Returns** and **Our promise**.
- "The Details" shows `product.description` and then a table with Setting, Diamond, Clarity / colour and Metal.
- `product.description` is the admin's **"Product description"** field (Admin → Products → a product → "Description & details"). It is rich text with B, I, Link and H3 buttons. The admin API refuses a product without one (`requiredStrings` in `src/app/api/admin/[resource]/route.ts`), so every saved product has text there. "The Details" is the only place the storefront shows it. It is also the description in the product's structured data for Google, and the fallback meta description for a product without a saved one.
- In the local database all 49 products have the same one-sentence description ("A considered balance of lab-grown diamond and precious metal, made for a lifetime of ordinary and extraordinary moments.") and a saved meta description with the same text.
- `sanitizeLimitedRichText` (`src/lib/safe-rich-text.ts`) keeps `<strong>`, `<em>`, `<h3>` and `<a href>`, escapes everything else, and turns every line break into `<br />`.
- `.product-rich-copy` in `storefront.css` is `display: grid; gap: 8px`. In a grid every `<strong>`, `<em>` and `<a>` becomes a row of its own. This is visible on the live site in "Care & provenance": "**Complimentary lifetime care**" sits alone on its own line, between "…lab-grown diamond." and "is included.".
- `richTextToPlainText` replaces every tag with a space, so `<em>IGI certified</em>.` reaches Google's structured data as "IGI certified ." with a space before the full stop.

## What to build

These points are decided. I built this change in copies of the repo at `61f2588` and `a08c812`, ran production builds and drove them in headless Chrome. The numbers in this brief come from the `a08c812` build. That is `feat/ring-size-options`: ring sizes on top of the metal purity change, on top of the auth fix.

1. **A "Product Description" section first in the stack, open on load.** It shows the existing admin "Product description" field. There is no new field, no migration and no seed change. The client writes the detailed copy in the field that already exists.
2. **"The Details" becomes "Product Specifications".** It keeps the same table (Setting, Diamond, Clarity / colour, Metal), comes second, and starts closed. The description is no longer inside it.
3. **The other sections do not change:** Care & provenance, Certification, Shipping & Returns, Our promise, in that order, closed.
4. **Rich text reads as normal text.** Bold, italic and links stay inside their sentence. A blank line leaves one empty line between paragraphs. A heading has no empty line above or below it from the line breaks typed around it. This also fixes "Care & provenance".
5. **Google gets clean plain text.** `richTextToPlainText` leaves no space where a bold, italic or link tag was.
6. **The admin says where the text goes.** A help line under "Description & details" says the description is shown first on the product page and that the meta description is the short text Google shows in its results. The description box grows from 6 to 12 rows. The "Detail" preview shows four lines of the description instead of all of it.

Why it is built this way:

- **The existing field is reused.** It is already called "Product description", is already rich text, is already required, and is already the description Google gets. A second field would leave two descriptions to keep in step.
- **Only Product Description opens.** Today one section opens on load, and that stays true. The spec line under the price already shows Metal, Carat, Clarity, Colour and Shape. Text in a closed `<details>` is still in the page HTML that Google reads.
- **No "if empty" branch.** The API refuses a product without a description, so the section is never empty for a saved product.

### How it looks

Measured on `/products/aaria-cathedral-oval` with this test description saved in a copy of the database:

```
<h3>The design</h3>
A slim cathedral band rises to hold a <strong>1.70ct oval</strong> lab-grown diamond, so the stone sits high and catches light from every side. Read our <a href="/ring-sizing">ring sizing guide</a> before you order.

The band tapers to 1.8mm at the back for comfort, and the four claws are shaped by hand in the metal you choose.

<h3>The diamond</h3>
Every diamond is <em>IGI certified</em>. The certificate number is under Certification.
```

- **Order:** Product Description (open, "−"), Product Specifications, Care & provenance, Certification, Shipping & Returns, Our promise (closed, "+"). The stack sits where "The Details" was, 22px under the delivery estimator box.
- **Labels.** The summaries keep the existing style. Every label stays on one line at 1280, 1024, 901, 900, 768, 767, 480, 390, 375, 360 and 320. At 320 the info column is 280px wide. Nothing passes the column or the viewport at any of those widths.
- **Text.** 13px with a 22.1px line height, as today. "1.70ct oval", "ring sizing guide" and "IGI certified" sit on the line of the text before them, or wrap to the next line like any other word (the link does at 900 and 320). Under today's CSS each one sat 30px lower, on a row of its own.
- **Spacing.** A blank line puts the next paragraph two lines (44.2px) below the last line of the one before. A heading's text starts 6px under it. The next heading starts 19px under the text above it. The first heading is 16px under its summary, exactly as today.
- **Product Specifications** opens to the same table as before, for example Setting Solitaire, Diamond 1.70ct Emerald, Clarity / colour VVS2 / F, Metal 18K Rose Gold.
- **Admin.** The help line is 11px grey, under the "Description & details" heading. The "Product description" box is 12 rows. The Detail preview stops after four lines with an ellipsis.

## Traps

I hit each of these. The code below already handles them.

1. **The rich-text box is a grid.** That is the cause of the broken sentences. Use normal block flow (remove `display: grid` and `gap`). Don't swap the grid for flex: it has the same problem.
2. **CSS cannot remove the line breaks around a heading.** `h3 + br` and `br:has(+ h3)` look right, but sibling selectors skip text nodes. In `line one<br />line two<h3>`, `br:has(+ h3)` matches the `<br />` between the two lines and joins them. Remove the whitespace around `<h3>` and `</h3>` in `sanitizeLimitedRichText`, before line breaks become `<br />`. All `<` in user text is already escaped by then, so only real headings match.
3. **Margins collapse in block flow.** The first heading's 16px top margin merges with the box's 12px top margin, so it stays 16px under the summary, as today. An `h3:first-child { margin-top: 4px }` rule would move it to 12px. It would also catch a heading that follows plain text, because `:first-child` ignores text nodes.
4. **The product page line differs between branches.** On `main`, `9d0489d` and `61f2588` the table starts `<span>Setting</span><b>{setting}</b>`. On the ring-size branch it is `<b>{product.setting}</b>`. Change only the text before `<div className="details-table">`. Then the same edit works on both.
5. **A link that wraps at the end of a line is not the bug.** When checking inline elements, check that `getComputedStyle(el).display` is `inline`, and accept a one-line drop that starts at the left edge.
6. **`.` in a JavaScript regex does not match `\r`.** A copy made with `git archive` on this machine is CRLF. Use `[^\n]*` in regexes that run over those files.
7. **React separates text nodes with `<!-- -->` in server HTML.** Strip it before matching page HTML. `dangerouslySetInnerHTML` output is written as it is, including `<br />`.

## The change

Five files edited, none new.

| File | Change |
| --- | --- |
| `src/components/commerce/product-detail.tsx` | Product Description section first, "The Details" renamed and closed. |
| `src/lib/safe-rich-text.ts` | No line breaks around headings. Clean plain text. |
| `src/app/storefront.css` | `.product-rich-copy` in normal flow, heading margins. |
| `src/components/admin/connected-product-editor.tsx` | Help line, 12 rows, four-line preview. |
| `tests/domain.test.mjs` | Two new tests. |

### How to apply it

The change is on this machine in three forms:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\pdesc\scripts\apply.mjs
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\pdesc\reference\product-description.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\pdesc\reference\files\
```

1. **First choice: `node <scripts>\apply.mjs .`** from the repo root. It makes the five edits below by exact text, keeps each file's own line endings, and checks every edit before it writes anything. If any old text is not found exactly once, it prints which one and writes nothing. I ran it on `main`, `61f2588`, `a1eb6ca` and `a08c812`.
2. **If the script is gone or stops:** use the patch. It applies to `main` (`6b02667`), `9d0489d` and `61f2588`. On the ring-size branch (`a159e11`, `a08c812`) it fails only on `product-detail.tsx`. There, run `git apply --exclude=src/components/commerce/product-detail.tsx <patch>` and make section 1 by hand. On this machine `git apply` writes every file it touches with CRLF. In the working tree `storefront.css` is CRLF and the other four are LF (`git ls-files --eol`). Restore LF on those four with `sed -i 's/\r$//' <file>`. The commit is the same either way, because the index stores LF.
3. **If both fail:** make every edit by hand from the sections below. They are the same change.

`files\` holds the five finished files from the `a08c812` build, for reading only. Do not copy them over the repo's files: other work may have changed them since.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The six points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/components/commerce/product-detail.tsx`

This file is written as long single-line JSX. Change only the start of the "The Details" line. Replace:

```tsx
          <details open><summary>The Details</summary><RichProductCopy value={product.description}/><div className="details-table">
```

with these two lines. The rest of the old line, from `<span>Setting</span>` on, stays as it is:

```tsx
          <details open><summary>Product Description</summary><RichProductCopy value={product.description}/></details>
          <details><summary>Product Specifications</summary><div className="details-table">
```

### 2. `src/lib/safe-rich-text.ts`

At the end of `sanitizeLimitedRichText`, replace:

```ts
  }).join("").replace(/\r?\n/g, "<br />");
```

with:

```ts
  }).join("")
    // A heading is a block of its own, so the line breaks typed around it would only add empty lines.
    .replace(/\s+(?=<h3>)/g, "")
    .replace(/(?<=<\/h3>)\s+/g, "")
    .replace(/\r?\n/g, "<br />");
```

Replace `richTextToPlainText` with:

```ts
// Bold, italic and link tags sit inside a sentence, so they leave no space behind. Any other tag ends a block.
export function richTextToPlainText(value: string) {
  return value.replace(/<\/?(?:strong|em|a)(?:\s[^>]*)?>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
```

### 3. `src/app/storefront.css`

The file is CRLF. Keep it CRLF and touch nothing else. Replace the `.product-rich-copy` and `.product-rich-copy h3` rules with:

```css
/* Normal text flow, not a grid. In a grid every <strong>, <em> and <a> became a
   row of its own and broke the sentence it sat in. A line break typed in the
   admin is a <br />, so a blank line leaves a blank line between paragraphs. */
.product-rich-copy {
  color: var(--cullen-muted);
  font-size: 13px;
  line-height: 1.7;
  margin-top: 12px;
}

.product-rich-copy h3 {
  color: var(--cullen-forest);
  font-family: var(--display);
  font-size: 20px;
  margin: 16px 0 4px;
}
```

So `display: grid;` and `gap: 8px;` go, and the heading margin changes from `4px 0 0`. `.product-rich-copy a` stays.

### 4. `src/components/admin/connected-product-editor.tsx`

Under `<h2 className="font-serif text-2xl text-[#253e2b]">Description & details</h2>`, add:

```tsx
          <p className="mt-1 text-[11px] text-[#737373]">The product description is shown first on the product page, under &ldquo;Product Description&rdquo;, and Google reads it. Write the full product copy there. A blank line starts a new paragraph. The meta description under Search &amp; social is the short text Google shows in its results.</p>
```

On the `RichTextField` with `id="product-description"`, change `rows={6}` to `rows={12}`.

In the Detail preview, `<p className="mt-2 text-sm text-[#737373]">{preview.description}</p>` becomes:

```tsx
<p className="mt-2 line-clamp-4 text-sm text-[#737373]">{preview.description}</p>
```

`line-clamp-4` is built into Tailwind 3.4, which the repo uses.

### 5. `tests/domain.test.mjs`

Insert these two tests right after the test "saved SEO redirects resolve on real storefront paths", before "payment, shipping and refund mutations keep linked records in sync". That spot is the same on every branch, unlike the end of the file. `read` and `storefrontCss` are already defined at the top. The second test imports the module inside the test, so the import block at the top of the file does not change.

```js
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
  const rule = storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "").match(/(?:^|\n)\.product-rich-copy\s*\{([^}]*)\}/);
  assert.ok(rule, ".product-rich-copy must keep its own rule");
  assert.doesNotMatch(rule[1], /display:\s*(?:grid|flex)/, "a grid or flex container puts every bold word and link on a row of its own");
});
```

## Leave these as they are

They look related and are not part of this task.

- **Stored data and the seed.** No new field, no migration, no seed change and no seed version bump. The placeholder descriptions stay until the client replaces them.
- **The specifications table.** Same four rows on every product type, including the ring-size branch's `{product.setting}`.
- **The meta description and the SEO admin.** `metadataForPath`, `synchronizeProductSeo` and the "Search & social" box do not change. Only `richTextToPlainText` changes, and it feeds the structured data, the metadata fallback and `/api/admin/seo-source`.
- **The admin's own `plainText` helper** in the editor. It has the same space-before-punctuation habit, but it only feeds the admin preview.
- **The text of the other sections**, including "Our promise", which says "Your ring includes…" on every product, necklaces too. Mention it in your report.
- **The accordion styles**: the summary row, the "+" and "−", and the hairlines.
- **No new dependency.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `a08c812` (`feat/ring-size-options`), or `main` (`6b02667`), `9d0489d`, `61f2588` or a later commit, and a clean tree apart from untracked briefs. Other sessions commit in this checkout. If any of the five files is already modified, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point:
   - `grep -c '<summary>The Details</summary>' src/components/commerce/product-detail.tsx` prints 1;
   - `grep -c 'Product Description' src/components/commerce/product-detail.tsx` prints 0;
   - `grep -A3 '^\.product-rich-copy {' src/app/storefront.css` shows `display: grid;`.
3. Create `feat/product-description` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Because the repo is in a OneDrive folder, the typecheck can take several minutes. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. The typecheck is clean on every base I tried. My domain-test baselines: `6b02667` 38 tests, 35 passing; `61f2588` 44 and 41; `a1eb6ca` 42 and 39; `a08c812` 47 and 44. Every base has the same 3 failures: "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Those are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus two passing tests: 49 with 46 passing on `a08c812`, 46 and 43 on `61f2588`, 40 and 37 on `6b02667`, with the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it:

   | Change | Test that fails |
   | --- | --- |
   | `<summary>The Details</summary>` instead of `<summary>Product Specifications</summary>` | "the product page opens on the product description…" |
   | The Product Specifications line above the Product Description line | "the product page opens on the product description…" |
   | `<details open><summary>Product Specifications` | "the product page opens on the product description…" |
   | `<details><summary>Product Description` | "the product page opens on the product description…" |
   | `<RichProductCopy value={product.description}/>` back inside Product Specifications | "the product page opens on the product description…" |
   | `display: grid;` back in `.product-rich-copy` | "rich product copy keeps bold, italic and links…" |
   | Drop `.replace(/\s+(?=<h3>)/g, "")` | "rich product copy keeps bold, italic and links…" |
   | Drop `.replace(/(?<=<\/h3>)\s+/g, "")` | "rich product copy keeps bold, italic and links…" |
   | Drop the first `.replace(…)` in `richTextToPlainText` | "rich product copy keeps bold, italic and links…" |

2. **Server.** The checks below save a product. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|310[0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s (3103 and 3104 were taken while I worked). Don't stop a server another session started. Pick a free port; I used 3107.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your five changed files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`. The demo admin session key still works on a local `next start`; only Vercel refuses it.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. The admin API needs an admin session cookie: `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`). The fixture is `aaria-cathedral-oval` (`prod-031`). Save the test description above on it, keeping the rest of the record. It exists only to test with. Do not put it in the real database or in the seed.
   - Saving the record with `description: "  "` answers 400 "description is required." (the existing rule). Saving it with the test description answers 200.
   - `GET /products/aaria-cathedral-oval`: the stack's summaries are, in order, Product Description (with `open=""`), Product Specifications, Care & provenance, Certification, Shipping & Returns, Our promise (none open). "The Details" is nowhere on the page.
   - The Product Description section holds exactly `<div class="product-rich-copy"><h3>The design</h3>A slim cathedral band … <strong>1.70ct oval</strong> … <a href="/ring-sizing" rel="noreferrer">ring sizing guide</a> before you order.<br /><br />The band tapers … you choose.<h3>The diamond</h3>Every diamond is <em>IGI certified</em>. The certificate number is under Certification.</div>`: no `<br />` next to a heading.
   - Product Specifications starts with `<div class="details-table">`, holds no `product-rich-copy`, and ends with `<span>Metal</span><b>18K Rose Gold</b>`.
   - Care & provenance is unchanged: `<h3>Made with intention</h3>Responsibly crafted … <strong>Complimentary lifetime care</strong> is included.`
   - `<meta name="description">` is still the product's saved meta description, not the long text.
   - The Product node in the `application/ld+json` script has the description "The design A slim cathedral band … The diamond Every diamond is IGI certified. The certificate number is under Certification.", with no space before that full stop.
   - `/products/aaria-bezel-light`, which you did not touch, opens on Product Description with the placeholder sentence, then a closed Product Specifications.
   - `/admin/products/aaria-cathedral-oval` with the cookie contains the help line.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse and key events. These cost me time before:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - The sticky header can sit over a summary after scrolling, and a click there lands on the header. I hid `.site-header` with `visibility: hidden` for the checks and the screenshots.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first. Enter and Space need `text` in `Input.dispatchKeyEvent` (`"\r"` and `" "`), or they activate nothing.
   - Load each page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.
   - `html` and `body` have `overflow-x: clip`, so compare element rects with the info column and the viewport, not only `scrollWidth`.

   On `/products/aaria-cathedral-oval` at 1536×900, after the server checks:
   - It opens with only Product Description open, and the stack starts 22px under the delivery estimator.
   - `<strong>`, `<em>` and `<a>` in the description are `display: inline` and on the line of the text before them.
   - Two lines (44.2px) from the last line of the first paragraph to the first line of the next. 6px from a heading to its text, 19px from text to the next heading.
   - A click on Product Specifications opens it and leaves Product Description open. The table reads "Setting … Diamond 1.70ct … Clarity / colour … Metal 18K Rose Gold".
   - Focus the Product Description summary: Enter closes it, Space opens it again.
   - Open Care & provenance. The first heading of each open section is 16px under its summary, the same as with today's CSS. Check that by adding a `<style>` with `.product-rich-copy{display:grid;gap:8px}.product-rich-copy h3{margin:4px 0 0}` and measuring again. With that style the bold text and the link drop 30px each, so it also shows the check can fail. Remove the style afterwards.
   - At 1280, 1024, 901, 900, 768, 767, 480, 390, 375, 360 and 320: nothing in the stack passes the info column or the viewport, every summary label is on one line, and the inline elements stay in place.
   - No uncaught errors and no `console.error`. Install the listener with `Page.addScriptToEvaluateOnNewDocument` before the load, or you miss errors during hydration.

   On `/admin/products/aaria-cathedral-oval` at 1536×1400, with the cookie set for the origin: the description box has 12 rows and the help line is under "Description & details". In the Detail preview the description is 4 lines with `-webkit-line-clamp: 4`. No uncaught errors and no `console.error`.

5. **Screenshots to take and look at:**
   - the stack at 1536 on load, and with Product Specifications open;
   - the same at 1024, 768, 375 and 320;
   - Care & provenance open, with and without the old-CSS `<style>`;
   - the admin "Description & details" box and the Detail preview.

   The new section should look like the sections under it. The paragraphs should read as normal prose, with links and bold text inside their sentences.

My scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\pdesc\scripts\`:
- `api-checks.mjs`: step 3. It saves the test description first, so it can be run again.
- `probe.mjs`: step 4 and the screenshots. It imports the driver `..\..\sub\cdp3.mjs`.
- `mutate.mjs`: the table in step 1.
- `apply.mjs`: the edits.

```
ORIGIN=http://localhost:<port> node api-checks.mjs
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node probe.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `..\reference\`: `api.log` ends with 11 passes and 0 failures, `probe.log` with 28 and 0, `mutate.log` with 9/9. The screenshots are in `shots\`. Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script. Don't run `mutate.mjs` while a build of the same folder is running: it edits files and puts them back.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome;
- a real phone;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- how Google actually indexes the page. I checked that the text is in the server HTML and in the structured data.

## Commit

One commit with the five files, by path, which leaves out whatever else is staged:

```
git commit -m "feat: open product pages on a Product Description section and rename The Details to Product Specifications" -- src/components/commerce/product-detail.tsx src/lib/safe-rich-text.ts src/app/storefront.css src/components/admin/connected-product-editor.tsx tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 5 files changed, 40 insertions and 8 deletions: `tests/domain.test.mjs` 24 and 0, `safe-rich-text.ts` 7 and 2, `storefront.css` 4 and 3, the editor 3 and 2, `product-detail.tsx` 2 and 1. If the stat shows thousands of lines for `storefront.css`, your editor rewrote its CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the measured result of each check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **Product Description shows the product description that is already in the admin.** Today every product has the same one-sentence placeholder, so that is what the section shows until someone writes each product's copy. It is written in Admin → Products → the product → Description & details → Product description. The B, I, Link and H3 buttons work there, and a blank line starts a new paragraph.
- **Product Description opens on load. Product Specifications and the other sections start closed.** Text in a closed section is still in the page that Google reads.
- **"The Details" is now "Product Specifications"**, with the same table.
- **The meta description is separate.** It is the short text Google shows in its results, under Search & social in the same editor, and every existing product has one. A new product saved without one uses the whole description instead, as before.
- **On Vercel the admin database is temporary** (`src/lib/sqlite-storage.ts`, `VERCEL === "1"`). Descriptions typed into the live admin, like every other admin edit there, are lost when the instance restarts. Long SEO copy should not be written there until the data is stored somewhere that lasts.
- **Fixed on the way:** bold text, italic text and links in product text were each pushed onto a line of their own. This is on the live site now, in "Care & provenance".
- **Google's structured data** now gets the description without a stray space before punctuation.
- **Not changed:** "Our promise" says "Your ring includes…" on every product, necklaces included. The specifications table shows the same four rows on every product type.
