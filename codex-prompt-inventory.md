# Codex prompt: inventory per metal, with a history of every change

Copy everything below the line into Codex or Claude.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client also runs a Shopify store. They sent a screenshot of Shopify's Inventory screen and asked for the same section in this admin, "so that we can keep a track record of inventory". The screenshot is not in the repo. It shows:

- one row per variant: the product photo and name, with the variant under it ("925 Silver / 16 inches", "14K Solid Gold / 18 inches");
- the columns SKU, Unavailable, Committed, Available, On hand and Incoming;
- a search and filter bar, and Export and Import buttons.

I asked the client three questions. Their answers are decided:

1. **Stock is counted per metal.** One row per product and metal. Ring size and diamond size are not counted separately.
2. **A metal with no stock shows "Sold out" on the site and cannot be bought**, unless the product's "Continue selling when out of stock" switch is on. The switch is for made-to-order pieces.
3. **Three quantity columns: Available, Committed and On hand.** No Unavailable and no Incoming.

The three quantities, as Shopify uses them:

- **Available**: what can still be sold. This is the number that is stored.
- **Committed**: pieces on orders that have not shipped yet, which means orders with the status Pending, Processing or Crafting. It is computed from the orders and never stored.
- **On hand**: Available plus Committed. Computed.

The "track record" is a history: every change to these numbers is written down with the date, who or what made it, why, the change and the quantity after it.

## Read this first

**I did not build or run this change.** I read the repo at `bcd49e2` (`main`) on 2026-12-08 and queried the local database. Every statement under "What the site does today" comes from that. The design below was not run, so where it meets the code in a way I did not foresee, do what gives the decided behaviour and say so in your report.

Behaviour is decided. Layout, component structure, names and where code lives are yours, unless a section says otherwise.

## What the site does today

**Stock**

- `AdminProduct.stock` (`src/shared/admin-types.ts`) is one whole number per product. The local database has 49 products with 496 units between them. Three are at 0: Aaria Marquise Arc and Mira Diamond Hoops (both active) and Mira Diamond Drop (draft). Nine are between 1 and 4.
- Admin → Inventory is `RepositoryInventoryScreen` in `src/components/admin/repository-catalog-extras.tsx`: one row per product, − and + buttons, All / Low / Out filters with "low" fixed at under five, and a CSV export. Each button posts the whole product record to `POST /api/admin/products` with `stock` changed by one.
- The product editor (`src/components/admin/connected-product-editor.tsx`) has a "Stock" number field, 8 on a new product, and posts the whole record with it. The Products list (`ConnectedProductsScreen` in `connected-admin-screens.tsx`) posts whole product records too, for example to archive.
- The generic route `src/app/api/admin/[resource]/route.ts` checks nothing about `stock`. A negative number, a fraction or a string is saved.
- **Nothing records a change.** The old number is overwritten.

**Orders**

- Checkout is `adminRepository.createStorefrontOrder` in `src/lib/admin-repository.ts`. `selectStorefrontProducts` refuses the order when the quantities asked for one product add up to more than its `stock`, with "… no longer has enough stock available." The order's transaction then subtracts the quantity, one write per product.
- `OrderItem` is `{ productId, variant, qty, lineTotal, hsnCode }`. The metal is only inside the `variant` text: "1.10ct · 18ct Rose Gold" on seeded orders, "1.00ct · 18K Yellow Gold · Solitaire · Ring size 7 (US)" on orders from checkout.
- **Stock is never given back, and the admin cannot cancel an order.** The status `Cancelled` exists only on seeded orders. The refund action (`refundInvoice`) works only on a cancelled order, so it cannot be reached for a new order either.
- `markShipped` changes no stock and checks no status. It ships any order, and ships it again.
- `POST /api/admin/orders` with a whole order accepts any `status` and any `items`. Only `paymentStatus` is guarded. Two screens post whole orders they loaded earlier: the craft tracker (`ConnectedCraftScreen`, changes `craftStage`) and the customer merge in `src/components/admin/shell.tsx` (changes `customerId`).
- The local database has 60 orders: 26 Processing, 13 Crafting, 10 Shipped, 7 Delivered and 4 Cancelled. The 39 open ones hold 43 units. The seeded orders never reduced the seeded stock.

