# Codex prompt: Discounts like Shopify's, from the admin to the bag

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. The admin under `/admin` is styled with Tailwind 3 utilities. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. Prices are in USD. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client also runs a Shopify store. They sent seven screenshots of Shopify's Discounts section and asked for ours to work the same way, "best way". The screenshots are not in the repo. They show the following.

**1. Discounts, with no discounts yet**

- At the top left, a discount icon and "Discounts". At the top right, a quiet "Export" button (greyed out, with an export icon) and a black "Create discount" pill.
- One large white card with an illustration (a coupon with a % sign, cut by scissors), then "Manage discounts and promotions" in bold, then "Add discount codes and automatic discounts that apply at checkout. You can also use discounts with compare at prices.", then a black "Create discount" pill.
- Under the card, a link: "Learn more about discounts".

**2. "Select discount type", a dialog over the dimmed page**

- The title "Select discount type", and a round × button at the top right.
- Rows separated by hairlines. Each row has an icon, a title, a grey line under it, and a › at the right:
  - Amount off products: "Discount specific products or collections of products"
  - Buy X get Y: "Discount specific products or collections of products"
  - Amount off order: "Discount the total order amount"
  - Free shipping: "Offer free shipping on an order"
- Then a section for Shopify apps: "Google & YouTube", and "google-discounts".
- "Cancel" at the bottom right.

**3. Create discount: Amount off products**

- At the top left, a round back button (‹), then a tag icon and "Discounts". Then the heading "Create discount", about 32px.
- A main column of about 950px and a right column of about 350px, on a 1920px screen.
- The main column has headings outside the cards, each followed by a card:
  - **"Amount off products"**: "Method", a segmented switch "Discount code | Automatic discount". Then "Discount code", with a "Generate random code" link at the right of the label, the field, and the hint "Customers must enter this code at checkout."
  - **"Discount value"**: a select "Percentage" beside a value field that ends in "%" with − and + buttons. Then "Applies to", a select "Specific collections". Then a search field "Search collections" and a "Browse" button.
  - **"Eligibility"**: a select "All customers".
  - **"Minimum purchase requirements"**: three radios: "No minimum requirements", "Minimum purchase amount ($)" and "Minimum quantity of items".
  - **"Maximum discount uses"**: two check boxes. "Limit number of times this discount can be used in total", and "Limit to one use per customer", with the hint "Tracked by email or phone number used at checkout."
  - **"Combinations"**, with a ⊕ button at the right of the heading. Its card reads "This discount won't combine with other product, order, or shipping discounts in the customer's cart."
  - **"Schedule"**: one field reading "Dec 8 at 9:39 PM", with "GMT+5:30" inside it at the right, and a "+ Set end date" pill.
- The right column has no card, only hairlines between its parts:
  - "No discount code yet", with "Code" under it;
  - "Type": "Amount off products", and under it a tag icon and "Product discount";
  - "Details", a bullet list: "All customers", "For Online Store", "No minimum purchase requirement", "No usage limits", "Can't combine with other discounts", "Active from today";
  - "Sales channel access", with a check box "Allow discount to be featured on selected channels";
  - "Tags", a field holding an "⊕ Add tags" chip.

**4. Create discount: Buy X get Y**

The same page, with this "Discount value" card instead:

- "Customer buys": radios "Minimum quantity of items" and "Minimum purchase amount". Then "Quantity" (a field with − and +) beside "Any items from" (a select, "Specific products"), and under them "Search products" with "Browse".
- "Customer gets": the line "Customers must add the quantity of items specified below to their cart." Then "Quantity" and "Any items from", and "Search products" with "Browse".
- "At a discounted value": radios "Percentage" (with a % field and − +), "Amount off each" and "Free".
- A divider, then a check box "Set a maximum number of uses per order".

This page has no "Minimum purchase requirements" section, and no "No minimum purchase requirement" bullet. The other sections are as on page 3.

**5, 6 and 7. Create discount: Free shipping**

The same page three times. The breadcrumb icon and the Type icon are a delivery truck, and the Type reads "Free shipping" over "Shipping discount". The first card after the code is **"Countries"**: radios "All countries" and "Selected countries", then "Shipping rates" with a check box "Exclude shipping rates over a certain amount". The Details add "For all countries".

**Not part of the request:** Shopify's own dark sidebar, its floating "Work with Sidekick" bar (Shopify's AI assistant), the Google & YouTube apps, and "Sales channel access", since this site has only one place to sell. No screenshot shows the Amount off order page. Build it from the same parts (section 6).

### What the client decided

I asked three questions. The answers are decided:

1. **Free shipping stays a type, without the country part.** Checkout here asks no country, and shipping is free on every order today (section "What the site does today"). So the Countries card and the shipping rate limit are left out. A Free shipping discount removes any shipping charge. It saves nothing while shipping stays free, and its page says so.
2. **Discounts combine as on Shopify.** One bag can hold up to 5 codes plus the automatic discounts. Each discount's Combinations section says which other kinds of discount it may be used with. When two can't be combined, the bag keeps the one that saves more and says why. Orders and invoices list every discount used.
3. **Eligibility offers all three: All customers, Specific customer segments, and Specific customers.** This site has no customer sign-in, so a customer is known by the email typed at checkout. A segment is a customer tag from Admin → Customers (today: VIP, Repeat, Proposal-Season). A code limited to customers is checked against the email at checkout. Until then the bag says it will be checked there.

## Read this first

**I did not build or run this change.** On 2026-12-08 I read `67ecd7d` (the merge of the collection editor into the inventory and purchase order work), the `main` checkout, and a copy of the local database. Everything under "What the site does today" comes from that. I measured the test baseline on `67ecd7d`.

The new commit `d89093b` on `feat/product-editor` landed while I was writing. It changes only the product editor, and I did not read it beyond its file list.

Where this brief and the code disagree, keep the behaviour this brief does not mention, follow the brief where it speaks, and list every difference in your report. Exact spacing, icon drawings, how components are split, names and where code lives are yours, unless a section says otherwise.

## What the site does today

- **Admin → Discounts** (`src/app/admin/discounts/page.tsx` → `src/components/admin/repository-discounts-screen.tsx`) is one screen: a "New discount" form beside a table.
  - The form has Code, a type (percentage, fixed USD, or free shipping), the value, a scope (Site-wide, one collection or one product), an expiry date, and a usage cap.
  - The table shows Code, Type, Scope, Expiry, Usage and Status, with a Copy button. There is no edit and no delete.
  - On `67ecd7d` the collection choices leave out the built-in pages, because a built-in page's products are not in `product.collectionIds`.
- **The record** is `Discount` in `src/shared/admin-types.ts`: `{ id, code, type: "percentage" | "fixed" | "shipping", value, scope: "sitewide" | "category" | "product", scopeId?, expiresAt: "YYYY-MM-DD", usageCount, usageCap, status: "active" | "scheduled" | "expired" }`. Discounts are written through the generic `src/app/api/admin/[resource]/route.ts`, which only checks that some fields are present and that `usageCap` is at least 1.
- **The server** prices a code in `discountForSelections` in `src/lib/admin-repository.ts`:
  - one code per order;
  - the code must have the stored status "active";
  - the expiry date is read as the start of that day in UTC, so a code dated 2026-12-31 stops at 2026-12-31 00:00 UTC;
  - `usageCount` must be under `usageCap`;
  - a percentage or a fixed amount comes off the subtotal of the lines in scope, at most that subtotal, **rounded to whole dollars**;
  - a shipping code makes shipping free.
