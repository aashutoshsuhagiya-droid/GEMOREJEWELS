# Codex prompt: purchase orders from suppliers, received into stock per metal

Copy everything below the line into Codex or Claude.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root, except where this brief points you at `codex-prompt-inventory.md` for background.

## The request

The client also runs a Shopify store. They sent two screenshots of Shopify's Purchase orders section and asked for the same section in this admin. The screenshots are not in the repo. They show:

- **The list, empty:** "Purchase orders" as the title, an "All" view picker beside a "Search and filter" box, and in the middle "Manage your purchase orders", "Track and receive inventory ordered from suppliers." and a black **Create purchase order** button.
- **Create purchase order**, scrolled to its right-hand column: a card "Purchase order details" with **Estimated arrival** (a date, YYYY-MM-DD), **Reference number** (counter 0/255), **Note to supplier** (a text area, counter 0/5000), and two chips at the bottom, **Terms: None** and **Currency: USD $**. Under it a **Tags** card with an input and the counter 0/40. The left column (supplier, products, cost summary) is scrolled out of view.
- In Shopify's menu, Purchase orders sits under Products, after Inventory.

I asked the client three questions. Their answers are decided:

1. **Inventory gets Shopify's Incoming column.** Pieces ordered from a supplier and not received yet show as Incoming on Admin → Inventory, per product and metal.
2. **Suppliers are a saved list.** A purchase order picks a supplier, or creates one from inside the purchase order, as in Shopify. Suppliers are reused and can be edited.
3. **A purchase order reaches the supplier as a printable page.** The browser prints it or saves it as a PDF, and the client sends it on WhatsApp or by email themselves. No email is sent from the site.

How Shopify does it today, which I checked in Shopify's help on 2026-12-08: a purchase order is saved as a **Draft**, then **Marked as ordered** (this needs a second confirmation and cannot be undone). An ordered purchase order can still be edited: supplier, products and costs. Only a draft can be deleted. Receiving happens on a linked "inventory transfer", where each unit is **accepted** (it becomes Available), **rejected** (recorded, never Available) or cancelled. Partial receiving is allowed, shipment by shipment. Payment terms and currency belong to each purchase order, not to the supplier. Editing a supplier changes it on every purchase order that names it.

This site has one stock location and no transfers, so **receiving happens on the purchase order itself.**

## Read this first

**This builds on the inventory change, and that change was not finished when I wrote this.** On 2026-12-08 the inventory brief (`codex-prompt-inventory.md`) was being carried out, uncommitted, in the worktree `C:/Users/aashu/gemoire-inventory` on the branch `feat/inventory`, which still pointed at `bcd49e2`. Read its sections 1 and 2 for what Available, Committed, On hand and the history mean. "Before you start" says what to do if it is still not committed.

**I did not build or run this change.** I read `main` at `bcd49e2` and the uncommitted inventory work as it stood at 15:00 on 2026-12-08. Names below marked "at the time of writing" come from that uncommitted work and may have changed. Read the code as it is. Where it differs from what I describe, keep the behaviour this brief decides, and say what differed in your report.

Behaviour is decided. Layout, component structure, names and where code lives are yours, unless a section says otherwise.

## What the site does today

**On `main` (`bcd49e2`)**

- There are no suppliers and no purchase orders. Nothing in the admin records stock coming in, except a manual change of the product's single `stock` number.
- The admin menu is `adminNavGroups` in `src/components/admin/sidebar.tsx`. The "Catalog" group lists Products, Collections and Inventory (icon `box`).
- Records live in the SQLite file in `entity_store (kind, id, json, updated_at)` and `meta_store (key, json, updated_at)`. The generic route `src/app/api/admin/[resource]/route.ts` reads, rewrites and deletes every kind in its `entities` set, for any signed-in admin.
- `getAdminSession()` in `src/lib/admin-auth.ts` gives `{ email, name, role }`, with the role `Admin` or `Staff`. `middleware.ts` sends a visitor without the session cookie from `/admin/*` to `/login`, and `src/app/admin/layout.tsx` calls `requireAdmin()`.
- Order codes are worked out as the highest existing number plus one (`createStorefrontOrder`). Nothing keeps a counter.
- **Currencies.** `currencyOptions` in `src/lib/currency.ts` lists 92 currencies, and **INR is not one of them**. The store's base currency is USD. `formatCurrencyAmount(usdValue, currency, rates)` converts a USD amount into another currency, so it is wrong for an amount that is already in the supplier's currency.
- **Printing.** The invoice drawer's "Download PDF" (`printInvoice` in `src/components/admin/invoices.tsx`) calls `window.print()`. The `@media print` block near the end of `src/app/storefront.css` hides everything in the admin (`body:has(.admin-root) * { visibility: hidden; }`) and shows only `.admin-invoice-document` and any open drawer (`aside[role="dialog"]`).
- **Settings → Billing** holds `storeName`, `billing.gstin` and `billing.cin`. Settings has no store address.
- The product editor opens at `/admin/products/[slug]`.