**Metals**

- `metalChoices(product)` in `src/lib/product-options.ts` gives the metals a product is offered in, the opening one first. A product saved without `metalPrices` offers the four original metals: 18K Yellow Gold, 18K Rose Gold, 18K White Gold and Platinum (950). None of the 49 local products has `metalPrices`, so each offers those four: 196 product-and-metal rows.
- `parseMetal` turns the old names ("18ct Yellow Gold", "Platinum") into today's.

**The storefront**

- It never reads stock. The product page (`src/components/commerce/product-detail.tsx`) offers "Add to cart" and "Buy with Shop" on a product with 0 stock. The shopper finds out at checkout.
- `jsonLdForPath` in `src/lib/seo.ts` writes `OutOfStock` when `stock === 0` and `InStock` otherwise. The product page and `src/app/api/admin/seo-source/route.ts` pass it `stock`.
- `/api/catalog` is public and returns each product's `stock`.

**Other readers of `stock`**

- The dashboard (`src/app/admin/page.tsx`) has two alerts, "Low-stock styles" and "Out-of-stock items", counted from `product.stock` and linked to `/admin/inventory`.
- The Products list CSV has a Stock column.
- The test "the bag keeps one line per product, metal and diamond size, and stock is counted per product" in `tests/domain.test.mjs` matches the text of the subtraction in the repository.

**Pieces to reuse**

- `AdminDataTable`, `AdminPagination`, `TableSkeleton` and `downloadAdminCsv` in `src/components/admin/data-table.tsx`; `AdminButton`, `AdminCard`, `AdminField`, `AdminSelect` and `StatusPill` in `src/components/admin/catalog/admin-ui.tsx`; `PageHeading`, `AdminDrawer` and `EmptyAdminState` in `src/components/admin/orders.tsx`; `useAdminToast`; `useDialogFocus`.
- `getAdminSession()` in `src/lib/admin-auth.ts` gives `{ email, name, role }`, with the role `Admin` or `Staff`.
- `mediaDatabase()` in the repository shows how a table is created so that a server which was already running still gets it. `migrateStoredCurrencyToUsd` shows a one-time change keyed in `meta_store`.

## What to build

### 1. Quantities per metal

- Every product holds one Available number for each metal it is offered in.
- **Starting numbers.** The first time the server opens a database after this change, every metal a product offers starts with the product's present `stock`. A product that had 5 has 5 in each of its four metals. The client will correct the numbers with a stock count. With the local database that gives 196 rows with 1,984 Available.
- `stock` stays on the record, because other code reads it. From now on the server sets it on every write: the sum of the offered metals' Available, counting a negative number as 0.
- **Offered metals change in the product editor.** A metal that is added starts at 0. A metal that is removed keeps its stored number: its row stays in the inventory list, marked "No longer offered", until its Available and Committed are both 0. Nothing is written off silently.
- Two new product settings:
  - **Continue selling when out of stock.** Off unless switched on.
  - **Low stock alert at.** A whole number, 5 when not set. 0 means the product is never shown as low.
- The status of a row, decided in one place and used by the list, the dashboard and the storefront:

| Status | When |
| --- | --- |
| No longer offered | the product does not offer the metal any more |
| Made to order | Available is 0 or less and "Continue selling" is on |
| Out of stock | Available is 0 or less and "Continue selling" is off |
| Low | Available is above 0 and below "Low stock alert at" |
| In stock | anything else |

- A metal **can be bought** when its Available is above 0 or the product's "Continue selling" is on.

### 2. The history

Every change to Available, Committed or On hand writes one entry per product and metal, in the same transaction as the change. An entry records:

- the date and time;
- the product id, and the product name, SKU and metal as text, so the entry still reads after the product is renamed or deleted;
- what happened, with the reason and note of an adjustment, or the order's id and code;
- who: the admin's email, "Storefront checkout", or "System";
- for Available, Committed and On hand: the change and the quantity after it.