- **Orders.** `createStorefrontOrder` prices the bag again inside one transaction. GST is charged on the subtotal less the discount. Shipping is `0` when the code is a shipping code or the discounted subtotal is at least `freeShippingThreshold`, and `16` otherwise. The order gets `discountCode` and `discountAmount`, the invoice copies them, and the code's `usageCount` goes up by 1.
- **The bag.**
  - `src/components/commerce/cart-store.tsx` holds one `promotion`. Every change to the bag (add, quantity, remove) clears it. The bag lives only in React state, so a reload empties it.
  - The bag page (`src/app/cart/page.tsx`) has a "Promo code" field that calls `POST /api/discounts/validate`.
  - The drawer (`cart-drawer.tsx`) shows the applied code and has no field.
  - Checkout (`src/app/checkout/page.tsx`) shows "<code> applied · $x off" and "Order subtotal". It sends `discountCode` to `POST /api/checkout`. It shows no GST and no shipping line.
- **Shipping is always free.** The local database has `freeShippingThreshold: 26`, and its cheapest product costs $85. Checkout's delivery step reads "Express delivery · complimentary" and "Standard delivery · complimentary". It asks for an address, a city and a postcode, but no country. None of the 60 local orders paid shipping, and none used a code.
- **The local database** (`data/gemoire-admin.db`) has two discounts:
  - `GEMOIRE-10`: 10% site-wide, expiry 2026-12-31, 34 of 100 used;
  - `SHIPWITHCARE`: shipping, expiry 2027-01-31, 18 of 50 used.

  It also has 49 products (45 active, 4 draft), 80 customers (9 tagged VIP, 17 Repeat, 8 Proposal-Season) and four collection records: `aaria`, `kavya`, `mira` and `ready-to-ship`. **The record `ready-to-ship` has the same id and slug as the built-in page `ready-to-ship`.** It is that page's own record.
- **Other readers of `Discount`** (on `67ecd7d`):
  - **The welcome offer** (`src/lib/welcome-offer.ts`, `welcome-offer-screen.tsx`, `src/app/api/storefront/welcome-offer/route.ts`, the `welcome-offer` branch of the generic route, `src/app/layout.tsx`) chooses one code. It reads `status`, `expiresAt`, `usageCount`, `usageCap`, `type` and `value`. The bag applies the claimed code by itself, and the popup shows "10% off", "$50.00 off" or "Free shipping".
  - **The homepage offers band** (`src/components/marketing/gemoire-specials.tsx`) looks up `GEMOIRE-10` and `SHIPWITHCARE` by code and prints "valid until" from `expiresAt`.
  - **The dashboard** (`src/app/admin/page.tsx`) counts "Discount usage above 80%" and "Discounts expiring in 7 days".
  - **`removeCollection`** in `admin-repository.ts` refuses to delete a collection a code is tied to.
  - The Activity page loads the discounts.
  - `ConnectedDiscountsScreen` in `connected-admin-screens.tsx` is an older screen that nothing uses.
  - The invoice page and the admin invoice view print "Discount · <discountCode>".
  - The admin order drawer (`orders.tsx`) shows no discount at all.
- **Collections a discount can name** (on `67ecd7d`):
  - A collection record's products are the products whose `collectionIds` include its id. `reconcileMembership` keeps this true for manual and automatic collections.
  - A built-in page's products come from its rule: `adminRepository.builtInProductIds(slug)` (`selectBuiltInProducts` over the active products).
  - `src/lib/collection-admin.ts` `collectionListRows()` lists both.

## What to build

### 1. The discount record

Replace `Discount` with a record that holds what Shopify's form holds. This shape works. The names are yours.

```ts
type DiscountType = "amount-off-products" | "buy-x-get-y" | "amount-off-order" | "free-shipping";
// A built-in page is named by its slug, any other collection by its record's id. Never by a bare string:
// the record "ready-to-ship" and the built-in page "ready-to-ship" share one.
type CollectionRef = { builtIn: string } | { id: string };
type DiscountItems = { kind: "products"; productIds: string[] } | { kind: "collections"; collections: CollectionRef[] };
type Discount = {
  id: string;
  type: DiscountType;                    // fixed once saved
  method: "code" | "automatic";          // fixed once saved
  code: string;                          // code method: stored in capitals. Automatic: ""
  title: string;                         // automatic: shown to shoppers. Code method: ""
  value?: { kind: "percentage"; percent: number } | { kind: "fixed"; amount: number; oncePerOrder: boolean };
  appliesTo?: DiscountItems;             // amount off products
  buys?: { requirement: "quantity"; quantity: number; items: DiscountItems }
       | { requirement: "amount"; amount: number; items: DiscountItems };
  gets?: { quantity: number; items: DiscountItems; maxUsesPerOrder: number | null;
           value: { kind: "percentage"; percent: number } | { kind: "amount-off-each"; amount: number } | { kind: "free" } };
  eligibility: { kind: "all" } | { kind: "segments"; tags: string[] } | { kind: "customers"; customerIds: string[] };
  minimum: { kind: "none" } | { kind: "amount"; amount: number } | { kind: "quantity"; quantity: number }; // not for buy X get Y
  usageLimit: number | null;             // code method only
  oncePerCustomer: boolean;              // code method only
  combinesWith: { product: boolean; order: boolean; shipping: boolean };
  startsAt: string;                      // ISO, UTC
  endsAt: string | null;                 // ISO, UTC, after startsAt
  tags: string[];                        // the admin's own labels, never shown to shoppers
  used: number;                          // orders placed with it. Only checkout changes it
  createdAt: string; editedAt: string;   // editedAt changes on admin saves only
  baseCurrency: "USD";
};
```

- **Kinds.**
  - Amount off products and Buy X get Y are **product discounts**.
  - Amount off order is an **order discount**.
  - Free shipping is a **shipping discount**.
- **Status** is worked out, never stored:
  - **Scheduled** while now < `startsAt`;
  - **Expired** once now ≥ `endsAt`;
  - otherwise **Active**.
- **What a save accepts.** Anything else is refused at its field, with a message:

  | Field | Accepted |
  |---|---|
  | Code | 3 to 40 characters: letters, digits, `-` and `_`. Stored in capitals. Unique among all discounts, whatever the case and whatever their status. |
  | Title (automatic) | 1 to 80 characters, one line, plain text. |
  | Percentage | More than 0 and at most 100, with up to 2 decimals. |
  | Amounts (USD) | More than 0 and at most 1,000,000, with up to 2 decimals. |
  | Quantities | Whole numbers from 1 to 100. |
  | Products or collections in one list | 1 to 100, each one that exists. |
  | Specific customers | 1 to 100 customers that exist. |
  | Segments | 1 to 20 tags, each 1 to 40 characters. |
  | Usage limit | A whole number from 1 to 1,000,000, or none. |
  | Max uses per order (buy X get Y) | A whole number from 1 to 100, or none. |
  | Admin tags | Up to 20, each 1 to 40 characters. |
  | Dates | `startsAt` is a valid date. `endsAt` is none, or later than `startsAt`. |

  - A code saved before this change keeps its characters until someone changes it, even if they are outside the new set.
  - Automatic discounts have no usage limit and no once-per-customer. The server drops those fields for them.
  - A Free shipping discount has no value.
  - `used` and `createdAt` always come from the stored record, never from the request.
