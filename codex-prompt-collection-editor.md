# Codex prompt: a Shopify-style collection editor in the admin

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client also runs a Shopify store. They sent three screenshots of Shopify's collection editor, open on a collection called "Radiant Cut Diamond Engagement Rings", and asked for Collections in this admin to work the same way. The screenshots are not in the repo. On one page they show:

- the collection title, with an "Add image" box beside it and a line saying which sales channels show it;
- a rich-text description box;
- a "Products" panel on the right with "Add condition": products join the collection by themselves when they match the conditions;
- "Collection items": the collection's products as a grid, with a "Draft" badge on unpublished ones;
- "Search engine listing": a preview of the Google result, a Page title field ("36 of 70 characters used"), a Meta description field ("0 of 160 characters used") and a URL handle field that reads `gemoirejewels.com/collections/` followed by `radiant-cut-engagement-rings`.

I asked the client three questions. Their answers are decided:

1. **Products are chosen by hand or by conditions.** Each collection is one or the other.
2. **The 16 collection pages that are written in code today** (Engagement Rings, Wedding Rings, Sale, Gifts and so on) **also appear in the list.** Their title, text, image and search listing become editable. Their products keep coming from the rule in the code.
3. **The collection image is for the share preview and the admin only.** The storefront collection page gets no banner and keeps its look.

## Read this first

**I did not build or run this change.** I read the repo at `bcd49e2` (`main`) on 2026-12-08 and queried the local database. Every statement under "What the site does today" comes from that. The design below was not run, so where it meets the code in a way I did not foresee, do what gives the decided behaviour and say so in your report.

Behaviour is decided. Layout, component structure, names and where code lives are yours, unless a section says otherwise.

## What the site does today

**Collection records**

- `Collection` in `src/shared/admin-types.ts` is `{ id, name, slug, description, coverImage, productIds, homepage, homepageOrder, megaProductId?, revenue30d }`. Records are JSON rows in `entity_store` with kind `collections`. The local database has four: `aaria` (13 products), `kavya` (13), `mira` (14) and `ready-to-ship` (17).
- Admin → Collections is `RepositoryCollectionsScreen` in `src/components/admin/repository-catalog-extras.tsx`: a card grid and an edit drawer with name, slug, a plain description, a cover image address, "Show on homepage", "Featured mega-menu tile" and product tick boxes. **There is no way to create or delete a collection there.** The only way to create one is "Create a custom collection" in the product editor.
- Every write is `POST /api/admin/collections`, handled by the generic `src/app/api/admin/[resource]/route.ts`. The server checks only that `id`, `name` and `slug` are not empty. Nothing stops two collections sharing a slug.
- `adminRepository.upsert("collections", …)` runs `synchronizeCollection` (`src/lib/admin-repository.ts`). It copies the membership into every product's `collectionIds`, and writes the SEO page `seo-collection-<id>` with status `published`, keeping a title and description that are already there.
- The product editor writes membership from the other side. After it saves a product, it posts whole collection records back with a changed `productIds` (`connected-product-editor.tsx`, the `membershipUpdates` block). Those records are the copies it loaded when the editor opened.

**The storefront page**

- `src/app/collections/[slug]/page.tsx` holds a table called `copy` with 16 built-in pages: `engagement`, `wedding`, `fine-jewelry`, `ready-to-ship`, `sale`, `loose-stones`, `best-sellers`, `gifts`, `gift-for-her`, `gift-for-him`, `under-100`, `under-200`, `under-300`, `earrings`, `bracelets`, `necklaces`. Each has a title, an eyebrow, a description and a rule for its products.
- A collection record with the same slug wins the title and the description, and the eyebrow becomes "A GEMOIRE collection". `ready-to-ship` is the one slug that is both a record and a built-in page today.
- The product list is one long conditional. The record's `productIds` is tested **before** `details.category`, so a record on `engagement`, `wedding`, `fine-jewelry` or `gifts` would replace that page's products with the record's list.
- The description is one plain sentence in `<p className="lede">` under the title. Longer copy and the FAQ at the bottom come from `src/data/collection-content.ts` (plain paragraphs, only `engagement` has any) through `src/components/commerce/collection-content.tsx`.
- `coverImage` is shown nowhere on the storefront. It is only the default share image of the collection's SEO page. `homepage` is read nowhere on the storefront.
- `src/app/layout.tsx` passes **every** collection record to the header, which lists them under "Collections" in the mega menu in `homepageOrder`. The first one with a `megaProductId` supplies the menu's featured product. `src/app/api/storefront/navigation/route.ts` does the same.