| What happened | Available | Committed | On hand | Who |
| --- | --- | --- | --- | --- |
| Starting balance (once per row, when tracking begins) | 0 | 0 | 0 | System |
| Opening stock (a new product saved with quantities) | +n | 0 | +n | the admin |
| Adjustment, with a reason | ±n | 0 | ±n | the admin |
| Order placed | −q | +q | 0 | Storefront checkout |
| Order shipped | 0 | −q | −q | the admin |
| Order cancelled, pieces put back | +q | −q | 0 | the admin |
| Order cancelled, pieces not put back | 0 | −q | −q | the admin |
| Product deleted (one entry per metal that had Available) | to 0 | | | the admin |

- The Starting balance entry carries the row's first three quantities as its "after" values. With the local database there are 196 of them.
- An order with several lines of one product in one metal (two ring sizes, say) writes one entry for that product and metal, with the quantities added up.
- **Entries are never edited or deleted**, by any screen or route. A mistake is corrected with a new adjustment.
- **The rule that makes this checkable:** at any moment, for every row of the inventory list, the newest history entry's three "after" quantities equal the three quantities the list shows. A row with no entry shows 0, 0, 0.

### 3. Admin → Inventory: `/admin/inventory`

Follow the Shopify screen the client knows.

- One row per product and metal, sorted by product name and then in the order of `metalOptions`. Columns: photo; product name with the metal under it; SKU; status; Committed; Available; On hand. Draft and archived products are listed, with a **Draft** or **Archived** badge. The product name opens the product editor.
- The SKU is the product's. There is one SKU per product, not one per metal.
- Tabs with counts: **All**, **Low**, **Out of stock**. A search box finds rows by product name, SKU or metal. A second sort: Available, lowest first. 50 rows a page.
- `/admin/inventory?status=low` and `?status=out` open on that tab. The dashboard's two alerts link there, and count rows by the same status rule, so the alert number and the tab number agree.
- **Committed** above 0 can be opened. It lists the open orders that hold those pieces: order code, quantity and status.
- **Adjust**, on every row. The admin either changes Available by an amount ("Adjust by", plus or minus) or types the new Available ("New"). The control shows what On hand will become, asks for a reason, and takes an optional note.

| Reason | Direction |
| --- | --- |
| Stock received | up |
| Returned by customer | up |
| Stock count correction | up or down |
| Damaged | down |
| Lost or stolen | down |
| Sample or gift | down |
| Other | up or down, and the note is required |

- After a save the row shows the new numbers without a page reload, and a toast confirms it. A refused save says why, in words.
- **History** on every row opens the history screen filtered to that product and metal. **Adjustment history** in the page header opens it unfiltered.
- **Export CSV** downloads the rows the filters leave: Product, SKU, Metal, Status, Available, Committed, On hand.
- The red "N items below the five-unit threshold" banner goes. The tabs replace it.
- Admin and Staff can both adjust.

### 4. The history screen: `/admin/inventory/history`

- Newest first. Columns: date and time in the browser's time zone; product and metal; what happened, with the reason and note or the order code; who; then Available, Committed and On hand, each as the change and the quantity after it.
- Filters: product and metal (also from the address, so the row link works), what happened, and a date range. 50 a page. The server does the paging, because the history only grows.
- **Export CSV** downloads every entry the filters leave, not only the page on screen.
- Nothing here can be edited.

### 5. Orders

- **Cancel order**, a new action in the order drawer (`OrderDrawer` in `src/components/admin/orders.tsx`), offered on Pending, Processing and Crafting orders. It asks for confirmation, names the order, and has a tick box **Put the pieces back into stock**, ticked by default.
- A cancelled order has the status Cancelled and a "Cancelled" timeline entry. `paymentStatus` is not touched: a paid order is then refunded with the existing invoice action.
- A Shipped or Delivered order cannot be cancelled. A piece that comes back from one is recorded as an adjustment with the reason "Returned by customer".
- **Mark as shipped** writes the "Order shipped" entries. On an order that is not open it is refused.
- I added Cancel order because without it nothing can release Committed pieces: an order that falls through would hold its stock for ever.

### 6. The product editor

The "Stock" field becomes a small **Inventory** block:

- **A new product:** an "Opening stock" whole number for each ticked metal, 0 unless typed. The single field's default of 8 goes.
- **A saved product:** Available, Committed and On hand for each metal, read-only, with a link to Admin → Inventory showing that product. Quantities are changed there, so every change has a reason.
- **Continue selling when out of stock**, a tick box with one line saying what it does.
- **Low stock alert at**, a number.

### 7. The storefront

- **Product page.** When the chosen metal cannot be bought, the "Add to cart" button is disabled and reads "Sold out", and "Buy with Shop" is not offered. When another metal of the product can be bought, a line under the button says so, for example "Sold out in 18K Yellow Gold. Choose another metal." A sold-out metal can still be chosen, so the shopper sees its price. Its tone swatch says it is sold out, and so does a purity button whose tones are all sold out, in a way that does not rely on colour alone and that a screen reader announces.
- The page opens on the metal it opens on today. It does not jump to another metal.
- **Product card.** When no metal of the product can be bought, the card shows "Sold out" where the New or Bestseller tag sits. The product stays in its collections, in the same place.
- **Checkout** counts per product and metal. Two lines of the same ring in the same metal and different sizes are added together. A line in another metal is counted on its own. When there are not enough: "{name} in {metal} is sold out." when none are Available, otherwise "Only {n} of {name} in {metal} can be ordered." With "Continue selling" on, the order is accepted and Available goes below 0, as in Shopify.
- **Structured data.** `InStock` when any offered metal has Available above 0. Otherwise `BackOrder` when "Continue selling" is on. Otherwise `OutOfStock`.
- **Public data stays coarse.** The storefront product is built by `toStorefrontProduct` in the repository. It, the page props and `/api/catalog` say for each metal whether it can be bought. They do not carry per-metal quantities.

## Data

Add to `AdminProduct` and `OrderItem`, all optional so stored records stay valid:

```ts
// AdminProduct
stockByMetal?: Partial<Record<Metal, number>>;  // Available per metal. Whole numbers. May be negative
continueSelling?: boolean;                       // absent or false: a metal with nothing Available is sold out
lowStockAt?: number;                             // absent: 5. 0: never low
// stock stays. The server sets it: the sum of the offered metals' Available, a negative counted as 0

// OrderItem
metal?: Metal;                                   // written by checkout from now on. Absent on older orders
```

Three pieces need a home:

- **The inventory module.** A pure module (for example `src/lib/inventory.ts`): the rows of a product, the status rule, "can be bought", the metal of an order line, Committed from a list of orders, the check of an adjustment request and the checkout count. The server, the screens and the tests all use it. Nothing else decides these.
- **The one function that changes stock.** Every change to a quantity goes through one server function that writes the product and the history entry together. Checkout, shipping, cancelling, adjusting and product creation call it. Nothing else writes `stockByMetal` or `stock`.
- **The history.** A table of its own in the same SQLite file (for example `inventory_log`, one row per entry, indexed by product and metal) is the natural home. Do not store entries as `entity_store` rows: `entityList` parses every row of a kind on each call, and everything in the generic route's `entities` list can be rewritten and deleted through it.

The metal of an order line is its `metal` when it has one. Otherwise it is the first part of `variant`, split on " · ", that `parseMetal` accepts. Otherwise it is the product's first offered metal. All 39 open orders in the local database resolve by the second step.

## Rules the server enforces

The browser's checks are a convenience. Each of these holds for every write, including a hand-made request. Run each change in one transaction.

1. **Sessions.** Every new route answers 401 without an admin session, before reading the body. Admin and Staff may both adjust and cancel.
2. **Product writes never change quantities of a saved product.** Whatever `stock` and `stockByMetal` a request sends for a product that exists, the stored quantities are kept and no entry is written. This covers the product editor, the Products list and any older screen that posts whole records.
3. **A new product's opening quantities:** whole numbers from 0 to 100,000, only for metals the product offers. Each one above 0 writes an "Opening stock" entry.
4. **Settings:** `continueSelling` is a boolean. `lowStockAt` is a whole number from 0 to 1,000.
5. **An adjustment** names a product, a metal, a reason from the list, and either an amount or a new Available:
   - the product exists, and the metal is one it offers or one that still has a stored quantity;
   - the amount is a whole number, not 0, and its direction fits the reason;
   - a new Available comes with the Available the admin was looking at. If the stored number is different now, the request is refused with 409 and the current numbers, and nothing changes. An amount is applied to the stored number as it is;
   - Available after the change is between −100,000 and 100,000;
   - a change that lowers the quantity may not leave On hand below 0;
   - the note is at most 200 characters on one line, with no control characters, and is required for "Other".