- **Who may:** Admin and Staff, as today.

### 2. How a bag is priced

Put every rule in one pure module (for example `src/lib/discounts.ts`), free of runtime imports, as `src/lib/welcome-offer.ts` is, so `tests/domain.test.mjs` can load it. Inside it, money is whole **cents**. The server converts the USD prices and amounts at the edges. The browser never works out a discount itself. It shows the server's figures.

The function takes:

- the bag's lines, priced on the server exactly as today (`selectStorefrontProducts`): product id, unit price and quantity;
- every discount;
- the codes the shopper sent;
- the customer, when an email is known;
- the usage counts;
- `now`;
- a `covers(items, productId)` function.

The server builds `covers` from the membership rules above. The tests hand the function plain objects.

1. **Which pieces a discount covers.** A product list covers those product ids. A collection record covers the products whose `collectionIds` include its id. A built-in page covers what `builtInProductIds(slug)` returns now.
2. **Codes.** The shopper sends up to 5. Each is trimmed and read without regard to case. A code sent twice counts once. A sixth code is refused.
3. **A discount takes part** when all of these hold:
   - it is Active, and its `used` is under its usage limit;
   - its eligibility is met (rule 8);
   - its minimum is met (rule 4);
   - it would change something in this bag: a product discount covers at least one line, and a buy X get Y can be used at least once.

   Automatic discounts that don't take part are left out without a word. A code that doesn't take part gets a reason (rule 9).
4. **Minimums** are measured on prices before any discount.
   - An amount off products counts only the lines it covers, as Shopify's hint "Applies only to selected collections." says.
   - Amount off order and Free shipping count the whole bag.
   - An amount minimum compares line totals added up. A quantity minimum counts pieces.
5. **What each discount gives on its own:**
   - **Amount off products, percentage:** on each covered line, the line total × percent / 100, rounded half up to the cent.
   - **Amount off products, fixed, each:** on each covered line, the smaller of the amount and the unit price, times the quantity.
   - **Amount off products, fixed, once per order:** the smaller of the amount and the covered lines' total. It is shared across the covered lines in proportion to their totals, rounded to cents by largest remainder (ties to the earlier line), so the parts add up exactly.
   - **Buy X get Y:** see rule 6.
   - **Amount off order:** a percentage of the base, rounded half up, or the smaller of the fixed amount and the base. The base is the bag's subtotal less the product discounts that apply (rule 7).
   - **Free shipping:** no money. It makes shipping free.
6. **Buy X get Y.** Each line's quantity becomes that many pieces at the line's unit price. Call the "buys" set B and the "gets" set Y. Then repeat, until the "maximum number of uses per order" is reached (no limit when it is unset):
   1. **The pieces it gets:** the `gets.quantity` pieces from Y that are not taken yet. Take the pieces that are not also in B first, then pieces in both. Cheapest first, ties to the earlier line. If there are not enough, stop.
   2. **The pieces it needs bought:** from B, pieces not taken yet and not just chosen in step 1. Take the pieces that are not also in Y first, then pieces in both. Most expensive first.
      - With a quantity requirement, it needs `buys.quantity` pieces.
      - With an amount requirement, it takes pieces until their prices add up to at least `buys.amount`.
      - If that can't be done, stop.
   3. **Mark** all of them taken, and discount each piece from step 1:
      - percentage: price × percent / 100, rounded half up;
      - amount off each: the smaller of the amount and the price;
      - free: the whole price.

   If it never gets through a round, it does not apply. It never adds a piece to the bag. As Shopify's card says, the shopper adds the pieces.
7. **Choosing which discounts go together:**
   - **Two discounts can be used together** only if each one combines with the other's kind: `a.combinesWith[kind of b] && b.combinesWith[kind of a]`. Two discounts of the same kind both need that kind ticked.
   - **The order of choosing.** List the discounts that take part by what each gives on its own, the most first. A shipping discount counts as 0. On a tie, codes come before automatic discounts. Codes keep the order the shopper added them in. Automatic discounts go by `startsAt`, then by id.
   - **Walk that list.** Keep each discount that can be used with every discount kept before it. This keeps the discount that saves more when two can't be combined.
   - **Product discounts, line by line.** Each line takes the kept product discount that gives it the most. A tie goes to the one kept first. The other product discounts give that line nothing. A buy X get Y keeps its own pieces from rule 6 and is not worked out again.
   - **Order discounts.** Each kept order discount is worked out on the same base: the subtotal less the product discounts that apply. Added up, they are capped at that base, and the one kept last gives way first.
   - **Dropped.** A kept product or order discount that ends up giving 0 is dropped. A kept Free shipping discount always counts.
   - **Never below 0.** No line goes below 0, and the discounts never add up to more than the subtotal.
8. **Customers.**
   - The email is trimmed and written in lower case. The customer is the record in Admin → Customers with that email.
   - A segment matches when the customer has any of its tags, read without regard to case.
   - **Without an email:**
     - a code limited to customers or segments is not applied and not in the totals. Its reason is "email-needed";
     - an automatic discount limited to them is left out;
     - once-per-customer is not checked yet.
   - **With an email:** once-per-customer counts that customer's orders that used the discount. That is an order whose discount list has its id or, for orders from before this change, whose `discountCode` is the code. Cancelled orders count too. A use is an order placed, and cancelling it does not give the use back.
9. **Reasons a code is not applied.** The answer gives the reason, with any value it needs. The browser writes the sentence, so amounts are in the shopper's currency.

   | Reason | Sentence |
   |---|---|
   | `unknown` | "Enter a valid discount code." |
   | `scheduled` | "This code starts on {date}." |
   | `expired` | "This code has expired." |
   | `used-up` | "This code has reached its usage limit." |
   | `items` | "This code isn't valid for the pieces in your bag." |
   | `minimum` | "Add {amount} more to use this code." or "Add {n} more pieces to use this code." |
   | `email-needed` | "We'll check this code against your email at checkout." |
   | `customer` | "This code isn't available for this email address." |
   | `used-by-customer` | "You've already used this code." |
   | `combination` | "Can't be combined with {label}, which saves you more." |
   | `no-effect` | "Another discount already gives more on these pieces." |
   | `too-many` | "You can use up to 5 codes in one order." |

   An automatic discount is called by its title, and a code by itself.
10. **The answer:**
    - for each line, in the order sent: its discount, and which discounts gave it;
    - each discount applied, with its label, kind and amount;
    - each code sent, with "applied" or its reason;
    - the subtotal, the discount total, the total, and whether shipping is free.

    It never holds a code the shopper did not send.