**Search listings**

- SEO pages are the `seoPages` entity, edited in Admin → SEO. `metadataForPath` (`src/lib/seo.ts`) finds one by its `slug` path, for example `/collections/engagement`. A `draft` page is `noindex`. `src/app/sitemap.ts` lists the published ones.
- The four records have `seo-collection-<id>`. Fifteen built-in pages have `seo-plp-<slug>` (all but `ready-to-ship`, which has `seo-collection-ready-to-ship`).
- Admin → SEO counts a page as healthy when its title is 60 characters or fewer and its description 160 or fewer.

**Pieces to reuse**

- Rich text: `RichTextField` in `connected-product-editor.tsx` (B, I, Link, H3 buttons over a textarea; not exported), with `sanitizeLimitedRichText` and `richTextToPlainText` in `src/lib/safe-rich-text.ts`.
- Image upload: `uploadImage(file, { width, height })` in `src/components/admin/image-upload.ts` resizes in the browser, stores the file and answers with a `/media/<id>` address. Upload sizes are declared in `src/lib/site-images.ts` (`PRODUCT_IMAGE_SIZE`, `BLOG_COVER_SIZE`). `isAllowedImageSrc` there says what an image address may be.
- Redirects: the `redirects` entity, edited in Admin → SEO → Redirects, validated by `normalizeRedirect` in the generic route. They are applied only by `src/app/[...legacy]/page.tsx`.

**What else reads collections**

- `toStorefrontProduct` turns `product.collectionIds[0]` into the "The Aaria Collection" line on the product page. The product editor uses it for the SKU prefix.
- A discount with scope `category` applies to products whose `collectionIds` include its `scopeId` (`discountForSelections`). Admin → Discounts offers every collection record as a scope.
- "You may also like" ranks products that share a `collectionIds` entry first (`src/lib/related-products.ts`).
- The API refuses a product with no `collectionIds`.

**Product fields a condition can read**