6. **Checkout** counts per product and metal, as section 7 says, inside the order's transaction, and writes `metal` on each order line and one "Order placed" entry per product and metal. Two lines of one product in two metals both land in the product's one record.
7. **Shipping** is refused unless the order is Pending, Processing or Crafting. It writes the "Order shipped" entries.
8. **Cancelling** is refused unless the order is Pending, Processing or Crafting. It writes the entries for "put back" or "not put back".
9. **The generic order write cannot move stock.** `POST /api/admin/orders` with a whole order is refused when its `status` or its `items` differ from the stored order's. Status changes go through the mark-paid, mark-shipped and cancel actions. Nothing in the admin changes `status` or `items` the generic way today: the craft tracker changes `craftStage` and the customer merge changes `customerId`.
10. **Deleting a product** writes its closing entries first. Its earlier entries stay.
11. **"Reset demo data"** clears the history and writes the starting balances again.
12. **`stock`** is recomputed on every stock change and every product write.

## Traps

Each of these comes from reading the code.

1. **Whole-record posts.** Three screens post a product record they loaded earlier. Without rule 2, saving a product in the editor puts back the number it loaded, undoing every sale since, with no history entry.
2. **Stale orders.** The craft tracker posts the order it loaded. Without rule 9, advancing a stage on an order that was cancelled in another tab would bring the order back to life, and its pieces would be Committed again with nothing Available taken away.
3. **Shipping twice.** `markShipped` has no status check today. Without rule 7 a second call writes a second "Order shipped" entry and On hand drops twice.
4. **One record, several metals.** Today's checkout builds one write per product, because two lines of the same piece both carry the same starting record and the second write would undo the first. The same holds per metal: build the product's new record once, with every metal's change in it. The existing bag test guards this by matching the subtraction's text. Rewrite that test for the new code, keep its guard, and rename it, since stock is now counted per product and metal.
5. **The metal of an old order line** is text. Read it as the Data section says, or the 39 open seeded orders show no Committed.
6. **Old metal names.** Old records list "18ct Yellow Gold" and "Platinum". Key every quantity by the name `metalChoices` returns, never by the stored string.
7. **A running server keeps its database handle.** `database()` returns `global.__gemoireDb` on every call after the first. A table or a one-time step added only to the first-open branch does not exist on a server that was already running. `mediaDatabase()` and the `migrateProductJewelryTypes` call show the two ways round it.
8. **Starting balances need the orders.** Write them after the seed, and again after "Reset demo data". The Committed of a starting balance comes from the open orders.
9. **Tests load `src/lib/*.ts` straight into Node.** Node does not resolve `@/…`, and `tsconfig.json` does not allow `.ts` import paths. Every module the tests import today has type-only imports. Keep the inventory module free of runtime imports, and hand it what it needs (the offered metal names, the parsed metal of a text) as arguments.
10. **`jsonLdForPath` has two callers**: the product page and Admin → SEO's `seo-source` route. Both need the new availability, or Admin → SEO previews a different answer from the page.
11. **CSV cells that start with `=`, `+`, `-` or `@`** are run as formulas by spreadsheet programs. `downloadAdminCsv` only quotes. A note or a product name is typed by a person: make such a text cell harmless in the two new exports. Leave the number cells as numbers, including negative ones.
12. **Admin CSS from the storefront.** `globals.css` gives every admin button, input and select a minimum height, and styles every `<summary>` as a storefront accordion row. A small control such as the adjust button needs its own size.
13. **Two other changes are in progress in the same files.**
    - The admin is being restyled on `feat/admin-ui-responsive` (worktree `C:/Users/aashu/gemoire-admin-ui`). It edits `repository-catalog-extras.tsx`, `connected-product-editor.tsx`, `orders.tsx`, `shell.tsx`, `data-table.tsx` and `src/app/admin/page.tsx`.
    - A collection editor is being built on `feat/collection-editor` (worktree `C:/Users/aashu/gemoire-collection-editor`, from `codex-prompt-collection-editor.md`). It changes how product writes are checked in `admin-repository.ts` and the generic route, removes `RepositoryCollectionsScreen` from `repository-catalog-extras.tsx`, and edits the product editor's Collections block.

    Put the new screens, routes and the module in new files. Remove `RepositoryInventoryScreen` and leave the rest of `repository-catalog-extras.tsx` alone. Keep every edit to a shared file small and in one place.