### 3. The server

- **A server module** (for example `src/lib/discount-store.ts`) does all of this:
  - reads and writes discounts in `entity_store` under the kind `discounts`, so the settings export keeps them;
  - builds `covers`;
  - counts uses;
  - prices a bag;
  - records the discounts on an order.

  Discounts are written only through it. Make the generic route and `adminRepository.upsert`/`remove` refuse the kind `discounts`.
- **Admin routes:**
  - `GET /api/admin/discounts` returns the list in the new shape, each with its status. Keep this address: the welcome offer screen, the dashboard, the Activity page and the settings export read it. A folder `src/app/api/admin/discounts/` takes this address from `[resource]`.
  - **Create, update, delete, and Activate/Deactivate.**
    - The server checks everything in section 1 again.
    - A save sends the `editedAt` it started from. If the record changed since, the save is refused with 409: "This discount was changed in another tab. Reload to see the changes." The page keeps what was typed.
    - **Deactivate** sets `endsAt` to now, and `startsAt` to now if it was later.
    - **Activate** sets `startsAt` to now if it was later, and clears `endsAt`.
  - Every route answers 401 without a session, before it reads the body.
- **The storefront route** `POST /api/discounts/quote` takes `{ items, codes, email? }`. The items are as today, plus each line's `key`, which is sent back unchanged. It answers with section 2's result. A bag that can't be priced answers 400 with today's messages. It replaces `/api/discounts/validate`: change every caller and remove the old route.
- **Checkout** (`POST /api/checkout`) takes `codes`, and `expectedDiscount` (the discount total the shopper saw), in place of `discountCode`.
  - Inside the order transaction, price the bag with the checkout email.
  - If the discount total is lower than `expectedDiscount`, place no order. Answer 409 with "The discounts in your bag changed. Check the new total and place your order again." and the fresh quote.
  - **Then, as today:** GST on the subtotal less the discount total, and shipping as today unless a Free shipping discount applies.
  - **The order** gets `discounts: [{ id, label, method, type, amount }]` (a Free shipping one with amount 0). It also gets `discountAmount` (the total, or nothing when 0), and `discountCode`: the labels joined with ", ", so the invoice prints "Discount · GEMOIRE-10, Ring and hoops". The invoice copies `discountCode` and `discountAmount` as today.
  - **Usage.** Each discount on the order gets `used + 1` in the same transaction.
- **Moving the old records.** When the database opens, and after "Reset demo data", convert every record in the old shape (it has `scope` and no `method`). Leave records in the new shape alone. Write the demo seed in the new shape.

  | Old | New |
  |---|---|
  | percentage or fixed, site-wide | Amount off order |
  | percentage or fixed, product | Amount off products on that product. A `scopeId` that is a slug becomes that product's id. |
  | percentage or fixed, collection | Amount off products on that collection. A record whose slug is a built-in page becomes `{ builtIn: slug }`. |
  | fixed | `oncePerOrder: true`: that is today's behaviour |
  | shipping | Free shipping |
  | `usageCap`, `usageCount` | `usageLimit`, `used` |

  - **The other fields:** method code; eligibility all; minimum none; once per customer off; combines with nothing (today one code is the most an order holds); no admin tags; `startsAt`, `createdAt` and `editedAt` the time of the move.
  - **The end date.** `endsAt` is the day after `expiresAt`, at 00:00 UTC, so the code runs through the date it shows. **This is a change:** today it stops a day early. Say so in your report.
  - A record stored as "expired" or "scheduled" gets `endsAt` = the time of the move, so checkout still refuses it, as today.
- **Deleting what a discount names.**
  - Keep the rule that a collection named by a discount can't be deleted. A collection counts as named when it is in a discount's applies-to, buys or gets list. The message names the discounts.
  - Add the same rule for products, beside the purchase order rule in the product delete check.
  - Deleting a discount is always allowed. Orders keep their own copy of what they used.

### 4. The bag, the drawer and checkout

- **The cart store** keeps the codes the shopper added, in order, and the latest quote. It no longer clears anything when the bag changes. It asks for a new quote when the lines, the codes or the email change. It keeps one request at a time and ignores a late answer. Automatic discounts appear with no code at all.
  - While a new quote is on its way, the figures stay, marked busy.
  - If the quote fails, show the subtotal without discounts and the line "Discounts couldn't be checked. They're checked again at checkout."
- **The bag page:**
  - **The field.** The field reads "Discount code", with an Apply button. Enter applies too. The code is written in capitals as it is typed.
  - **The chips.** Each code added is a chip: a tag icon, the code, and a remove (×) button named "Remove <code>".
    - A code that is not applied stays as a chip, greyed, with its sentence under the field (`role="status"`).
    - Adding a code that is already there says "<code> is already in your bag."
  - **The lines.** Under a line's price, one row for each product discount on it: the tag icon, its label, and −amount.
  - **The summary:** Subtotal, each discount with its label and −amount, then Total.
- **The drawer** shows the same lines and summary, without the field, as today. Its free delivery line stays.
- **Checkout:**
  - Continuing from the first step quotes again with the email. If that changes the discounts, a notice on the next step says which and why.
  - The last step lists each discount and the "Order subtotal" after them, as today.
  - "Place order" sends the codes and `expectedDiscount`. On a 409, it shows the message and the new figures, and places nothing.
- **The welcome offer code.** The bag adds the claimed code once, when it has pieces. If the shopper removes it, it stays out until the page is reloaded. If the quote says it is `unknown`, `expired` or `used-up`, the bag calls `markWelcomeCodeUsed()` and drops it. An order placed with it still marks it used.
- **Styles.** Put them in one block in `storefront.css`, right after the `.promo` rules. Not at the end of the file, and not between `/* ===== WELCOME OFFER =====` and `.delivery-estimator {` (a test reads that span).

### 5. Admin → Discounts: the list

- **The top bar.**
  - On the left, a discount icon and "Discounts".
  - On the right, **Export**: a quiet button. It is disabled, with a tooltip, while there are no discounts.
  - Then **Create discount**, the admin's green main button.
- **The empty state.**
  - One large card with a simple drawing of your own: a tag in a circle, in the admin's gold and green. Not Shopify's scissors.
  - "Manage discounts and promotions", "Add discount codes and automatic discounts that apply at checkout.", and Create discount.
  - Leave out the compare-at-price sentence and "Learn more" (this site has neither).
- **The list:**
  - Tabs **All, Active, Scheduled, Expired**, each with its count.
  - A search over codes, titles and admin tags.
  - A sort: Newest (by `createdAt`), Title A–Z, Ending soonest, Most used.
  - Columns:
    - **Title**: the code or title in bold, and under it a grey line from the summary, for example "10% off entire order · Minimum purchase of $500.00";
    - **Status**: a pill. Active is green, Scheduled gold, Expired grey;
    - **Method**: Code or Automatic;
    - **Type**: for example "Amount off order";
    - **Combinations**: "Doesn't combine", or for example "Product, shipping";
    - **Used**: `used`, or "used of limit".

  A row opens the discount. Under 768px the rows become cards.