**In the inventory work (at the time of writing)**

- Every product holds Available per metal in `AdminProduct.stockByMetal`. Committed is computed from open orders. On hand is Available plus Committed. `AdminProduct.stock` is the sum of the offered metals' Available, a negative counted as 0.
- `src/lib/inventory.ts` is a pure module with no runtime imports. It holds the row status rule, `inventoryRows`, `StockChange = { productId, metal, available, committed }`, `mergeStockChanges`, `applyStockChanges`, the adjustment check, `INVENTORY_EVENTS` and `csvSafeText`.
- `src/lib/inventory-store.ts` holds the server side:
  - `createInventoryLog(db)` creates the table `inventory_log` with `CREATE TABLE IF NOT EXISTS`. Its columns: `id, at, product_id, product_name, sku, metal, event, reason, note, order_id, order_code, actor`, then `available_change/after`, `committed_change/after` and `on_hand_change/after`.
  - `changeStock(db, event, changes)` is **the one function that changes stock.** It merges the changes, drops any whose `available` and `committed` are both 0, writes each product once and writes one history entry per product and metal. The "Committed after" is read back from the orders, so the caller writes the order first. It skips a product that no longer exists without a word.
  - `inventoryRows` lists a metal the product no longer offers only while its Available or Committed is not 0.
  - `startInventoryTracking` writes the Starting balance entries once, keyed `inventory-tracking-v1` in `meta_store`.
  - `inventoryList`, `adjustStock` and `inventoryHistory` serve the screens.