14. **Server HTML.** React writes `<!-- -->` between text nodes. Strip it before matching page HTML in a check.

## Leave these as they are

- The product page's design, apart from the sold-out state. The collection page, its filters, sorting and pagination.
- Prices, discounts, invoices, refunds and the customer totals. Cancelling an order changes none of them.
- The craft tracker and the customer merge.
- The bag and cart pages. They get no stock messages of their own. Checkout says what is wrong.
- `revenue30d`, the reports and the dashboard, other than the two alerts.
- The Products list. Its CSV keeps its Stock column, which now holds the total.
- The three domain tests that already fail (see below). Don't fix them.

## Before you start

1. In the main checkout (`C:/Users/aashu/OneDrive/Desktop/gemore jewels`) run `git status --short`, `git branch --show-current`, `git log --oneline -5` and `git worktree list`. When I wrote this, `main` was at `bcd49e2` with an uncommitted shape filter tile change in six files, and the same change was committed as `a55f72f` on `feat/collection-editor`. Other sessions work in this checkout. Don't touch their uncommitted files.
2. If `src/app/admin/collections/new` exists on `main`, the collection editor has been merged. Read how it checks product writes and put rule 2 beside its rules, in the same transaction. If it has not been merged, start from `main` anyway, and say in your report that the two branches change the same files and that the second one to merge will have conflicts to resolve.
3. Work in a checkout of your own, outside OneDrive: `git worktree add -b feat/inventory C:/Users/aashu/gemoire-inventory main`.
4. In PowerShell: `New-Item -ItemType Junction -Path C:\Users\aashu\gemoire-inventory\node_modules -Target "C:\Users\aashu\OneDrive\Desktop\gemore jewels\node_modules"`.
5. Record a baseline with `npm run typecheck` and `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. Mine, in the main checkout with the shape tile change: 70 tests, 67 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones".

## Verify

### Static

`npm run typecheck` is clean. New tests go in `tests/domain.test.mjs` directly after the bag test named in trap 4, not at the end of the file. They cover at least:

- rows: a product without `metalPrices` gives four rows that each start with its `stock`; a product with `stockByMetal` gives its own numbers; a removed metal with a quantity is still a row; `stock` is the sum with a negative counted as 0;
- the status rule: each of the five statuses, the edges of "Low stock alert at", and 0 meaning never low;
- "can be bought": above 0, exactly 0, below 0, each with the switch on and off;
- the metal of an order line: the `metal` field, "1.10ct · 18ct Rose Gold", a checkout `variant` with a ring size, and a text with no metal in it;
- Committed: counted from Pending, Processing and Crafting orders only, per product and metal;
- the adjustment check: every reason with the right and the wrong direction; 0, a fraction and a number over the limit; a new Available with a stale "seen" number; On hand below 0; the note rules;
- the checkout count: two lines of one metal added together, another metal counted on its own, the two messages, and the switch letting the order through;
- the files, read as text: a product write keeps the stored quantities; the generic route refuses a changed `status` or `items`; `markShipped` checks the status; the product page disables the button for a metal that cannot be bought.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo it. List the breakages and results in your report.

### Server checks

On a production build with a copy of the database (see "A server of your own"), with `curl` or a Node script. After every step that changes anything, run one script that checks **the rule from section 2** (each row's newest entry equals the row) and that every product's `stock` is the sum of its rows.

The expected numbers are for the local database as I found it. If yours has changed, work out the expected numbers from the orders and products first. Three numbers written as 5 / 1 / 6 are Available / Committed / On hand.

- without a session, every new route and the cancel action answer 401;
- on first start: 196 rows; Available 1,984, Committed 43 and On hand 2,027 in total; 12 rows Out of stock, 36 Low and 148 In stock; 36 rows with Committed above 0; 196 Starting balance entries. Aaria East-West Oval (`prod-002`, `GM-AAR-002`) shows 5 / 1 / 6 in 18K Yellow Gold and 5 / 0 / 5 in its other three metals. A second start writes no second set of starting balances;
- adjust Aaria East-West Oval in 18K Rose Gold by +3 with "Stock received": the row reads 8 / 0 / 8, the product's `stock` is 23, and the newest entry names the signed-in email;
- refused, each with a message and no entry: "Stock received" with −1; "Damaged" with +1; an amount of 0; 1.5; "Other" with no note; a metal that is not one of the eleven; a product that does not exist; "Damaged" with −6 on that product's Platinum (950), which would leave On hand at −1; a new Available sent with a stale "seen" number, which answers 409;
- post that product's whole record with `stock: 999` and a changed `stockByMetal`: the quantities are unchanged and no entry is written;
- create a product with two metals and opening quantities 2 and 0: one Opening stock entry, two rows;
- Kavya Cushion Glow in 18K White Gold starts at 1 Available, 2 Committed. Order one through `POST /api/checkout`: the row reads 0 / 3 / 3 and the order line has `metal`. A second order for the same metal is refused with the sold-out message. An order for the same ring in 18K Rose Gold is accepted;
- one order with two lines of that ring, in two metals: both metals go down by their own quantity, in one product record;
- switch "Continue selling" on for Kavya Cushion Glow and order 18K White Gold again: accepted, Available is −1;
- mark an open order shipped: Committed and On hand of its row go down by the quantity, Available does not change. Marking it shipped again is refused and writes nothing;
- cancel an open order with the tick box on: Available comes back and On hand does not change. Cancel another with it off: Available does not change and On hand goes down. Cancelling a Shipped order is refused. A cancelled, paid order can then be refunded with the invoice action;
- post a whole order with its `status` changed, and another with its `items` changed: both refused. The craft tracker's kind of write (only `craftStage` changed) still saves;
- `/products/aaria-marquise-arc`: the HTML has the disabled "Sold out" button, no "Buy with Shop", and `OutOfStock` in the JSON-LD. Its card on a collection page says "Sold out". After +1 "Stock received" on 18K Rose Gold: the page for `?metal=18K Rose Gold` has "Add to cart", the page without `?metal=` still says "Sold out" and has the "Choose another metal" line, the JSON-LD says `InStock`, and the card's label is gone;
- with "Continue selling" on and every metal at 0, the JSON-LD says `BackOrder`, and Admin → SEO's preview for that address says the same;
- `/api/catalog` carries no per-metal quantities;
- the history route: the filters by product and metal, by what happened and by date return the right entries; page 2 continues page 1 with no entry twice; no request changes or deletes an entry, and the generic `[resource]` route does not know the history as a resource;
- delete a product that has stock: closing entries are written and its history is still returned;
- "Reset demo data" (Admin role): the history holds 196 Starting balance entries and nothing else.

### Browser checks

In headless Chrome, signed in to the admin:

- the inventory list shows the columns, the tab counts above, the Draft badge on a draft product's rows, and 50 rows a page; search by name, by SKU and by "Platinum" narrows it; the second sort works;
- adjust a row through the screen with "Adjust by" and again with "New": the row and the toast show the new numbers, and the control showed the coming On hand before saving;
- a refused adjustment shows its message and changes nothing on screen;
- a Committed number opens the list of orders that hold it;
- the row's History link opens the history filtered to that row, with the entries from the steps above in the right order; the Export CSV file has the same entries, and a note typed as `=1+1` opens as text;
- the dashboard's two alerts show the tab numbers and open the right tab;
- the product editor: a new product has an opening stock field per ticked metal; a saved product shows its quantities read-only with the link; the two settings save and come back after a reload; saving a product changes no quantity;
- the order drawer: Cancel order asks first, the tick box is ticked, and afterwards the drawer shows Cancelled and the timeline entry;
- the product page of a sold-out metal: the button is disabled and reads "Sold out", the swatch says so to a screen reader, and choosing a metal that can be bought brings "Add to cart" back;
- at 320, 390, 768, 1024, 1280 and 1440px wide: the list, the adjust control, the history and the product page have no sideways scroll, and no control is cut off;
- with the keyboard alone: a row can be adjusted from start to finish, the Committed list and the cancel dialog open and close, and focus is visible and returns to where it was;
- no uncaught errors and no `console.error`;
- take screenshots of the list, the adjust control open, the history, the product editor's Inventory block and the cancel dialog, on a desktop and a phone-sized viewport, and of a sold-out product page and a collection page with a "Sold out" card. Look at them.

### A server of your own

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the main checkout. Other sessions use ports in the 3100s. Don't stop a server another session started.
2. Copy `data/gemoire-admin.db*` from the main checkout into `C:/Users/aashu/gemoire-inventory/data/`. The checks write records and reset the demo data, so always use a copy, and take a fresh copy before the first-start check.
3. From the worktree: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
4. Sign in with any email and the password `demo123`, which works on a local server only. The email you type is the name the history shows.
5. When you finish, stop that server by PID. Remove the junction with `(Get-Item C:\Users\aashu\gemoire-inventory\node_modules).Delete()` **before** you delete anything else there. Then remove `.next` and `data`, and run `git worktree remove C:/Users/aashu/gemoire-inventory`. The branch `feat/inventory` stays.

A headless Chrome driver the other briefs used is `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sub\cdp3.mjs`. It is in a temp folder and may be gone; any DevTools driver will do. Wait for network idle before navigating away or closing Chrome: on `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.