- **Export** downloads `discounts-YYYY-MM-DD.csv` of the rows shown. Its columns:
  - Code or title, Status, Method, Type and Value;
  - Minimum, Eligibility, Starts, Ends, Used, Usage limit, Combines with and Tags.

  Every text cell goes through `csvSafeText` (`src/lib/inventory.ts`).
- **"Select discount type".** Create discount opens this dialog: the title, a round × close button, the four rows with their icons, titles and lines from the request, › at the right, and Cancel. A row opens `/admin/discounts/new?type=<type>`. A missing or unknown type sends the browser to `/admin/discounts`.

### 6. The discount page

`/admin/discounts/new?type=…` and `/admin/discounts/[id]`. An unknown id is a 404. The server page hands the editor what it needs:

- the discount, or a new one's defaults;
- the products: id, name, SKU, status, main image and price;
- the collections: every row of `collectionListRows()`, as `CollectionRef`s, with their titles, images and product counts;
- the customers: id, name, email and tags;
- every tag customers use;
- the codes already taken;
- a short list of the other discounts, for the Combinations card.

**The top**

- **The back button and the breadcrumb.** The round back button goes to `/admin/discounts`. The breadcrumb shows the type's icon and "Discounts".
- **The heading.** "Create discount" on a new discount. On a saved one, its code or title and its status pill. A saved discount also has **Deactivate** or **Activate** at the right.
- **The columns.** From 1024px: a main column and a right column of 300 to 350px, the page centred and at most about 1360px wide. Under 1024px: one column, with the summary after the last section.

**The main column**

Each section has its heading outside the card, as in the screenshots.

- **The method card.** The heading is the type's name, for example "Amount off products".
  - "Method": a segmented switch, **Discount code | Automatic discount**. After the first save it is shown, not changeable.
  - **Discount code**, with "Generate random code" at the right of the label, and the hint "Customers enter this code in their bag." The random code is 12 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, made with `crypto.getRandomValues`, and made again if taken.
  - **Title** for an automatic discount, with the hint "Customers will see this in their bag and at checkout."
  - On Free shipping, add the line: "Removes the shipping charge at checkout. Shipping is free on every order today, so this saves nothing until shipping is charged."
- **Discount value** (amount off products and amount off order):
  - a select, **Percentage | Fixed amount**, beside the value field. It ends in "%" or starts with "$", and has − and + buttons;
  - for a fixed amount off products, a check box "Only apply discount once per order", with "If not selected, the amount is taken off each eligible item.";
  - amount off products adds **Applies to**, **Specific collections | Specific products**, and a picker (below).
- **Discount value** (buy X get Y): as in screenshot 4. "Customer buys" (Minimum quantity of items | Minimum purchase amount; Quantity or Amount; Any items from; a picker). "Customer gets" (the line, Quantity, Any items from, a picker). "At a discounted value" (Percentage, Amount off each, Free). "Set a maximum number of uses per order", which shows a number field when ticked.
- **The picker.**
  - The search field and **Browse** both open a dialog with a search, a list with check boxes (picture, name, and the product count or the SKU and status), "Add" and "Cancel".
  - Typing in the field opens the dialog with what was typed.
  - Under the field, the chosen items as rows, each with a remove (×) button.
  - Draft and archived products can be chosen and show their status. They can't be bought, so they never get a discount.
- **Eligibility.** A select: All customers | Specific customer segments | Specific customers.
  - Segments: choose from the tags customers use, as chips.
  - Customers: a picker over name and email.
  - A line under it: "Checked against the email used at checkout."
- **Minimum purchase requirements** (not on buy X get Y). The three radios. Amount or quantity shows its field. On amount off products the field's hint reads "Applies only to selected collections." or "Applies only to selected products."
- **Maximum discount uses** (code method only). "Limit number of times this discount can be used in total", which shows a number field. "Limit to one use per customer", with "Tracked by the email used at checkout."
- **Combinations**, with a ⊕ button (named "Edit combinations") at the right of the heading.
  - Closed, the card shows the sentence: "This discount won't combine with other product, order, or shipping discounts in the customer's cart.", or for example "This discount can be combined with order discounts and shipping discounts."
  - Open, it shows three check boxes: Product discounts, Order discounts, Shipping discounts. Under each, how many other discounts of that kind are set to combine with this one's kind, for example "1 order discount combines with product discounts.", because both sides must allow it.
- **Schedule.** The start, as a `datetime-local` field, with the browser's offset written inside at the right, for example "GMT+5:30". A new discount starts now, to the minute.
  - "+ Set end date" adds an end field with a remove button. An end at or before the start is refused at the field.
  - Times are in the browser's time zone and stored as UTC.
- On a saved discount, a red **Delete discount** button at the end. It asks first. If the discount is the welcome offer's code, the question adds: "The welcome offer popup stops showing until another code is chosen."

**The right column**, with hairlines between its parts:

- **The code**, or "No discount code yet" with "Code" under it. For an automatic discount, the title, or "No title yet", with "Automatic" under it.
- **Type**: the type's name, then its icon and "Product discount", "Order discount" or "Shipping discount".
- **Details**: bullets from one pure function in the discount module, tested, that takes a date formatter:
  - **the value**: "10% off 2 collections", "$25.00 off each item in 3 products", "$25.00 off once per order on 1 collection", "10% off entire order", or "Free shipping". For buy X get Y: "Buy 2 items from 1 collection", "Get 1 item free from 2 products" and "Up to 1 use per order";
  - **who**: "All customers", "For 2 customer segments" or "For 3 customers";
  - **the minimum** (not on buy X get Y): "No minimum purchase requirement", "Minimum purchase of $500.00" or "Minimum quantity of 2 items";
  - **the uses** (code method only): "No usage limits", "Limit of 100 uses", "One use per customer" or "Limit of 100 uses, one per customer";
  - **the combinations**: "Can't combine with other discounts" or "Combines with product and shipping discounts";
  - **the dates**: "Active from today", "Active from Dec 12", or "Active from Dec 8 until Dec 31".

  "For Online Store" and "For all countries" are left out.
- **Tags**: a field that turns what is typed into chips on Enter or comma. "Sales channel access" is left out.

**Saving**, as in the collection editor brief:

- **The save bar.** When there are unsaved changes, a bar sticks to the top of the page, under the admin's fixed top bar. It holds "Unsaved changes" or the save state (`role="status"`), **Discard** (it asks first), and **Save**.
  - On a new discount the bar shows from the start, as "Unsaved discount". Discard goes back to the list, asking first if something was typed.
  - Ctrl/⌘+S saves.
- **Checks.** Every field is checked in the browser by the module's own check, then again by the server. A refusal shows under its field, and the page scrolls to the first one.
- **After a save:** a toast. The first save moves to `/admin/discounts/<id>`.
- **Leaving with unsaved changes.** A link, a reload or closing the tab asks first. Copy the guard pattern from `collection-editor.tsx`. Don't edit that file (see Traps).

### 7. Phones and the iPhone