`jewelryType` (ring, earring, bracelet, necklace, loose-stone), `shape` and `setting` (free text in the product editor), `metal` (a list; old records hold names such as "18ct Yellow Gold", which `metalChoices` in `src/lib/product-options.ts` turns into today's names), `priceUsd`, `readyToShip`, `badges` (New, Bestseller, Sale), `name` and `status` (active, draft, archived). In the local database 5 products have the shape Radiant, all rings: 4 active and 1 draft ("Kavya Radiant Bloom").

## What to build

### 1. The list: `/admin/collections`

- One row per collection: image thumbnail, title, how its products are chosen (**Manual**, **Automatic** or **Built-in**), the number of products, and **Hidden** where it is hidden.
- The 16 built-in pages are in the list whether or not they have a record yet.
- A search box filters by title. Sorted by title.
- A **Create collection** button opens the editor on an empty collection.
- A row opens the editor. The editor is a page, not a drawer.
- The header menu order stays editable: a small "Header menu order" block lists the collections that are in the menu, with the same move-up and move-down behaviour the cards have today.
- The seeded "USD $… in 30d" figure is not shown. Nothing updates it. Leave `revenue30d` in the stored records.

### 2. The editor: `/admin/collections/new` and `/admin/collections/<id>`

Follow the Shopify page the client knows: a main column, and beside it at 1280px and wider a narrower column for how products are chosen. Below 1280px everything is one column. Sections, in this order:

| Section | Fields |
| --- | --- |
| Title and image | **Title** (required). **Image**: an upload box showing the upload size, with Replace and Remove. **Small line above the title** (optional). |
| Description | **Intro line**: one plain sentence, shown under the title on the page. **Description**: rich text with the product editor's four buttons, shown in the "About …" section at the bottom of the page. Say under each field where it appears. |
| Products | **Manual** or **Automatic**, then the product list. See section 3. |
| Header menu | **Show in the header menu** switch. When it is on: **Featured mega-menu tile**, a choice among the collection's products, as today. |
| Search engine listing | A preview (address, title, description), **Page title** with "N of 60 characters used", **Meta description** with "N of 160 characters used", **URL handle** shown after the site's address and `/collections/`. |
| Visibility | **Visible on the storefront** switch. This is the stand-in for Shopify's sales channels. |

- The page header has a back link to the list, the title, **View on site** (opens the collection page in a new tab; not offered while hidden or unsaved) and **Delete**.
- One **Save** button saves everything on the page. It is disabled until something changed. Leaving with unsaved changes asks first.
- On a new collection the URL handle follows the title until the admin edits the handle. On a saved collection it never changes by itself.
- The counters turn amber past the number and do not block saving. 60 is used, not Shopify's 70, because Admin → SEO counts a title over 60 as unhealthy.
- An empty Page title or Meta description shows what the site will use instead (the title; the intro line) as the placeholder.
- When the handle of a saved collection changes, a tick box appears: **Redirect the old address to the new one**, ticked by default.
- **Delete** asks for confirmation and names the collection. Products are not deleted.

**A built-in page in the editor** has the same Title and image, Description, Header menu and Search engine listing sections. Its URL handle is shown and cannot be edited. It has no Manual/Automatic choice: the Products section says in one plain sentence how the page chooses its products (for example "Active products marked Ready to ship", "Active products priced up to $100", "The eight active products ranked by the Bestseller badge, then by reviews") and lists what that rule selects now. It has no Visibility switch and no Delete. A built-in page with no record yet opens filled with the text from the code table, and with the paragraphs from `collection-content.ts` in Description, separated by blank lines.

### 3. Products

**Manual.** A search box finds products by name or SKU and adds them. The list shows each member with its photo, name, SKU and a **Draft** or **Archived** badge, and a Remove button. A line says that draft and archived products are not shown on the site.

**Automatic.** "Products must match" **all conditions** or **any condition**, then one row per condition, with **Add condition** and a remove button per row. From 1 to 10 conditions. The product list below is read-only and updates as the conditions change, before saving, with the same badges and a count.

| Field | Reads | Relations | Value |
| --- | --- | --- | --- |
| Product type | `jewelryType` | is, is not | one of `jewelryTypeOptions` |
| Diamond shape | `shape` | is, is not | one of `diamondShapes` |
| Setting | `setting` | is, is not | a list of the settings products use now, and free text |
| Metal | the names `metalChoices(product)` gives | includes, does not include | one of `metalOptions` |
| Price (USD) | `priceUsd` | is greater than, is less than | a number of 0 or more |
| Ready to ship | `readyToShip` | is | Yes, No |
| Badge | `badges` | includes, does not include | New, Bestseller, Sale |
| Title | `name` | contains, does not contain | text |

Text is compared without regard to case and with the ends trimmed. A product's status is not a condition: every product that matches is a member, and the storefront shows the active ones, as it does for a manual collection.

**Switching.** From Manual to Automatic, the list shows what the conditions select, and a line says the hand-picked list will be replaced when the collection is saved. From Automatic to Manual, the products that match now become the hand-picked list.

### 4. The storefront

The collection page keeps its design. What changes is where it reads from:

- **Title:** the record's, otherwise the built-in's.
- **Eyebrow:** the record's "small line above the title" when it has one, otherwise the built-in's own eyebrow, otherwise "A GEMOIRE collection". This changes one page: Ready-to-Ship shows "Ready when you are" instead of "A GEMOIRE collection". That is intended.
- **Intro line:** the record's, otherwise the built-in's. An empty intro renders no paragraph.
- **Products:** a built-in page always uses its rule, with or without a record. Any other collection shows its members that are active.
- **About section:** the record's Description when the record has one, sanitised with `sanitizeLimitedRichText` and shown in the existing "About …" section with links and headings styled to match it. A record whose Description was saved empty shows no About section. A page with no record, or a record that never had a Description, shows the `collection-content.ts` paragraphs as today. FAQs keep coming from that file.
- **Hidden:** a hidden collection's address answers 404, it is `noindex` and out of the sitemap, and it is not in the header menu. Its products keep their membership.
- **Old addresses:** before the page answers 404, it asks `adminRepository.resolveRedirect("/collections/<slug>")` and follows a rule if there is one.
- **Header menu:** the mega menu lists the collections whose "Show in the header menu" is on and that are not hidden, and only those can supply the featured tile, in the layout and in the navigation route. The switch is the existing `homepage` field, which nothing read until now. All four seeded collections have it on, so the menu looks the same after this change.
- **Share image:** the collection's image is the page's share image, unless Admin → SEO holds a different one for that page.

## Data

Add to `Collection`, all optional so stored records need no migration:

```ts
eyebrow?: string;       // small line above the title
about?: string;         // limited rich text for the About section. Absent: never set. "": deliberately empty
hidden?: boolean;       // absent or false: visible
rule?: CollectionRule;  // present: automatic. Absent: manual
```

```ts
type CollectionCondition = { field: string; relation: string; value: string };
type CollectionRule = { match: "all" | "any"; conditions: CollectionCondition[] };
```

`description` stays the intro line, `coverImage` the image, `homepage` the header menu switch.

Three pieces need a home:

- **The built-in table.** Move `copy` out of the page file into a module with no runtime imports (for example `src/data/built-in-collections.ts`), so the page, the admin and `tests/domain.test.mjs` read one list. Add the plain sentence for the admin to each entry.
- **The matcher.** A pure module (for example `src/lib/collection-rules.ts`) with the field and relation definitions, a function that says whether a product matches a rule, and a function that returns the error in a rule or null. The server, the editor's live list and the tests all use it. Nothing else decides membership.
- **The image size.** `COLLECTION_IMAGE_SIZE = { width: 1200, height: 630 }` beside the other sizes in `src/lib/site-images.ts`.

The record of a built-in page is the collection record whose `slug` is that page's slug. There is at most one. It is created the first time the page is saved in the editor.

## Rules the server enforces

The browser's checks are a convenience. Each of these holds for every write, including the product editor's and a hand-made request. Put them where every write passes, and run each save in one transaction.

1. **Title:** 1 to 120 characters after trimming.
2. **Handle:** lower-case letters, digits and single hyphens (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), at most 80 characters, and unique among collections.
3. **Built-in addresses are reserved.** A custom collection cannot take a built-in page's slug, from the collection editor or from the product editor's "Create a custom collection". A built-in's record cannot change its slug, cannot be hidden, cannot have a rule and cannot be deleted. Decide how a save says "this is the built-in's own record" and write it down in your report.
4. **Text:** intro line at most 300 characters on one line; small line at most 60; Description at most 20,000. No control characters other than line breaks in the Description.
5. **Image:** empty, or an address `isAllowedImageSrc` accepts.
6. **Rule:** valid by the matcher module's check. An automatic collection's `productIds` are computed on the server; whatever the request sent is ignored.
7. **Membership is kept in agreement on every product or collection write and delete:**
   - a manual collection's `productIds` and its products' `collectionIds` say the same thing. Saving a collection makes the products follow. Saving a product makes the collections follow, and the product editor stops posting collection records after a product save;
   - every automatic collection is recomputed over all products, whatever their status;
   - in a product's `collectionIds`, hand-picked collections come first in their existing order and automatic ones after them;
   - a product save cannot add or remove an automatic membership;
   - a built-in record's `productIds` are left as they are and mean nothing.
8. **Featured tile:** `megaProductId` is a member of the collection (for a built-in: a product its rule selects), or it is cleared.
9. **One search listing per address.** Saving a collection updates the SEO page that already has the path `/collections/<slug>`, whatever its id, and creates `seo-collection-<id>` only when there is none. Title and description come from the editor's two fields. Status is `draft` while hidden and `published` otherwise. The share image follows the collection's image when the SEO page's image was empty or equal to the collection's previous image.
10. **Handle change:** the SEO page moves to the new path. With the tick box on, a 301 redirect from the old path to the new one is created through the same checks `normalizeRedirect` applies. An active redirect whose source is the new path is switched off, so a renamed-back collection is not shadowed.
11. **Delete:** refused while a discount is scoped to the collection, with a message naming the code. Otherwise the record, its SEO page and its products' memberships go, as `remove` does today.
12. **Sessions:** every route answers 401 without an admin session, before reading the body.

## Other screens that must change

- **Product editor, "Collections".** Tick boxes for manual custom collections only. Under them, a read-only line names the automatic collections the product is in after its last save. Built-in records are not offered. The product sends its hand-picked ids, and keeps any id it did not show. "At least one collection" still means one chosen by hand.
- **Admin → Discounts.** The collection scope list leaves out built-in records, because their `productIds` mean nothing. Stored discounts are not touched.
- **`RepositoryCollectionsScreen`** is replaced. Remove it from `repository-catalog-extras.tsx` and leave the rest of that file alone.

## Traps

Each of these comes from reading the code.

1. **Two SEO pages for one address.** `synchronizeCollection` writes `seo-collection-<id>`. The built-in pages already have `seo-plp-<slug>`. Saving a record for `engagement` the old way leaves two SEO pages with the path `/collections/engagement`, and `findSeoPage` returns whichever comes first. Rule 9 is the fix.
2. **The product chain.** Today a record on a category page swaps that page's products for the record's list. Decide built-in first, then record.
3. **`collectionIds[0]` is shown to shoppers.** If an automatic collection's id lands first, the product page says "The Aaria Collection" for a product that is not in Aaria, because `toStorefrontProduct` falls back to Aaria. Rule 7's order prevents it.
4. **The product editor posts stale collection records.** While it still does, saving a product can undo a collection edit made in another tab, and can write a hand-made `productIds` over an automatic collection. Rule 7 removes those posts.
5. **A redirect from `/collections/<old>` never fires today.** `[...legacy]` is only reached when no other route matches, and `collections/[slug]` matches first. The collection page has to ask for the redirect itself.
6. **Built-in rules cannot run in the browser.** They need `toStorefrontProduct`, which lives in the server-only repository. The server page hands the editor the ids a built-in rule selects. Conditions are different: they read raw `AdminProduct` fields so that the same function runs in the editor and on the server.
7. **Metal names.** Old records store "18ct Yellow Gold". Compare what `metalChoices` returns, or a Metal condition misses most of the seeded catalogue.
8. **Free text.** `shape` and `setting` are typed by hand in the product editor, so "radiant " and "Radiant" must match the same condition.
9. **Three tests read the files you are moving.** "collection descriptions and FAQs are plain text…" reads the built-in slugs out of the page file with a regex over `copy`. Point it at the new module. A test lists the admin page files, and the site image tests read `src/app/collections/[slug]/page.tsx` for `shapeImages` and `siteImage(subcategoryImageKey(slug, item.name))`: keep those expressions.
10. **Admin CSS from the storefront.** `globals.css` gives every admin button, input and select a minimum height and styles every `<summary>` as a storefront accordion row. Small controls such as a remove button need their own size, and a `<details>` its own padding.
11. **The share image is WebP.** `uploadImage` writes WebP, and some share previews do not show a WebP image. If `uploadImage` has a JPEG option when you start, use it for this image. If it has not, upload as product photos do today and say so in the report.
12. **The admin is being restyled on `feat/admin-ui-responsive`** (worktree `C:/Users/aashu/gemoire-admin-ui`). It edits `repository-catalog-extras.tsx`, `connected-product-editor.tsx` and the shared admin components. Put the new screens in new files, build them from the shared pieces (`AdminButton`, `AdminCard`, `AdminField`, `AdminSelect`, `PageHeading`, `useAdminToast`), and keep your edits to existing admin files small.
13. **Server HTML.** React writes `<!-- -->` between text nodes. Strip it before matching page HTML in a check.

## Leave these as they are

- The collection page's design, its filters, sorting, pagination, shape row and subcategory strip.
- FAQs and `src/data/collection-subcategories.ts`. A strip tile can point at a new collection by its `href`, in that file, as before.
- The header's top-level links and the homepage sections. They are written in code.
- The rules of the built-in pages.
- The storefront order of a collection's products.
- Stored discounts, orders and products, other than the membership agreement in rule 7.
- Admin → SEO. It keeps editing the same SEO pages.
- The three domain tests that already fail (see below). Don't fix them.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -5`. I expect `bcd49e2` plus the shape filter tile change, which adds `shapeImages` to `src/app/collections/[slug]/page.tsx` and `collection-client.tsx`. If that change is still uncommitted in the working tree, stop and ask for it to be committed first. If `feat/admin-ui-responsive` has been merged, start from the merged `main`.
2. Create `feat/collection-editor` from the current `HEAD`.
3. Record a baseline with `npm run typecheck` and `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. Mine, with the shape tile change: 70 tests, 67 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones".

## Verify

### Static

`npm run typecheck` is clean. New tests go in `tests/domain.test.mjs` directly after "collection descriptions and FAQs are plain text, belong to a real collection page and never repeat", not at the end of the file. They cover at least:

- the matcher: every field with every relation; all against any; case and trimmed ends; an old metal name; a rule with no conditions; an unknown field, an unknown relation, a negative price and an eleventh condition are each refused;
- the built-in table: 16 slugs, unique, each with a title, an eyebrow, a description and the admin sentence;
- the handle check: accepted and refused examples, including upper case, a leading hyphen, a double hyphen and 81 characters;
- membership, on product-like and collection-like objects: hand-picked ids stay first and in order; an automatic id is added and removed as the product changes; a request cannot add an automatic id;
- the files, read as text: the collection page asks for a redirect before it answers 404; the layout and the navigation route filter the menu; the product editor no longer posts collection records after a product save.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo it. List the breakages and results in your report.

### Server checks

On an isolated production build with a copy of the database (see "An isolated server"), with `curl` or a Node script:

- without a session, every collection route answers 401;
- create "Radiant Cut Diamond Engagement Rings", handle `radiant-cut-engagement-rings`, automatic, all of: Product type is Ring, Diamond shape is Radiant. With the local database the record has 5 `productIds`, and `/collections/radiant-cut-engagement-rings` answers 200 with 4 product cards (Kavya Radiant Bloom is a draft). Each of the 5 products has the collection's id in `collectionIds`, after its hand-picked ones;
- save one of those products with the shape Oval: it leaves the collection on both sides. Save it back: it returns. Its first `collectionIds` entry is the same throughout;
- post a product with the automatic collection's id removed, and another product with it added: neither request changes membership;
- a second collection with the same handle is refused. So is a custom collection with the handle `engagement`, and so is the product editor's create request for a collection named "Sale";
- save the built-in Engagement Rings with a new title and intro: the page shows them, its eyebrow is still "A lifetime moment", its products are the same as before the save, and exactly one SEO page has the path `/collections/engagement`;
- before any built-in is saved, each of the 16 pages returns the same title, intro, eyebrow and product slugs as on the baseline build, apart from Ready-to-Ship's eyebrow;
- hide a custom collection: its page is a 404, `/sitemap.xml` does not list it, and the homepage HTML does not link it in the mega menu. Show it again and all three return;
- change a handle with the redirect ticked: the old address answers with a redirect to the new one, the new one answers 200, and one SEO page has the new path. Change it back: the collection's page answers 200, not a redirect;
- a Description containing `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>` and `<a href="javascript:alert(1)">x</a>` is on the page as text or as a harmless link, never as markup that runs;
- delete is refused for a built-in and for a collection a discount is scoped to. A deleted custom collection is gone from the list, its page is a 404, and its products no longer carry its id;
- a discount scoped to the automatic collection prices a bag that holds one of its products, and refuses a bag that holds none.

### Browser checks

In headless Chrome, signed in to the admin:

- the list shows the 16 built-in pages and the custom collections, each with the right way-of-choosing label and count; search narrows it; Create collection opens an empty editor;
- create a manual collection through the screen: title, an uploaded image, intro, a Description with bold, a link and a heading, three products added by search, page title and meta description. Save, reload the editor, and every field is as saved. The storefront page shows the title, the intro, the three products and the About section with the bold, the link and the heading;
- the handle follows the title on a new collection and stops when the handle is edited;
- the counters read "N of 60" and "N of 160" and turn amber past the number;
- an automatic collection: adding, changing and removing conditions updates the list and the count before saving, and the saved record has the same products the list showed;
- switching Manual to Automatic and back behaves as section 3 says;
- a built-in page: the handle cannot be edited, there is no Delete and no Visibility switch, and the Products section shows the sentence and the products;
- unsaved changes: Save is disabled until a change, and leaving asks first;
- the product editor shows tick boxes for manual custom collections only, names the automatic ones, and saving a product still works;
- at 320, 390, 768, 1024, 1280 and 1440px wide: the list and the editor have no sideways scroll, and no control is cut off. The right column appears at 1280;
- with the keyboard alone: every control in the editor can be reached and used, and focus is visible;
- no uncaught errors and no `console.error`;
- take screenshots of the list, the editor for a manual, an automatic and a built-in collection, on a desktop and a phone-sized viewport, and of one storefront collection page with an About section. Look at them.

### An isolated server

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s. Don't stop a server another session started.
2. `git archive HEAD | tar -x -C <temp>/site` (in Git Bash give `tar -C` a POSIX path), then copy your changed files over it.
3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`. The checks write records, so always use a copy.
4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
6. Sign in with any email and the password `demo123`, which works on a local server only.
7. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy.

A headless Chrome driver the other briefs used is `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sub\cdp3.mjs`. It is in a temp folder and may be gone; any DevTools driver will do. Wait for network idle before navigating away or closing Chrome: on `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.

## Commit

Commit by path, which leaves out whatever else is staged. Add new files first. Three commits are easier to review than one:

1. `feat: add collection rules, the built-in collection table and server checks for collections`;
2. `feat: read collection pages, the header menu and redirects from the new collection fields`;
3. `feat: add the collection list and editor to the admin`.

Never commit anything in `data/`. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the measured result of each server and browser check, with the sizes you ran;
- which screenshots you looked at;
- how a save says "this is the built-in's own record", and where the server rules live.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **Admin → Collections is a list with a Create collection button.** Each collection opens on its own page, like Shopify's: title, image, description, products, search engine listing and URL handle.
- **Products by hand or by conditions.** A collection such as "Radiant Cut Diamond Engagement Rings" can say "Product type is Ring and Diamond shape is Radiant", and every matching product joins by itself, including ones added later.
- **The 16 existing pages** (Engagement Rings, Wedding Rings, Sale, Gifts and the rest) are in the same list. Their title, text, image and search listing can be edited. Their products are still chosen by the site.
- **Hide, rename and delete.** A hidden collection is off the site and out of Google. When a URL handle changes, the old address can redirect to the new one.

**Choices made for you, which can be changed**

- The page title counter is 60 characters, not Shopify's 70, to agree with Admin → SEO.
- There are two texts: a one-line intro under the title, and the longer Description, shown in the "About" section at the bottom of the page.
- The Description has bold, italic, links and headings, as the product description has. Lists, tables and pictures inside the text are not offered.
- A new collection is not in the header menu until its "Show in the header menu" switch is on.
- Draft products can be members and show a Draft badge in the admin. Shoppers see only active ones.
- A collection cannot be deleted while a discount code is tied to it.

**Not included**

- Sales channels, collection templates and a manual product order on the storefront.
- Editing a collection page's FAQs or the tiles at the top of a collection page. Both are still set in code.

**One thing to know before relying on it**

On the live site the database is in temporary storage (README, "SQLite storage and Vercel"). Collections created there can be lost when the site restarts or is redeployed. Move the database to permanent storage before building the real collections.