## Commit

Commit by path. Add new files first. Three commits are easier to review than one:

1. `feat: count stock per metal and record every change in an inventory history`;
2. `feat: show sold out metals on the storefront and let the admin cancel an order`;
3. `feat: add the per-metal inventory list and adjustment history to the admin`.

Never commit anything in `data/`. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the measured result of each server and browser check, with the sizes you ran;
- which screenshots you looked at;
- where the one stock-changing function lives, how the history is stored, and how the starting balances are written once.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **Admin → Inventory works like Shopify's.** One row for each product in each metal, with Committed, Available and On hand, a search, tabs for low and out-of-stock rows, and a CSV export.
- **A history of every change.** Each sale, shipment, cancellation and manual change is written down with the date, who made it, the reason, the change and the new quantity. Nothing in the history can be edited or deleted.
- **Manual changes ask for a reason:** stock received, returned by customer, stock count correction, damaged, lost or stolen, sample or gift, or other.
- **Sold out on the site.** A metal with no stock shows "Sold out" and cannot be added to the bag. A product with "Continue selling when out of stock" switched on keeps selling, for made-to-order pieces.
- **Cancel order.** An order that has not shipped can be cancelled, and its pieces go back into stock unless you untick the box.

**Choices made for you, which can be changed**

- Every metal starts with the product's present stock number. A product that had 5 now has 5 in each metal. Count the real stock once and correct each row with "Stock count correction".
- Ring size and diamond size are not counted separately. A product has one SKU, not one per metal.
- "Low" means fewer than 5 Available. The number can be changed for each product.
- A new product starts with 0 in each metal unless you type a quantity. It used to start with 8.
- Stock is changed on the Inventory page only. The product page in the admin shows the quantities but does not change them, so every change has a reason.
- A sold-out product stays on its collection pages, with a "Sold out" label.
- Staff and Admin accounts can both change stock and cancel orders.
- A made-to-order piece sold with nothing in stock shows a negative Available, as in Shopify, until the finished piece is recorded as "Stock received".

**Not included**

- Unavailable and Incoming stock, purchase orders, transfers and several locations.
- Importing quantities from a file, and changing many rows at once.
- "Only 2 left" messages on the site, and emails when a piece is back in stock.
- Returns of shipped orders as a process of their own. A returned piece is recorded as a manual change with the reason "Returned by customer".

**One thing to know before relying on it**

On the live site the database is in temporary storage (README, "SQLite storage and Vercel"). Stock numbers and the history kept there can be lost when the site restarts or is redeployed. Move the database to permanent storage before using this for the real stock.