- From 320px up: no sideways scroll, nothing cut off.
- **Every text field is 16px under 1024px.** Otherwise Safari on the iPhone zooms in when a field is focused.
- **Number and money fields** are `type="text"` with `inputMode="numeric"` or `"decimal"`. That gives the right keyboard, and a scroll wheel can't change them.
- On a touch screen (`(pointer: coarse)`), every button, chip, radio row, check box row, stepper and remove button is at least 44 × 44px.
- Nothing works by hover alone.
- **Dialogs** (the type dialog, the picker and the confirmations) fit the screen.
  - Under 640px they open as a sheet from the bottom, with a visible close button.
  - Esc and a tap outside close them, and focus goes back to the button that opened them. Use `useDialogFocus` (`src/components/admin/use-dialog-focus.ts`).
- The bag's chips wrap, and the code field and Apply stay on one row from 320px.

### 8. The other readers

- **The welcome offer.**
  - It may only use a code discount that is for all customers and is Amount off order, Amount off products or Free shipping. Its screen lists only those.
  - The offer text:
    - "10% off" or "$50.00 off" for Amount off order;
    - "10% off selected pieces" or "$50.00 off selected pieces" for Amount off products;
    - "Free shipping" for Free shipping.
  - Its problem sentences: "<CODE> can no longer be the welcome offer. Choose another code.", "<CODE> has not started yet.", "<CODE> has expired.", and "<CODE> has reached its usage limit (34 of 100)."
  - The popup, its timing and its storage don't change. The page's HTML still never holds the code or the discount's id.
- **The homepage offers band** reads the new fields. It shows "valid until" only when the discount has an end date. The date printed is the UTC date of the last moment the discount works (`endsAt` minus 1 ms). A moved record then prints the same date as today.
- **The dashboard alerts:**
  - "Discount usage above 80%" counts discounts with a usage limit where `used / limit ≥ 0.8`;
  - "Discounts expiring in 7 days" counts Active discounts whose `endsAt` falls in the next 7 days.
- **The admin order drawer** lists the order's discounts, each with its label and −amount, under the items. For older orders it shows `discountCode` and `discountAmount`.
- **`ConnectedDiscountsScreen`** is unused. Delete it.
- Grep for every other use of `Discount`, `discountCode`, `usageCap`, `expiresAt` and `/api/discounts/validate`, and update it.

## What does not change

- How lines are priced, stock per metal, ring sizes, engraving, GST and its rounding, the shipping rule (16 under the threshold), and order and invoice numbering.
- The collection rules and the built-in pages.
- The welcome offer popup's behaviour, apart from its text for Amount off products.
- Product pages and product cards. Automatic discounts are not shown there, only in the bag and at checkout.
- The other admin pages, apart from the readers in section 8.

## Traps

1. **The global admin control rule.** `globals.css` has `:where(body:has(.admin-root)) :is(button, input, select, textarea) { min-height: 48px; font-size: clamp(15px, 1.1vw, 16px); }`. Small buttons need their own `min-h-*`, and fields are under 16px on phones unless the page says otherwise. Tailwind utilities win over that rule.
2. **`summary` is styled** as a storefront accordion row in `globals.css`. Don't build the Combinations card or menus with `<details>`/`<summary>`.
3. **The admin's top bar is fixed**, and `main` has `pt-[72px]`. Measure the bar, and stick the save bar under it.
4. **A grid or `<fieldset>` child keeps its content's width** and pushes a one-column phone layout past the screen. Give grid children and fieldsets `min-w-0`.
5. **Money in floats drifts.** Convert to whole cents once, at the edge. Round half up only where section 2 says.
6. **Dates.**
   - `datetime-local` has no zone. Turn it into an ISO instant with the browser's offset before sending.
   - The old code read `new Date("YYYY-MM-DD")`, which is UTC midnight. Don't mix the two.
   - The tests pass `now` in, and never read the clock.
7. **`used` changes on every order.** An admin save must never write a stale `used`: take it from the stored record. That is also why the stale-write check reads `editedAt`, which only admin saves change, and not `updated_at`.
8. **`entityList` returns the newest-written record first**, and checkout writes a discount on every order. Sort the list by `createdAt` yourself.
9. **The quote and the order are two requests.** The order transaction prices everything again, with the email, and only trusts itself.
10. **Nothing reaches the storefront that it shouldn't.** The quote answer holds only the codes the shopper sent. No page, layout prop or storefront route lists codes. A client component's props are written into the page's HTML.
11. **A code limited to customers is only as private as the code.** Someone who knows it can try emails and see which ones it accepts. There is no sign-in to prevent that. Return the same `customer` reason for "no such customer" and "customer without the tag", and tell the client in the report.
12. **A server page that calls a function exported from a `"use client"` file** fails with a 500. This was found in the purchase order work. Keep the pure module and the server module free of `"use client"`.
13. **Node runs the tests on the `.ts` files directly** (type stripping, Node 24). The pure module may not use `enum`, `namespace` or parameter properties. Import types with `import type`.
14. **Existing tests read today's code as text.** These will stop matching. Rewrite their assertions for the new code, keep what each one protects, and list the changes in your report:
    - "checkout is server-quoted and atomically creates its dependent records" (`/discountForSelections/`);
    - "admin pricing, reporting, settings, and stored records are USD based" (lists `repository-discounts-screen.tsx`);
    - "storefront integration routes cover checkout, navigation, settings and content" (`api/discounts/validate/route.ts`);
    - "the welcome offer is live only with a code that checkout would accept, and says why when it is not";
    - "the welcome offer code reaches a visitor only in answer to an email, and the bag applies it by itself" (the cart store, drawer and checkout patterns);
    - "collection saves, the header menu and old collection addresses go through the collection rules" (the built-in filter in the old screen, and the `removeCollection` refusal);
    - "the engraving reaches the bag, the discount quote and the order, and checkout checks it again", and "the ring size reaches the bag, the discount quote and the order" (the validate route).
15. **Checks in headless Chrome:**
    - `element.focus()` fires no focus events unless `Emulation.setFocusEmulationEnabled({ enabled: true })` was sent first.
    - Type with `Input.insertText`. For Enter, send `Input.dispatchKeyEvent` with `text: "\r"`.
    - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before measuring.
    - **Dialogs on admin pages.** The admin page always has empty `[role=dialog]` elements, plus the storefront's hidden `aside.mobile-menu` and `aside.cart-drawer`. Find a dialog by its content.
    - `innerText` applies `text-transform`. Compare visible labels with `textContent`.
    - Before a touch check, emulate a touch phone (`Emulation.setTouchEmulationEnabled`, and `setDeviceMetricsOverride` with `mobile: true`). Check that `matchMedia("(pointer: coarse)").matches` is true.
    - `html` and `body` have `overflow-x: clip`. Compare element rects with the viewport to find sideways overflow.