- `src/lib/admin-repository.ts` calls `ensureInventory(db)` on every `database()` call, so a server that was already running still gets the table. `resetDemoData()` clears `entity_store`, `meta_store` and `media_store`, clears the history, seeds, and writes the starting balances again.
- Screens: `src/components/admin/inventory-screen.tsx` (`/admin/inventory`, tabs All / Low / Out of stock, a Committed list per row, Adjust and History), `src/components/admin/inventory-history-screen.tsx` (`/admin/inventory/history`), and `src/components/admin/product-inventory-block.tsx` (the product editor's Inventory block). Routes: `/api/admin/inventory` and `/api/admin/inventory/history`.
- The rule that makes the history checkable: for every row of the inventory list, the newest history entry's "after" quantities equal what the list shows.

## What to build

### 1. Suppliers

- A supplier has a **Company** (required), and optionally a **Contact name**, **Email**, **Phone** and an address: **Address**, **Apartment, suite, etc.**, **City**, **State**, **PIN or postal code** and **Country**.
- Suppliers are managed from the **Supplier** card of a purchase order, as in Shopify. The card has a picker that searches suppliers by company, contact or city, an entry **Create new supplier**, and on a chosen supplier its details with **Edit** and **Change**. Creating and editing open a dialog.
- Editing a supplier changes it on every purchase order that names it, including the printable page of an ordered one.
- Two suppliers cannot have the same Company, compared without case and outer spaces.
- **Delete supplier** sits in the edit dialog. It is refused while any purchase order names the supplier, and the message names the first few of them.
- Payment terms and currency are not stored on the supplier. They belong to each purchase order.

### 2. A purchase order

Each purchase order has:

- **A number**: PO1, PO2, PO3 and so on, shown as "#PO1". A counter gives it when the purchase order is first saved. A number is never used twice, even after a draft is deleted.
- **A status**: Draft, Ordered, Partially received, Received or Closed.
- **Supplier**: one saved supplier. A draft may have none. Marking as ordered needs one.
- **Products**: lines, one product **in one metal** each, because stock is counted per product and metal. Each line has:
  - **Quantity**: a whole number from 1 to 100,000;
  - **Supplier SKU**: optional, up to 100 characters;
  - **Cost**: per piece, in the purchase order's currency, from 0 to 10,000,000 with up to two decimals;
  - **Tax %**: from 0 to 100 with up to two decimals, 0 unless typed;
  - the product's name and SKU and the metal, kept as text, so the line still reads after the product is renamed or deleted.
  One purchase order has at most one line per product and metal, and at most 200 lines.
- **Cost summary**: Subtotal ("n items"), Taxes, each cost adjustment, and the Total. All are worked out on the server:
  - a line's subtotal is Quantity × Cost;
  - a line's tax is its subtotal × Tax % ÷ 100, rounded to the hundredth, a half rounded up. 3 × 333.33 at 18% is 999.99 and 179.9982, so 180.00. 1 × 0.05 at 10% is 0.01;
  - **Cost adjustments**: up to 20, each a type and an amount from 0 to 10,000,000 with up to two decimals. The types are **Shipping**, **Customs duties**, **Insurance**, **Other fees**, which are added, and **Discount**, which is taken off;
  - Total is Subtotal + Taxes + the adjustments added − the discounts. A Total below 0 is refused.
  Keep money as whole hundredths, not as floating-point amounts.
- **Purchase order details**, as in the screenshot:
  - **Estimated arrival**: a real date, optional, and allowed in the past;
  - **Reference number**: optional, up to 255 characters, one line;
  - **Note to supplier**: optional, up to 5,000 characters, several lines;
  - **Terms**: None, Payment in advance, Cash on delivery, Payment on receipt, Net 7, Net 15, Net 30, Net 45, Net 60 or Net 90. None unless chosen;
  - **Currency**: USD unless chosen. The choices are the codes in `currencyOptions` plus INR. Amounts are shown in that currency and never converted.
- **Shipment**: **Shipping carrier** and **Tracking number**, each optional, up to 100 characters.
- **Deliver to**: an address for the supplier to deliver to, optional, up to 500 characters on several lines. A new purchase order starts with the Deliver to of the newest purchase order, so it is typed once.
- **Tags**: each up to 40 characters, at most 20, kept without duplicates (compared without case).
- **Timeline**: an entry for each thing that happened, with who and when: Created, Marked as ordered, Changed after ordering (what changed), Received (what was accepted and rejected), Closed.

### 3. What can be done, by status

| Action | Draft | Ordered | Partially received | Received | Closed |
| --- | --- | --- | --- | --- | --- |
| Edit details, supplier, costs, tags | yes | yes | yes | no | no |
| Add or remove lines, change quantities | yes | yes, see below | yes, see below | no | no |
| Mark as ordered | yes | | | | |
| Receive | | yes | yes | | |
| Close | | yes | yes | | |
| Delete | yes | | | | |
| Duplicate | yes | yes | yes | yes | yes |
| Print or save as PDF | yes | yes | yes | yes | yes |

- **Mark as ordered** asks first, says that it cannot be undone and that the quantities will show as Incoming, and then sets the status to Ordered. It is refused, with a message naming the line, when there is no supplier, there is no line, a line's product no longer exists, or a line's metal is not one the product offers.
- **Editing an ordered purchase order** (Ordered or Partially received). Every line already accepted or rejected keeps at least that quantity: its quantity cannot go below accepted + rejected, and a line with any accepted or rejected piece cannot be removed. A new line may be added, as long as its metal is one the product offers. A line's product and metal cannot change: remove the line and add another.
- **Receive** opens a screen with one row per line: the ordered quantity, what was accepted and rejected so far, what is still to come, and two inputs, **Accept** and **Reject**. Each row has **Accept all remaining**, and so does the screen. Accept + Reject on a row may not be more than what is still to come. A receive with nothing in it is refused. Receive as often as needed, shipment by shipment.
  - Accepted pieces become Available.
  - Rejected pieces are recorded on the purchase order and never become Available.
  - After a receive, the status is **Received** when every line's accepted + rejected equals its quantity, and **Partially received** otherwise.
- **Close** asks first, says how many pieces are still to come and that they will no longer show as Incoming, and then sets the status to Closed. It is for a supplier who will not send the rest. Received and Closed are final.
- **Duplicate** makes a new draft with the same supplier, lines (quantities as ordered, nothing received), costs, terms, currency, deliver to and tags, and a new number. It leaves out the dates, reference number, carrier, tracking number and timeline.
- **Delete** asks first. Only a draft can be deleted.

### 4. Incoming, and the history

- **Incoming** for a product and metal is what every Ordered or Partially received purchase order still has to come for it: quantity − accepted − rejected, added up. Drafts, Received and Closed purchase orders hold nothing. Incoming is computed from the purchase orders and never stored, like Committed.
- Incoming is not part of On hand and does not change what the storefront sells. A metal that is sold out stays sold out while pieces are Incoming.
- Every change to Incoming or Available caused by a purchase order goes through the one stock-changing function (`changeStock` at the time of writing), in the same transaction as the purchase order write, and writes one history entry per product and metal:

| What happened | Available | Committed | On hand | Incoming | Who |
| --- | --- | --- | --- | --- | --- |
| Purchase order placed (Mark as ordered) | 0 | 0 | 0 | +q | the admin |
| Purchase order changed (a quantity of an ordered purchase order changed, or a line added or removed) | 0 | 0 | 0 | ±q | the admin |
| Purchase order received | +accepted | 0 | +accepted | −(accepted + rejected) | the admin |
| Purchase order closed | 0 | 0 | 0 | −what was still to come | the admin |

- Each of these entries carries the purchase order's id and number, and a received entry says in its note how many were accepted and how many rejected ("3 accepted, 1 rejected").
- Every entry now has Incoming as a change and an "after" quantity. The entries written before this change have Incoming 0 and 0, which is right, because no purchase order existed then.
- **The checkable rule now covers four quantities:** for every row of the inventory list, the newest entry's Available, Committed, On hand and Incoming "after" values equal the row's. And every row's Incoming equals what the purchase orders still have to come for it.

### 5. Admin → Inventory, its history, and the product editor

- **Inventory list.** A column **Incoming** after On hand, as Shopify places it. Incoming above 0 can be opened like Committed. It lists the purchase orders that hold it: number (a link to the purchase order), supplier, quantity still to come and estimated arrival.
- A metal the product no longer offers stays a row, marked "No longer offered", while its Available, Committed **or Incoming** is not 0.
- The status rule and the tabs do not change. Incoming does not make a row In stock.
- The inventory CSV gets an Incoming column.
- **History.** Incoming, as the change and the quantity after it, next to the other three. An entry from a purchase order shows its number as a link to it. The "what happened" filter offers the four new events. The history CSV gets Incoming change, Incoming after and Purchase order columns.
- **The product editor's Inventory block** shows Incoming per metal beside the other three, read-only.

### 6. Admin → Purchase orders

**Menu.** "Purchase orders" in the "Catalog" group, after Inventory, at `/admin/purchase-orders`.

**The list.**

- With no purchase orders: the empty state from the screenshot, with "Manage your purchase orders", "Track and receive inventory ordered from suppliers." and **Create purchase order**.
- Otherwise one row per purchase order, newest number first. Columns: Purchase order (number, opens it), Supplier, Status, Received ("5 of 7", counting accepted + rejected of the quantity ordered), Total (in its own currency) and Estimated arrival.
- Tabs with counts: **All**, **Draft**, **Ordered** (Ordered and Partially received), **Received**, **Closed**. `?status=` opens a tab.
- A search box finds purchase orders by number, supplier, reference number, tag, or the name or SKU of a product on a line. 50 a page.
- **Create purchase order** in the page header.

**Create and edit** at `/admin/purchase-orders/new` and `/admin/purchase-orders/[id]`. Follow Shopify's two columns:

- **Left:** the Supplier card; the Products card; the Cost summary card with its cost adjustments; the Shipment card; the Timeline (on a saved purchase order).
- **Right:** Purchase order details (Estimated arrival, Reference number with its 0/255 counter, Note to supplier with its 0/5000 counter, and the Terms and Currency chips, each opening a choice); Deliver to; Tags with the 0/40 counter.
- **The Products card.** A search box finds products by name or SKU. A result shows the product's photo, name, SKU, a Draft or Archived badge, and one choice per metal it offers, each with its present Available and Incoming. Choosing a metal adds a line. A product and metal already on the purchase order is not offered twice. A line shows the product's photo, name, metal and SKU, then Supplier SKU, Quantity, Cost, Tax % and its total, and a remove button. On an ordered purchase order a line also shows accepted, rejected and to come.
- **Buttons:** **Save as draft** or **Save**; **Mark as ordered** on a draft; **Receive** and **Close** on an ordered one; and under **More actions**: **Duplicate**, **Print or save as PDF**, and **Delete** on a draft.
- Typing errors are shown at the field. A refused save says why, in words, and keeps what was typed. A save that worked shows a toast.
- Leaving with unsaved changes by a link, a reload or closing the tab asks first.

**Receive** at `/admin/purchase-orders/[id]/receive` (or a dialog, your choice), as section 3 describes. After saving, the admin is back on the purchase order, which shows the new numbers and the new status.

**The printable page.**

- Header: the store name, GSTIN and CIN from Settings → Billing; "Purchase order" and the number; the date it was marked as ordered; Estimated arrival; Terms; Currency; Reference number.
- **Supplier**: company, contact name, address, email, phone. **Deliver to**: the purchase order's Deliver to.
- The lines: product name, metal, SKU, Supplier SKU, quantity, cost, tax % and total. Then the cost summary and the Note to supplier.
- A draft prints with a clear **Draft** label.
- It fits an A4 page in portrait, a long list running over more pages with the table header repeated, and none of the admin's menus or buttons print.

**Who.** Admin and Staff can both do everything here.

## Data

Add these types (names are yours):

```ts
type Supplier = {
  id: string;
  company: string;
  contactName?: string; email?: string; phone?: string;
  address1?: string; address2?: string; city?: string; state?: string; postalCode?: string; country?: string;
  createdAt: string; updatedAt: string;
};

type PurchaseOrderStatus = "Draft" | "Ordered" | "Partially received" | "Received" | "Closed";

type PurchaseOrderLine = {
  id: string;
  productId: string; metal: Metal;        // the metal by the name metalChoices returns
  productName: string; sku: string;       // kept as text
  supplierSku?: string;
  quantity: number;                       // whole, 1..100,000
  cost: number;                           // whole hundredths of the purchase order's currency
  taxRate: number;                        // whole hundredths of a percent: 1800 is 18%
  accepted: number; rejected: number;     // whole, 0 on a draft
};

type PurchaseOrder = {
  id: string; number: number;             // shown as "#PO" + number
  status: PurchaseOrderStatus;
  supplierId?: string;
  lines: PurchaseOrderLine[];
  adjustments: Array<{ type: "Shipping" | "Customs duties" | "Insurance" | "Other fees" | "Discount"; amount: number }>;
  currency: string; terms: string;
  estimatedArrival?: string;              // YYYY-MM-DD
  referenceNumber?: string; noteToSupplier?: string;
  carrier?: string; trackingNumber?: string; deliverTo?: string;
  tags: string[];
  timeline: Array<{ at: string; actor: string; text: string }>;
  createdAt: string; orderedAt?: string; updatedAt: string;
};
```

Totals are worked out from these whenever they are needed, on the server and in the screens, with the same function. They are not trusted from a request.

Three pieces need a home:

- **The purchase order module.** A pure module (for example `src/lib/purchase-orders.ts`), with no runtime imports, like `src/lib/inventory.ts`: the checks of a supplier, of a draft, of marking as ordered, of an edit to an ordered purchase order, of a receive and of a close; the totals and their rounding; the status after a receive; Incoming from a list of purchase orders; the Incoming changes an edit causes; the number as text. The server, the screens and the tests all use it. Nothing else decides these.
- **The stock side** goes through the one stock-changing function, extended for Incoming (see the traps).
- **Storage.** Suppliers, purchase orders and the number counter live in the same SQLite file. Two ways fit: `entity_store` kinds that are **not** in the generic route's `entities` set and not in `EntityName`, or tables of their own created the way `inventory_log` is, so a server that was already running gets them. Either way, the generic `[resource]` route does not know them, and **Reset demo data** clears them and the counter.

## Rules the server enforces

The browser's checks are a convenience. Each of these holds for every write, including a hand-made request. Run each change in one transaction (`.immediate()`), and read the stored records inside it.

1. **Sessions.** Every new route answers 401 without an admin session, before reading the body. Admin and Staff may both use every route.
2. **The fields** of a supplier and a purchase order are checked as sections 1 and 2 say: required fields, lengths, one-line texts without control characters (the note to supplier and deliver to may have line breaks), real dates, a currency from the list, terms from the list, whole numbers and hundredths in range, at most one line per product and metal, a total not below 0.
3. **Stale writes.** Every write to a saved purchase order sends the `updatedAt` it was loaded with. When the stored one differs, the write is refused with 409 and the current purchase order, and nothing changes. This stops a double click on Receive from accepting twice and an old tab from undoing a newer save.
4. **Status.** Each action is refused unless the purchase order's stored status allows it (section 3). Marking as ordered twice, receiving a Received purchase order and closing a Closed one write nothing.
5. **Lines of an ordered purchase order** follow section 3: never below accepted + rejected, no removing a line with a received or rejected piece, no changing a line's product or metal, a new line only in a metal the product offers.
6. **Receive**: whole numbers from 0, Accept + Reject on a line not more than what it still has to come, at least one piece in the request, only lines of that purchase order. A received piece's product must still exist (rule 8 makes sure it does).
7. **The stock entries** of section 4 are written in the same transaction as the purchase order change, and only through the one stock-changing function. Nothing else writes `stockByMetal`, `stock` or the history.
8. **Deleting a product** is refused while any Ordered or Partially received purchase order still has pieces to come for it. The message names those purchase orders. A product on a draft only may be deleted; the draft's line then says "This product was deleted", and marking that draft as ordered is refused until the line is removed.
9. **Suppliers**: no two with the same Company; a supplier named by a purchase order cannot be deleted.
10. **Numbers** come from a counter in the same transaction as the first save, never from "highest + 1".
11. **Reset demo data** clears suppliers, purchase orders and the counter, as well as the history.

## Traps

Each of these comes from reading the code.

1. **`changeStock` drops a change whose Available and Committed are both 0** (at the time of writing). "Purchase order placed", "changed" and "closed" change only Incoming, so they would be dropped without a word. Extend `StockChange` with `incoming`, keep it in the merge and the filter, and read the "Incoming after" back from the purchase orders the way Committed is read back from the orders. That means the caller writes the purchase order first.
2. **Adding columns to a table that exists.** `CREATE TABLE IF NOT EXISTS inventory_log` does nothing on a database that already has the table, so new columns there never appear. Add them with `ALTER TABLE … ADD COLUMN … DEFAULT 0` when `PRAGMA table_info(inventory_log)` lacks them, from the same per-call hook as `ensureInventory`, so a server that was already running gets them too.
3. **A running server keeps its database handle.** `database()` returns `global.__gemoireDb` after the first call. A table or a one-time step added only to the first-open branch does not exist on a server that was already running.
4. **Don't reuse `order_id` and `order_code` for purchase orders.** The history screen reads them as a customer order and links them to Admin → Orders. Give the purchase order its own two columns.
5. **`inventoryRows` drops a no-longer-offered metal whose Available and Committed are 0.** A metal removed while pieces are still to come must stay a row, or receiving into it puts pieces where no row shows them.
6. **`changeStock` skips a product that no longer exists.** A receive for a deleted product would mark pieces accepted and change no stock. Rule 8 prevents that. Check for it anyway inside the receive, and refuse.
7. **Old metal names.** Key every quantity by the name `metalChoices` returns ("18K Yellow Gold"), never by a stored string such as "18ct Yellow Gold".
8. **Money in floating point.** 0.1 + 0.2 is not 0.3. Keep whole hundredths and round once, per line, as section 2 says.
9. **INR is not in `currencyOptions`**, and `formatCurrencyAmount` converts from USD. Add INR to the purchase order's own list of currencies, not to `currencyOptions`, which drives the storefront's currency picker. Show amounts with `Intl.NumberFormat` and the purchase order's currency code.
10. **Printing in the admin prints nothing by default.** The `@media print` block in `storefront.css` hides everything in `.admin-root` except the invoice document and open drawers. The printable page needs its own print rule. Check the printed result in headless Chrome (`Page.printToPDF`), not only the screen.
11. **Admin CSS from the storefront.** `globals.css` gives every admin button, input and select a minimum height and styles every `<summary>` as a storefront accordion row. Small controls (the Terms and Currency chips, the remove button on a line) need their own size.
12. **Tests load `src/lib/*.ts` straight into Node.** Node does not resolve `@/…`. Keep the purchase order module free of runtime imports, and hand it what it needs (the offered metals, the list of currencies) as arguments.
13. **CSV cells that start with `=`, `+`, `-` or `@`** run as formulas in spreadsheet programs. The history CSV now carries purchase order numbers and receive notes. Keep using `csvSafeText` for text cells, and leave number cells as numbers.
14. **Server HTML.** React writes `<!-- -->` between text nodes. Strip it before matching page HTML in a check.
15. **Other changes in progress in the same files.**
    - The admin is being restyled on `feat/admin-ui-responsive` (worktree `C:/Users/aashu/gemoire-admin-ui`, uncommitted on 2026-12-08). It edits `sidebar.tsx`, `shell.tsx`, `src/app/admin/layout.tsx`, `data-table.tsx`, `orders.tsx`, `invoices.tsx` and `globals.css`, and adds `src/app/admin/admin.css` and a bottom navigation.
    - A collection editor is on `feat/collection-editor` (four commits on `bcd49e2`, not merged). It changes how product writes are checked in `admin-repository.ts` and the generic route.
    - The inventory change itself touches `admin-repository.ts`, the generic route and the screens named above.

    Put the new screens, routes and the module in new files. Keep every edit to a shared file small and in one place: one line in `adminNavGroups`, and short, marked additions in `admin-repository.ts`, `inventory.ts`, `inventory-store.ts` and the inventory screens.

## Leave these as they are

- The storefront. Incoming is never shown to shoppers, and a sold-out metal stays sold out until pieces are received.
- The product's `cost` field. Receiving does not change it.
- Orders, checkout, invoices, refunds, discounts and reports.
- The inventory status rule, the adjustment reasons, and everything else the inventory change decided.
- The three domain tests that already failed before the inventory change ("currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones"). Don't fix them.

## Before you start

1. In the main checkout (`C:/Users/aashu/OneDrive/Desktop/gemore jewels`) run `git status --short`, `git branch --show-current`, `git log --oneline -5 --all` and `git worktree list`. Other sessions work in this checkout and its worktrees. Don't touch their uncommitted files.
2. **Find the inventory change.** If `main` has `src/lib/inventory-store.ts`, the inventory change is merged: start from `main`. Otherwise, if `git log --oneline main..feat/inventory` lists its commits, start from `feat/inventory`, and say in your report that this branch must be merged after it. **If neither, stop.** Tell the user that the inventory change is not committed yet and that this brief builds on it.
3. Work in a checkout of your own, outside OneDrive: `git worktree add -b feat/purchase-orders C:/Users/aashu/gemoire-purchase-orders <the base from step 2>`.
4. In PowerShell: `New-Item -ItemType Junction -Path C:\Users\aashu\gemoire-purchase-orders\node_modules -Target "C:\Users\aashu\OneDrive\Desktop\gemore jewels\node_modules"`.
5. Record a baseline in the new worktree with `npm run typecheck` and `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. On `main` at `bcd49e2` it was 70 tests with the 3 failures named above. The inventory change adds its own tests.
6. Read `src/lib/inventory.ts`, `src/lib/inventory-store.ts`, the inventory screens and the inventory parts of `admin-repository.ts` and the generic route. Compare them with "In the inventory work" above, and note every difference for your report.

## Verify

### Static

`npm run typecheck` is clean. New tests go in `tests/domain.test.mjs` directly after the last inventory test (at the time of writing, "a typed text cell cannot run as a formula in an exported CSV"), not at the end of the file. They cover at least:

- **totals**: a line's subtotal and tax, the two rounding examples in section 2, the adjustments with a discount, the total, and a total below 0 refused;
- **fields**: each limit of section 2 on both sides (0 and 1 and 100,000 and 100,001 for a quantity, 0.001 refused as a cost, 100.01 refused as a tax, 255 and 256 characters for a reference number, 40 and 41 for a tag, 21 tags), a currency not on the list, INR accepted, a date that is not real, a second line for the same product and metal;
- **suppliers**: Company required, a duplicate Company in another case refused, a bad email refused;
- **mark as ordered**: no supplier, no line, a deleted product, a metal not offered, each refused; a draft passes;
- **edits after ordering**: a quantity below accepted + rejected, removing a line with a received piece, changing a line's metal, each refused; a new line and a higher quantity pass, with the Incoming changes they cause;
- **receive**: Accept + Reject above what is to come, a negative number, a fraction, an empty receive, each refused; the status after a partial and after a full receive;
- **Incoming**: counted from Ordered and Partially received purchase orders only, per product and metal, as quantity − accepted − rejected;
- **status actions**: each action against each status, matching the table in section 3;
- **the files, read as text**: the generic route's `entities` set has no supplier or purchase order kind; the stock-changing function keeps a change with only Incoming in it; the new routes check the session before reading the body.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo it. List the breakages and results in your report.

### Server checks

On a production build with a fresh copy of the database (see "A server of your own"), with `curl` or a Node script. After every step that changes anything, run one script that checks **the rule from section 4** (each inventory row's newest entry equals its four quantities, and its Incoming equals what the purchase orders still have to come), that every purchase order line has accepted + rejected ≤ quantity, and that every product's `stock` is the sum of its offered metals' Available, a negative counted as 0.

The expected numbers assume the inventory change's first start on the local database as I found it: Aaria East-West Oval (`prod-002`, `GM-AAR-002`) in 18K Rose Gold at 5 Available, 0 Committed, 5 On hand, and Kavya Cushion Glow in 18K White Gold at 1 / 2 / 3. If yours differ, note the starting numbers and work out the expected ones from them. Four numbers written as 5 / 0 / 5 / 0 are Available / Committed / On hand / Incoming.

- without a session, every new route answers 401;
- on first start every inventory row's Incoming is 0, and the history's existing entries read Incoming 0;
- create the supplier "Mehta Casting Works" in Surat. A second "mehta casting works " is refused. A bad email is refused;
- create a draft in INR with that supplier: Aaria East-West Oval in 18K Rose Gold, 4 at 1,200.50, tax 3%; Kavya Cushion Glow in 18K White Gold, 2 at 850.00, tax 3%; Shipping 40.00. It is #PO1. The cost summary reads Subtotal ₹6,502.00 (6 items), Taxes ₹195.06, Shipping ₹40.00, Total ₹6,737.06. Incoming is still 0 on both rows and no history entry is written;
- refused, each with a message and nothing written: a third line for Aaria East-West Oval in 18K Rose Gold; a quantity of 0; a cost of 1.001; Discount 99,999 (total below 0); a currency "XYZ"; a save with a stale `updatedAt` (409);
- create a second draft and delete it. The next new purchase order is #PO3, not #PO2;
- mark #PO1 as ordered: Aaria 18K Rose Gold reads 5 / 0 / 5 / 4 and Kavya 18K White Gold 1 / 2 / 3 / 2, with two "Purchase order placed" entries naming the signed-in email and #PO1. Marking it again is refused and writes nothing;
- change Kavya's quantity to 3: Incoming 3, one "Purchase order changed" entry with Incoming +1, and the total is ₹7,612.56;
- receive 3 accepted and 1 rejected on Aaria, and 1 accepted on Kavya: Aaria reads 8 / 0 / 8 / 0 and its product's `stock` is 23; Kavya reads 2 / 2 / 4 / 2. The status is Partially received, the list shows "5 of 7", and the Aaria entry's note says "3 accepted, 1 rejected". Sending the same request again with the old `updatedAt` is refused with 409 and changes nothing;
- refused: accepting 3 on Kavya (2 to come); lowering Aaria's quantity to 3 (4 already accepted or rejected); removing the Aaria line;
- delete the Kavya Cushion Glow product: refused, naming #PO1;
- close #PO1: Kavya reads 2 / 2 / 4 / 0, one "Purchase order closed" entry with Incoming −2, status Closed. Closing again, receiving and editing lines are all refused;
- an order placed through `POST /api/checkout` while pieces are Incoming behaves as before: Incoming does not let a sold-out metal be bought;
- deleting "Mehta Casting Works" is refused while #PO1 names it. A new supplier with no purchase orders can be deleted;
- remove a metal from a product while an ordered purchase order still has pieces to come in it: the row stays, "No longer offered", and receiving into it works;
- duplicate #PO1: a new draft with the same supplier, lines and costs, nothing received, a new number, no reference number or timeline;
- the history route filters by each of the four new events, and the CSV has the Incoming and purchase order columns;
- the generic `[resource]` route does not answer for suppliers or purchase orders;
- "Reset demo data" (Admin role): no suppliers, no purchase orders, the next number is #PO1 again, and the history holds only the starting balances.

### Browser checks

In headless Chrome, signed in to the admin:

- the menu shows Purchase orders after Inventory; with none, the list shows the empty state and its button;
- create, from the screen alone, a supplier and a purchase order with two lines in two metals, the cost adjustments, terms and INR; the counters count; mark it as ordered through its confirmation; receive in two goes; close it. After each step the screen shows the right numbers and status without a reload, and a toast confirms it;
- a refused action shows its message in words and changes nothing on screen;
- Admin → Inventory shows the Incoming column, the purchase order list behind an Incoming number, and the "No longer offered" row from the server checks; the History shows the new entries in order with links to the purchase order;
- the product editor's Inventory block shows Incoming;
- leaving the editor with unsaved changes asks first;
- print the purchase order to PDF with `Page.printToPDF`: the supplier, deliver to, lines and totals are there, no menu or button is, a long list carries over pages with its header repeated, and a draft says Draft;
- at 320, 390, 768, 1024, 1280 and 1440px wide: the list, the editor, the receive screen and the supplier dialog have no sideways scroll and no control is cut off;
- with the keyboard alone: a supplier can be created, a line added, a purchase order marked as ordered and received, and every dialog opens and closes with focus visible and returning to where it was;
- no uncaught errors and no `console.error`;
- take screenshots of the empty list, the full list, the editor (both columns), the supplier dialog, the receive screen and the inventory list with Incoming, on a desktop and a phone-sized viewport, and of the printed PDF's first page. Look at them.

### A server of your own

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the main checkout. Other sessions use ports in the 3100s. Don't stop a server another session started.
2. Copy `data/gemoire-admin.db*` from the main checkout into `C:/Users/aashu/gemoire-purchase-orders/data/`. The checks write records and reset the demo data, so always use a copy, and take a fresh copy before the first-start check.
3. From the worktree: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
4. Sign in with any email and the password `demo123`, which works on a local server only. The email you type is the name the history and the timeline show.
5. When you finish, stop that server by PID. Remove the junction with `(Get-Item C:\Users\aashu\gemoire-purchase-orders\node_modules).Delete()` **before** you delete anything else there. Then remove `.next` and `data`, and run `git worktree remove C:/Users/aashu/gemoire-purchase-orders`. The branch `feat/purchase-orders` stays.

A headless Chrome driver the other briefs used is `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sub\cdp3.mjs`. It is in a temp folder and may be gone; any DevTools driver will do. Wait for network idle before navigating away or closing Chrome: on `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.

## Commit

Commit by path. Add new files first. Three commits are easier to review than one:

1. `feat: add suppliers and purchase orders, with Incoming stock in the inventory history`;
2. `feat: add the purchase order list, editor, receiving and printable page to the admin`;
3. `feat: show Incoming on Admin → Inventory, its history and the product editor`.

Never commit anything in `data/`. Don't push.

## Report

In your final message give:

- the diff;
- the base you started from (`main` or `feat/inventory`, with its commit);
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the measured result of each server and browser check, with the sizes you ran;
- which screenshots you looked at;
- how suppliers and purchase orders are stored, how the number counter works, and how the stock-changing function was extended for Incoming.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief (including the inventory code compared with "In the inventory work"), and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **Admin → Purchase orders works like Shopify's.** Create a purchase order for a supplier, with the pieces, metals, quantities, costs, tax, shipping and other charges, payment terms and currency. Save it as a draft, then mark it as ordered.
- **A saved list of suppliers.** Pick a supplier, or add one from inside the purchase order. Changing a supplier's details changes them on every purchase order.
- **Receiving.** When pieces arrive, accept them (they go into stock) or reject them, as often as needed. The purchase order shows what has arrived and what is still to come.
- **Incoming on the Inventory page.** Pieces ordered and not received yet show as Incoming for each product and metal, with the purchase orders behind them. Every order placed, change, receipt and closing is written into the inventory history.
- **A printable purchase order** that the browser can save as a PDF, to send to the supplier on WhatsApp or by email.

**Choices made for you, which can be changed**

- Purchase orders are received directly, because the site has one stock location. Shopify does it through a separate "transfer".
- Each line is a product in one metal, because stock is counted per metal. Ring size and diamond size are not on the purchase order. Write them in the Supplier SKU or the note.
- Payment terms: None, Payment in advance, Cash on delivery, Payment on receipt, and Net 7 to Net 90.
- Amounts stay in the purchase order's currency (INR can be chosen) and are not converted to dollars.
- Cost adjustments: Shipping, Customs duties, Insurance, Other fees and Discount.
- Once ordered, quantities can still be raised or lowered, but not below what has already arrived.
- A closed or fully received purchase order cannot be changed. Duplicate it to order the same pieces again.
- A product with pieces still to come cannot be deleted.
- Staff and Admin accounts can both create, receive and close purchase orders.

**Not included**

- Emailing a purchase order from the site.
- Transfers between locations, and several locations.
- Importing a purchase order from a file, or scanning barcodes.
- Recording payments to suppliers.
- Changing a product's cost when a purchase order is received.
- Telling shoppers when a sold-out piece is expected back.

**One thing to know before relying on it**

On the live site the database is in temporary storage (README, "SQLite storage and Vercel"). Purchase orders, suppliers and stock numbers kept there can be lost when the site restarts or is redeployed. Move the database to permanent storage before using this for real purchasing.