16. **Other work in progress touches the same files.**
    - **`feat/admin-ui-responsive`** (worktree `C:/Users/aashu/gemoire-admin-ui`, uncommitted) restyles the admin shell. It also edits `repository-discounts-screen.tsx`, `connected-admin-screens.tsx`, `admin/page.tsx`, `welcome-offer-screen.tsx` and `orders.tsx`.
    - **`feat/collection-editor-look`** (worktree `C:/Users/aashu/gemoire-collection-look`, uncommitted) rewrites `collection-editor.tsx`.
    - **`feat/product-editor`** (worktree `C:/Users/aashu/gemoire-product-editor`) rewrites the product editor.

    Put new code in new files: `src/lib/discounts.ts`, `src/lib/discount-store.ts`, `src/components/admin/discounts/`, `src/app/admin/discounts/` and `src/app/api/admin/discounts/`. Replace `repository-discounts-screen.tsx` by deleting it. Keep each edit to a shared file (`admin-repository.ts`, the generic route, the cart files, `admin/page.tsx`, `orders.tsx`, the welcome offer files) as small as the change allows, and list them in your report. Don't edit `globals.css`, `shell.tsx`, `collection-editor.tsx` or `connected-product-editor.tsx`.

## Before you start

1. In the main checkout (`C:/Users/aashu/OneDrive/Desktop/gemore jewels`), run `git status --short`, `git branch --show-current`, `git log --oneline -8 --all` and `git worktree list`. Other sessions work in this checkout and in its worktrees. Don't touch their uncommitted files.
2. **Find the base.** It must contain the collection editor (`36ec3a4`) and the inventory and purchase order work (`37edd19`).
   - If `main` contains both, start from `main`.
   - Otherwise list the branches with `git branch --contains 36ec3a4`, and keep those for which `git merge-base --is-ancestor 37edd19 <branch>` succeeds. Start from the one with the newest tip. On 2026-12-08 that was `feat/product-editor` at `d89093b`, whose parent `67ecd7d` merges the two. Its worktree's uncommitted files don't matter: you branch from its commit.
   - Say in your report which base you used, and why.
3. Work in a checkout of your own, outside OneDrive: `git worktree add -b feat/discounts C:/Users/aashu/gemoire-discounts <base>`.
4. In PowerShell: `New-Item -ItemType Junction -Path C:\Users\aashu\gemoire-discounts\node_modules -Target "C:\Users\aashu\OneDrive\Desktop\gemore jewels\node_modules"`.
5. **Record a baseline** with `npm run typecheck` and `node --test --test-reporter=tap tests/domain.test.mjs 2>&1 | grep -aE "^# (tests|pass|fail)|^not ok"`.
   - On `67ecd7d` on 2026-12-08, the typecheck was clean, with 96 tests and 3 failures:
     - "currency choice is searchable, persistent, responsive, and next to the call link";
     - "header exposes the requested click-to-call number";
     - "storefront responsive rules cover tablet, mobile, and narrow phones".
   - They failed before this work. Don't fix them.
   - `d89093b` changed no tests.
6. **Read in full:**
   - in `admin-repository.ts`: `selectStorefrontProducts`, `discountForSelections`, `createStorefrontOrder`, `removeCollection` and the product delete check;
   - the cart store, the bag page, the drawer, checkout and its route;
   - `welcome-offer.ts` and everything that imports it;
   - `gemoire-specials.tsx`, `collection-admin.ts`, and the collection editor's unsaved-changes guard.

   Compare them with "What the site does today", and note every difference for your report.

## Verify

### Static

`npm run typecheck` is clean. Put the new tests in `tests/domain.test.mjs` directly after "payment, shipping and refund mutations keep linked records in sync", not at the end of the file. They cover at least:

- **A save's checks:** each field at its limits and one past them, for each type and method. Code case and uniqueness. The fields an automatic discount drops.
- **Status:** at `startsAt`, just before it, at `endsAt`, and just before it.
- **Moving old records:** each old type and scope; the `ready-to-ship` record becoming `{ builtIn: "ready-to-ship" }`; a product slug becoming its id; the end date; stored "expired" and "scheduled"; a record already in the new shape left alone.
- **Amount off products:** percentage; fixed each (never more than the unit price); fixed once per order, with the parts adding up exactly, including amounts that don't divide evenly. The minimum counted on covered lines only.
- **Amount off order:** on the subtotal less the product discounts. Two combining order discounts on the same base, and the cap.
- **Buy X get Y:**
  - the same set (buy 1 get 1: the cheaper piece is the one discounted);
  - two different sets;
  - B inside Y and Y inside B (the cases where taking shared pieces first would miss a use);
  - the amount requirement;
  - max uses per order;
  - percentage, amount off each and free;
  - too few pieces to get.
- **Choosing:**
  - the combination rule both ways;
  - the bigger saving kept;
  - the tie-breakers;
  - one product discount per line;
  - a kept discount dropped at 0;
  - Free shipping kept with a combining money discount, and losing to one that does not combine;
  - nothing below 0.
- **Codes:** each reason in rule 9; a code sent twice; the sixth code.
- **Customers:** no email (email-needed, automatic left out); a segment by tag, in any case; a specific customer; once per customer, including an old order's `discountCode`.
- **The Details bullets** for each type, and the welcome offer's text and problem sentences.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo the break. List the breaks and the results in your report.

### Server checks

Write a script that runs against your own server (below), on a fresh copy of the database. It covers at least:

- **Admin routes:**
  - a 401 without a session;
  - create each type by both methods;
  - a refusal at each field;
  - a code taken in another case;
  - a stale save (409) that does not change the record;
  - Activate and Deactivate;
  - delete;
  - a save that tries to set `used`;
  - the generic route refusing `discounts`.
- **Deletes:** a collection and a product named by a discount can't be deleted. After the discount is deleted, they can.
- **The move:** `GEMOIRE-10` reads as Amount off order 10%, used 34, limit 100, ending `2027-01-01T00:00:00.000Z`, Active. `SHIPWITHCARE` reads as Free shipping, used 18, limit 50, ending `2027-02-01T00:00:00.000Z`.
- **`/api/discounts/quote`:** every reason in rule 9, and a bag that can't be priced (400). The examples from the browser checks give the same figures.
- **Checkout:**
  - an order with two combining discounts records both, their labels and amounts, `discountAmount`, GST on the discounted subtotal and `used + 1` each;
  - once per customer, refused on the second order with the same email;
  - a usage limit of 1, reached by the first order;
  - `expectedDiscount` too high: 409, and no order;
  - an invoice printing "Discount · <labels>".
- `GET /api/admin/discounts` still serves the welcome offer screen and the dashboard.

Work out the expected figures by hand from the prices the quote reports, not by calling the module.

### Browser checks

In headless Chrome, signed in to the admin, on a production build with a fresh copy of the database:

- **The list:** the two moved discounts, the tabs with their counts, search, sort and Export (open the CSV: one row each, nothing starts with `=`). Then delete both on a copy and see the empty state.
- **The dialog:** Create discount opens it; each row opens its page; Esc and Cancel close it, and focus returns to the button.
- **Make one discount of each type from the screen alone, and save each:**
  - **`AARIA15`:** Amount off products, 15%, the collection Aaria, minimum purchase $1,000, limit of 100 uses and one per customer, combines with product and order discounts.
  - **"Ring and hoops"**, automatic: Buy X get Y. Buy 1 item from the built-in page Engagement Rings, get 1 item from Earrings at 50%, at most 1 use per order, combines with product and order discounts.
  - **`VIP200`:** Amount off order, $200, the segment VIP, minimum purchase $2,000, combines with product discounts.
  - **`SHIPWITHCARE`:** leave the moved one as it is. It combines with nothing.
  - The summary bullets follow every change. Generate random code makes a 12-character code.
- **The bag**, on the storefront:
  - An Aaria ring that is on the Engagement Rings page, and Mira Diamond Hoops: "Ring and hoops" appears by itself, with half the hoops' price off.
  - Add `AARIA15`: it shows on the ring's line, beside "Ring and hoops" on the hoops' line. Both tick product discounts, and they cover different lines.
  - Add `VIP200`: "We'll check this code against your email at checkout."
  - Add `GEMOIRE-10`: whichever saves more is kept, and the other shows "Can't be combined with …". Check which by hand.
  - Add `SHIPWITHCARE`: "Can't be combined with …".
  - Remove a code, change a quantity, and remove a piece. The figures follow each time.
- **Checkout** with a VIP customer's email from Admin → Customers: `VIP200` applies after the first step. Place the order. Then:
  - the order drawer and the invoice list each discount;
  - the Used count of each discount on the order went up by 1, and no other's did;
  - `AARIA15` with the same email again: "You've already used this code."
- **A stale bag:** deactivate a code in another tab, then place the order. The 409 message shows, no order is placed, and the figures update.
- **The welcome offer:** choose `GEMOIRE-10` in Admin → Welcome offer and switch it on. Claim it through `/?welcome-offer=preview`. The bag applies it by itself. Remove it with ×, and it stays out.
- **The homepage band** still shows both codes. The dashboard's two alerts show the expected counts.
- **Leaving and saving:** Discard asks first, and Ctrl+S saves. Leaving with unsaved changes asks. A stale save (two tabs) shows the 409 message and keeps what was typed.
- **With the keyboard alone:** reach and use every control, open and close every dialog, and see focus visible and returning.
- **On an emulated touch phone at 390px:** every control is at least 44 × 44px; every text field's computed `font-size` is 16px; the dialogs open as bottom sheets; numbers bring up the numeric keyboard (`inputMode`).
- No uncaught errors and no `console.error`.

### Sizes and screenshots

- At **320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px**, check the list, the type dialog, each type's page, the bag page and checkout. There must be no sideways scroll, and no control may be cut off.
- Take screenshots at 1920 × 1080 and 390 × 844 of:
  - the empty state and the list;
  - the dialog;
  - each type's page, new and saved;
  - a picker;
  - the bag with codes, an automatic discount and a refused code;
  - checkout's last step.

  Look at them. Compare the 1920px ones with the screenshots as described in "The request", and list in your report what still differs and why.

### A server of your own

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`.
   - Port 3000 belongs to the user. Never stop or restart it, and never start a second `next dev` in the main checkout.
   - Other sessions use ports in the 3100s. Pick a free one, and don't stop a server another session started.
2. Copy `data/gemoire-admin.db*` from the main checkout into `C:/Users/aashu/gemoire-discounts/data/`. Take a fresh copy before each run that writes.
3. From the worktree, run `npx next build` and check that `.next/BUILD_ID` exists. Then run `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
4. Sign in with any email and the password `demo123`, which works on a local server only.
5. Wait for network idle before navigating away or closing Chrome. On `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.
6. **When you finish:**
   - stop your server by its PID;
   - remove the junction with `(Get-Item C:\Users\aashu\gemoire-discounts\node_modules).Delete()` **before** you delete anything else there;
   - remove `.next` and `data`;
   - run `git worktree remove C:/Users/aashu/gemoire-discounts`. The branch stays.

## Commit

Commit by path, adding new files first, in three commits. Each must typecheck and pass the tests:

1. `feat: add the discount record, the bag pricing rules and their tests`: the pure module and its tests.
2. `feat: price discount codes and automatic discounts on the server, in the bag and at checkout`: the server module, the move, the routes, checkout, the bag, the drawer, the welcome offer, the homepage band, the dashboard, the order drawer and the updated tests.
3. `feat: lay out Admin -> Discounts like Shopify's, with the type picker and the discount page`.

If the change to `Discount` makes commit 2 impossible to typecheck without the new screens, join commits 2 and 3, and say so. Never commit anything in `data/`. Don't push and don't merge.

## Report

In your final message, give:

- the diff;
- the base you started from, with its commit, and why;
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the existing tests you rewrote, and what each still protects;
- the result of the server checks;
- the measured result of each browser check, with the sizes you ran;
- which screenshots you looked at, and what still differs from the client's;
- every shared file you edited, and why.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify. Headless Chrome is not Safari: say that zooming on focus, the on-screen keyboard and the date picker on a real iPhone were not tried.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **Discounts now work like Shopify's.** Create discount asks for the type: Amount off products, Buy X get Y, Amount off order or Free shipping. Each has its own page, with the same sections as Shopify and a summary at the right.
- **Codes or automatic.** A discount is a code customers type in their bag, or an automatic discount that applies by itself.
- **Several discounts in one order.** A bag can hold up to 5 codes plus the automatic discounts. Each discount's Combinations section says what it may be used with. When two can't be combined, the customer gets the one that saves more, and the bag says why.
- **Who and how much.** Each discount can have a minimum purchase, a usage limit, one use per customer, customer segments or chosen customers, and start and end dates.
- **The bag shows each discount** on the pieces it applies to and in the totals. Orders and invoices list every discount used.
- **The discounts list** has Active, Scheduled and Expired tabs, search and an Export to a spreadsheet.
- **It works on an iPhone:** no zooming when you tap a field, large enough buttons, and pickers that open from the bottom of the screen.

**Choices made for you, which can be changed**

- **Free shipping has no Countries section,** because checkout doesn't ask for a country. Shipping is already free on every order, so a free shipping code saves nothing until shipping is charged.
- **Customer segments are the customer tags** in Admin → Customers (VIP, Repeat, Proposal-Season). A discount for chosen customers is checked against the email typed at checkout, because the site has no customer accounts. Anyone who knows such a code can try email addresses with it, so keep these codes private.
- **Which pieces get discounted.** In Buy X get Y the cheapest qualifying pieces are discounted. The customer adds them to the bag: the discount never adds a piece by itself.
- **Your two existing codes moved over.** GEMOIRE-10 is now an Amount off order, and SHIPWITHCARE a Free shipping discount, with their uses and limits. They now run through the last day shown. Before, they stopped one day early.
- **Amounts are worked out to the cent.** For example, 10% of $4,058 is $405.80. Before, it was rounded to $406.
- **Cancelling an order does not give back** the discount uses it took.
- The admin keeps its own cream and green colours. The layout follows Shopify's.

**Not included**

- Countries and shipping rate limits for Free shipping.
- Showing automatic discounts on product pages and product cards. They show in the bag and at checkout, as on Shopify.
- Shopify's "Sales channel access", its apps (Google & YouTube) and "Learn more about discounts".
- Customer accounts and sign-in.

**Please try it on your iPhone** once it is on a test server. The checks ran in Chrome on a computer, which cannot show everything Safari on an iPhone does.
