# Codex prompt: a real "Buy with Shop" (Shop Pay) button under Add to cart

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> Shop App and other payment options and share this product
> Need to add Buy with Shop App, and other payment options, and also share this with other social media section below Add to cart button
> Reference: (ourosjewels.com)

The reference site is a Shopify store. Under its Add to Cart button it has a purple "Buy with Shop" button, a "More payment options" link, and a "Share this product" row.

The note asks for three things. **This brief covers one of them: the "Buy with Shop" button.**

- The "Share this product" row has its own brief, `codex-prompt-share-product.md`. Do not build it here.
- The "More payment options" link: the site owner decided to leave it out.

I asked the site owner what "Buy with Shop" should be on a site that is not on Shopify. They chose **the real Shop Pay button**, not a look-alike and not a plain "Buy it now". That is decided.

## Read this first

This brief is different from the other briefs in this repo. **I did not build or run this change.** There is no Shopify account to run it against. What I did:

- read the repo's checkout, pricing, order and storage code at `fb957fd` (`main`), and placed one test order on a copy of the database. Every statement below about the repo is from that;
- read Shopify's documentation for Shop Pay on a non-Shopify site on 2026-12-03, and every statement below about Shopify is from those pages.

So the Shopify side is from documentation only. Where the documentation does not say something, this brief says "not documented" and tells you to find out in test mode. Do not treat any code shape here as tested.

The pages I read are saved as Markdown in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\docs\`. Shopify serves any docs page as Markdown when you add `.md` to its address. Download them again before you start, because they change:

- `https://shopify.dev/docs/api/commerce-components/pay.md` (get started)
- `…/pay/javascript-sdk.md`, `…/pay/sessions-and-events.md`, `…/pay/frontend-api-reference.md`
- `…/pay/graphql-pre-payment.md`, `…/pay/graphql-post-payment.md`, `…/pay/monitoring.md`
- `…/pay/shop-configuration.md`, `…/pay/design-guidelines.md`, `…/pay/test-shop-pay.md`, `…/pay/troubleshooting-guide.md`
- `https://shopify.dev/docs/api/storefront/latest/input-objects/ShopPayPaymentRequestInput.md`
- `https://help.shopify.com/en/manual/payments/shop-pay/shop-pay-on-any-platform`
- `https://help.shopify.com/en/manual/payments/shopify-payments/supported-countries`

If a page disagrees with this brief, the page wins. Say so in your report.

### What the client has to supply before this can run for real

Shopify calls this product **Shop Pay Wallet** ("Shop Pay on any platform"). Its requirements, from the help page:

1. The business is eligible for **Shopify Payments** and is located in a country where Shopify Payments is available. The list on 2026-12-03 has 41 countries and regions: Australia, Austria, Belgium, Bulgaria, Canada, China, Croatia, Cyprus, Czechia, Denmark, Estonia, Finland, France, Germany, Gibraltar, Greece, Hong Kong SAR, Hungary, Ireland, Italy, Japan, Latvia, Liechtenstein, Lithuania, Luxembourg, Malta, Mexico, Netherlands, New Zealand, Norway, Poland, Portugal, Romania, Singapore, Slovenia, Spain, Sweden, Switzerland, United Arab Emirates, United Kingdom, United States.
2. **India is not on that list.** The site presents itself as GEMOIREJEWELSLLP with a +91 phone number, and its Payment Policy page says orders are charged in INR. The site owner chose this option knowing that. The account therefore has to belong to a business entity in one of the 41 countries.
3. A **new** Shopify store created for Shop Pay Wallet. The docs say the API cannot be used on an existing store. Sign-up starts from the "Add Shop Pay" button on `https://www.shopify.com/solutions/shop-pay/enterprise`.
4. Shopify Payments fully set up on that store, with **test mode** on while this is built.
5. From the **Shop** sales channel in that store's admin: the Shop ID, the Shop Pay Client ID, Storefront API credentials and Admin API credentials. The site's addresses have to be added to the channel's **Domains allow list** (full origins without a port, for example `http://localhost` and the live `https://…` address).
6. The site's checkout has to collect the customer's email before payment, and the site owner is responsible for PCI DSS on every page that shows Shop Pay.

If the user cannot give you the credentials in point 5, do Phase A below and stop. **Do not draw your own purple button, do not use the Shop logo in your own markup, and do not make a button that only looks like Shop Pay.** The only Shop Pay button on the site is the one Shopify's script renders.

## What the site does today

- **The checkout is a mock.** `src/app/checkout/page.tsx` has four card inputs that are never sent anywhere. `POST /api/checkout` calls `adminRepository.createStorefrontOrder`, which marks the order Paid with the method "Mock card" when `settings.paymentEnabled` is on, and Pending with "Awaiting manual payment" when it is off. There is no payment provider and no code that talks to one.
- **Every line is priced on the server.** `selectStorefrontProducts` in `src/lib/admin-repository.ts` looks the product up, checks the metal and the diamond size against what the product offers, requires a ring size for a ring, checks the engraving, checks stock, and prices the line with `productPrice`. The browser's price is ignored. Prices are in US dollars, and every seed price is a whole number. The admin's price field does not force a whole number, so do not assume one.
- **Totals are worked out inside `createStorefrontOrder`:** subtotal, minus a discount, plus GST at `settings.billing.gstRate` (18 in the seed, rounded to a whole dollar), plus shipping of 16 unless a free-shipping code applies or the amount is at least `settings.freeShippingThreshold` (26 in the seed, so in practice shipping is always 0).
- **The product page and the bag show the price without GST.** I placed one order through `POST /api/checkout` on a copy of the database: Kavya Emerald Halo in platinum, ring size 12, is shown at $2,831, and its order is $3,341 (GST $510, shipping $0), Paid by "Mock card". Its line reads `1.40ct · Platinum (950) · Solitaire · Ring size 12 (India)`.
- **`markOrderPaid(id)`** turns a Pending order into Paid, keeps its payment method unless it is "Awaiting manual payment", and creates the invoice once. The admin's "mark paid" button calls it through `POST /api/admin/orders` with `action: "mark-paid"`.
- **There is no function that cancels an order and puts its stock back.**
- **The admin's "refund" action changes local records only.** No money moves.
- **The database is one SQLite file** (`src/lib/sqlite-storage.ts`). On Vercel, without `GEMOIRE_DATA_DIR`, it is in the temp folder: every server instance has its own copy and a redeploy throws it away.
- **No email is ever sent.** HANDOFF.md lists transactional email as a mock.
- **The bag is React state** (`src/components/commerce/cart-store.tsx`). A reload empties it.
- **The site has no Content-Security-Policy.** `middleware.ts` only guards `/admin`.
- **`src/components/commerce/product-detail.tsx`** is the product page's client component, written as long single lines. `addToBag()` stops with a message when a ring has no size or the engraving is not valid. The Add to cart row is `<div className="pdp-buttons">…</div>`.
- **After an order, `/account` lists it** for the browser that placed it, through a signed cookie (`src/lib/storefront-access.ts`, set in `src/app/api/checkout/route.ts`).

## How Shop Pay Wallet works

This is a summary of the docs, so that the rest of the brief can be short. Read the pages themselves before you write code.

1. **A script** from `https://cdn.shopify.com/shopifycloud/shop-js/shop-pay-payment-request.js` defines `window.ShopPay.PaymentRequest`. The docs say it must be in the page's `<head>`.
2. **`configure({ shopId, clientId, debug, discountCodeField, locale })`** sets it up. `shopId` is a number and `clientId` is a UUID. Both are public.
3. **`createButton({ buyWith: true }).render("#container")`** draws the "Buy with Shop" button. Shopify checks whether Shop Pay is available for the shop, and **removes the button from the page if it is not**. The element is `<shop-pay-payment-request-button>`. Only its width, height and corner radius can be styled, through `--shop-pay-button-width` (default 262px, minimum 193px for this variant), `--shop-pay-button-height` (default 42px, minimum 40px) and `--shop-pay-button-border-radius` (default 4px). The colour, the logo and the font cannot be changed.
4. **`Buttons.disable()` and `Buttons.enable()`** turn the button off and on.
5. **`createSession({ paymentRequest })`** returns a session. A payment request is built with `PaymentRequest.build({...})` and holds the line items, delivery methods, shipping lines, subtotal, tax, total, currency and locale.
6. **The session sends events**, and each one has to be answered by calling its own `complete…` method **exactly once, within 15 seconds**:
   - `sessionrequested` → your server creates a session with Shopify and you call `completeSessionRequest({ token, checkoutUrl, sourceIdentifier, updatedPaymentRequest })`;
   - `shippingaddresschanged` → `completeShippingAddressChange({ updatedPaymentRequest })`;
   - `deliverymethodchanged` → `completeDeliveryMethodChange({ updatedPaymentRequest })`;
   - `deliverymethodtypechanged`, `pickuplocationchanged`, `pickuplocationfilterchanged`, `discountcodechanged` → their own `complete…` methods;
   - `paymentconfirmationrequested` (the customer clicked **Pay now**; `session.paymentRequest.paymentMethod` now holds a one-time payment token and `ev.billingAddress` holds the customer's contact details) → your server submits the payment and you call `completePaymentConfirmationRequest()`;
   - `paymentcomplete`, `paymentattemptfailed`, `windowclosed` need no answer.
7. **Every updated payment request replaces the whole previous one.** Always return the complete request.
8. **Errors go back as `errors: [{ type, message }]`** with the type `generalError`, `discountCodeError` or `shippingAddressError`. A message is required or nothing is shown. At most two are shown.
9. **Two Storefront API mutations, called from your server:**
   - `shopPayPaymentRequestSessionCreate(sourceIdentifier)` returns `token`, `checkoutUrl` and `sourceIdentifier`. From API version `2026-10` only `sourceIdentifier` is required. It must be unique across all orders. The call can be retried.
   - `shopPayPaymentRequestSessionSubmit(token, paymentRequest, idempotencyKey, orderName)` returns a `paymentRequestReceipt` with its own `token` and a `processingStatusType`. A retry of the same payment attempt has to send exactly the same payload and the same `idempotencyKey`.
10. **The mutation's `paymentRequest` is a different type from the browser's.** It is `ShopPayPaymentRequestInput`: `discountCodes`, `discounts`, `lineItems`, `locale`, `paymentMethod`, `presentmentCurrency`, `selectedDeliveryMethodType`, `shippingLines`, `subtotal`, `total`, `totalShippingPrice`, `totalTax`. Anything else in it makes the mutation fail.
11. **The endpoint is `https://{store}.myshopify.com/api/2026-10/graphql.json`.** From a server it takes the header `Shopify-Storefront-Private-Token`, plus `Shopify-Storefront-Buyer-IP` with the customer's IP address. A public token goes in `X-Shopify-Storefront-Access-Token`.
12. **A successful submit only queues the payment.** Shopify processes it and creates its own order afterwards. The browser's `paymentcomplete` event may never arrive, because the customer can close the window.
13. **The Admin API tells you the truth:** `shopPayPaymentRequestReceipt(token: "<receipt token>")` returns `processingStatus.state` (`READY`, `PROCESSING`, `COMPLETED`, `ACTION_REQUIRED` or `FAILED`), the `sourceIdentifier`, `paymentRequest.total` and the Shopify `order`. `shopPayPaymentRequestReceipts(query: "source_identifier:'…'")` finds receipts by source identifier.
14. **Shopify sends the customer no email** for these orders. The site has to.
15. **Test mode:** in the Shop Pay window, add a card with the nickname `test_card`. `4242 4242 4242 4242` succeeds and `4000 0000 0000 0341` is declined.

## What to build

These points are decided.

1. **The "Buy with Shop" button that Shopify's script renders**, directly under the Add to cart row on the product page, as wide as that row.
2. **It buys the piece as it is configured on the page:** this product, the chosen metal, diamond size, ring size and engraving, quantity one. It does not buy the bag, and it leaves the bag alone.
3. **It is only on the page when Shop Pay is fully configured.** If any setting is missing, the product page is exactly as it is today: no button, no gap, no script from Shopify.
4. **It is also off when the database is in Vercel's temp folder.** A payment must never be taken into a database that is thrown away.
5. **For a ring with no size, or an engraving that cannot be made, the button is disabled** and a line under it says why. It is enabled as soon as the choice is valid.
6. **The server decides every amount.** The browser sends what was chosen. It never sends a price that the server uses.
7. **The amount charged is the amount a normal order has:** the same subtotal, GST and shipping that `createStorefrontOrder` works out, from one shared function.
8. **The charge is in US dollars,** whatever currency the shopper is viewing the site in.
9. **One delivery method, shipping only.** No pickup.
10. **No discount codes inside the Shop Pay window** in this version (`discountCodeField: false`).
11. **A GEMOIRE order exists before any money moves.** It is created Pending with the payment method "Shop Pay" when the customer clicks Pay now, and its code is sent to Shopify as the order name.
12. **The order becomes Paid only after the server has asked Shopify** (Admin API receipt) and the state is `COMPLETED`, the source identifier matches and the total and currency match. Never on the browser's word alone.
13. **If the payment does not happen, the Pending order is cancelled and its stock is put back.**
14. **After a confirmed payment the customer lands on `/account`**, where the order is listed, with the same cookie the normal checkout sets.
15. **This version is finished for Shopify Payments test mode.** It must not be switched to live payments until the list under "Before live payments" in the report is done.

Why it is built this way:

- **The piece, not the bag.** Shopify's design guidelines say to use the "Buy with" variant where the button buys a specific item, such as a product page, and the plain variant in a cart.
- **A Pending order first.** Shopify's docs say to reserve inventory or create the order record before submitting the payment. If the order were created after the payment, a failure in between would leave a paid customer with no order.
- **The Admin API before Paid.** The browser event can be missing, late or forged.
- **No discount codes.** It removes one event path from a first payment integration. The bag's promo codes still work in the normal checkout.
- **Off on Vercel's temp database.** `src/lib/auth-config.ts` already follows this rule: a missing setting locks a feature instead of opening it.

## Design

Use your own judgement on names and file layout where this section does not explain a reason. The fifteen points above and the rules in this section marked **must** are fixed.

### Settings

All from the environment, read on the server at request time. None of them is `NEXT_PUBLIC_`.

| Variable | Meaning |
| --- | --- |
| `SHOP_PAY_SHOP_ID` | The Shop ID, a whole number. |
| `SHOP_PAY_CLIENT_ID` | The Shop Pay Client ID, a UUID. |
| `SHOPIFY_STORE_DOMAIN` | `something.myshopify.com`. |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` or `SHOPIFY_STOREFRONT_PUBLIC_TOKEN` | Storefront API access. Use the private one when both are set. |
| `SHOPIFY_ADMIN_TOKEN`, or `SHOPIFY_APP_CLIENT_ID` and `SHOPIFY_APP_CLIENT_SECRET` | Admin API access: a fixed token, or an app's client credentials (`POST https://{store}.myshopify.com/admin/oauth/access_token` with `grant_type=client_credentials`; the token lasts 24 hours, so cache it and renew it). |
| `SHOPIFY_API_VERSION` | Optional. Default `2026-10`. |
| `SHOP_PAY_DEBUG` | Optional. `1` passes `debug: true` to the script. Ignored on a deployed site. |
| `SHOP_PAY_API_ORIGIN`, `SHOP_PAY_SDK_URL` | For tests only: another origin for the Shopify APIs and another script address. **Must** be ignored on a deployed site (`VERCEL=1`), so a wrong setting can never send the tokens somewhere else. |

I have not seen the Shop sales channel's screen, so I do not know which form the Storefront and Admin credentials come in. That is why both forms are accepted. Ask the user which they have.

One function decides whether Shop Pay is on. It returns nothing unless the Shop ID, the Client ID, the store domain, one Storefront token and one form of Admin access are all present and well formed, and the database is not in Vercel's temp folder (`sqliteDatabasePath` in `src/lib/sqlite-storage.ts` shows that rule). Add the variables to `README.md` beside `GEMOIRE_DATA_DIR`.

### The pieces

| Piece | What it does |
| --- | --- |
| `src/lib/shop-pay.ts` | No runtime imports, so `node --test` can load it. The settings check. The payment request for a quote, in the browser's shape and in the mutation's shape. The idempotency key. The verdict on a receipt. The two Storefront calls, the Admin token and the receipt query, each taking `fetch` as an argument. |
| `src/lib/admin-repository.ts` | A shared totals function used by `createStorefrontOrder` and by Shop Pay. Stored Shop Pay sessions. A Pending Shop Pay order. Cancelling an unpaid one. `markOrderPaid` guarded for Shop Pay orders. |
| `src/shared/admin-types.ts` | `Order` gains an optional `shopPay` field. |
| `src/app/api/shop-pay/…/route.ts` | Five small routes: `session`, `quote`, `submit`, `complete`, `cancel`. |
| `src/components/commerce/shop-pay-button.tsx` | The client component: the script, the button, the session and its events. |
| `src/components/commerce/product-detail.tsx`, `src/app/products/[slug]/page.tsx` | The page passes the public settings and the opening payment request down, and the component is rendered. |
| `src/app/storefront.css` | One small block. |
| `tests/domain.test.mjs` | New tests. |

### Money

- **Must:** move the totals arithmetic out of `createStorefrontOrder` into one function that takes the priced lines, the discount quote and the settings, and returns subtotal, discount, GST, shipping and total. `createStorefrontOrder` calls it and its results do not change by a cent. Shop Pay calls the same function. Add a test that would fail if the two ever differed.
- A payment request has one line item: the product name as the label, the variant text an order line has (`1.40ct · Platinum (950) · Solitaire · Ring size 12 (India)`, then the engraving if there is one) where the request has room for it, the product's SKU, quantity 1, `requiresShipping: true`, and the price in all four price fields. Send the product's first picture only when it is an `http(s)` address: an uploaded picture is a `data:` URL.
- `subtotal` is the line price. `totalTax` is the GST. `total` is subtotal plus GST plus shipping. `presentmentCurrency` is `USD` and `locale` is `en`.
- Before an address is known: `deliveryMethods` and `shippingLines` are empty and the total has no shipping.
- After an address: one delivery method with the code `insured`, the label "Insured delivery", the amount from the shared function, and `deliveryExpectationLabel: "Made to order"`. A delivery method needs either that label or a minimum and maximum delivery date, and the repo has no delivery dates I would trust. Once the method is selected, `shippingLines` has that one line and `totalShippingPrice.finalTotal` its amount.
- The browser's shape takes numbers. The mutation's `MoneyInput.amount` is a Decimal: send a string with two decimals.
- **Must:** a test for each request that the subtotal is the sum of the final line prices, that the total is subtotal minus discounts plus shipping plus tax, and that nothing is negative.

### The server routes

All are `POST` with JSON and answer with JSON. All answer 404 when Shop Pay is off. None of them trusts an amount from the browser.

1. **`/api/shop-pay/session`** takes the selection: `{ slug, metal, carat, ringSize, engraving }`.
   - It prices the selection with `selectStorefrontProducts`, quantity 1. An error from it (no ring size, engraving, stock, an unknown metal) is a 400 with that message.
   - It makes a source identifier that cannot be guessed, for example `gm-sp-` and a random UUID, and calls `shopPayPaymentRequestSessionCreate`.
   - It stores a Shop Pay session: the source identifier, Shopify's session token, the selection, and the time.
   - It answers `{ token, checkoutUrl, sourceIdentifier, paymentRequest }`.
2. **`/api/shop-pay/quote`** takes `{ sourceIdentifier, shippingAddress, deliveryMethodCode }` and answers `{ paymentRequest }` or `{ errors }`. It prices the stored selection again, so a price the admin changed a minute ago is the price charged. It is the one answer to both `shippingaddresschanged` and `deliverymethodchanged`.
3. **`/api/shop-pay/submit`** takes `{ sourceIdentifier, paymentMethod, deliveryMethodCode, shippingAddress, billingAddress }`.
   - It prices the stored selection again and builds the final request on the server.
   - On the first attempt it creates the Pending order, with the payment method "Shop Pay" and `shopPay: { sourceIdentifier }` on the order. On a later attempt in the same session (a declined card, then another card) it uses the same order.
   - The customer's name and email come from the billing address and the delivery address from the shipping address. `createStorefrontOrder` needs an email: without one, answer with a `generalError` and submit nothing.
   - It calls `shopPayPaymentRequestSessionSubmit` with the session token, the request in the mutation's shape with `paymentMethod` in it, the order's code as `orderName`, and an idempotency key.
   - **Must:** the idempotency key is derived from the source identifier and the payment token (for example a SHA-256 of both). The same attempt then always has the same key, and a new card has a new one.
   - It stores the receipt token on the session and the order, and answers `{ ok: true }` or `{ errors: [{ type: "generalError", message }] }`.
4. **`/api/shop-pay/complete`** takes `{ sourceIdentifier }`.
   - If the order is already Paid, it answers the same thing again. It can be called any number of times.
   - Otherwise it asks the Admin API for the receipt. **Must:** it marks the order Paid only when the state is `COMPLETED`, the receipt's source identifier is this one, and the receipt's total and currency equal the order's.
   - When it marks the order Paid, it replaces the customer's name, email and delivery address with the ones on Shopify's order if those are present, and it sets the `gemoire_storefront_access` cookie the way `src/app/api/checkout/route.ts` does.
   - It answers `{ status: "paid", orderCode, invoiceNumber }`, `{ status: "processing" }` or `{ status: "failed" }`.
   - A receipt that is `COMPLETED` with a different total is neither paid nor cancelled. Log it as an error and answer `processing`. A person has to look at it.
5. **`/api/shop-pay/cancel`** takes `{ sourceIdentifier }`. **Must:** if the session has a receipt token, it asks the Admin API first, and it never cancels an order whose receipt is `COMPLETED`, `PROCESSING`, `READY` or `ACTION_REQUIRED`. Otherwise it cancels the Pending order: status Cancelled, a timeline entry, the stock put back, the customer's order count put back. It never touches a Paid order.

Rules for all of them:

- **Must:** the admin's `mark-paid` action, for an order that has `shopPay`, runs the same check as `complete` instead of marking it paid blindly. If Shopify has not confirmed the payment, it answers with an error that says so. This is also how a person recovers an order whose browser never came back.
- **Must:** never write a token, a client secret or the payment method to a log or into an error message that reaches the browser.
- Send `Shopify-Storefront-Buyer-IP` (the first address in `x-forwarded-for`) when the private Storefront token is used.
- Store Shop Pay sessions in `entity_store` under a kind of their own that is not in `EntityName`, so the admin's generic `/api/admin/[resource]` routes cannot read or write them.
- A GraphQL answer can be HTTP 200 and still carry `errors` or `userErrors`. Check both.

### The button on the page

- The server component passes down the public settings (`shopId`, `clientId`, `debug`, the script address) and the payment request for the product as it opens, or nothing when Shop Pay is off. When it passes nothing, nothing of this component is rendered.
- Render it straight after the Add to cart row: put the element right after the text `{saved ? "♥" : "♡"}</button></div>` in `product-detail.tsx`. The share row's brief puts its row right before the Delivery estimator. Whichever change lands first, the order on the page is: Add to cart, Buy with Shop, Share this product, Delivery estimator.
- Load the script once, configure once, render the button once into a container. Keep the container's height reserved while the script loads so the page does not jump. If the script fails to load, or Shopify removes the button, collapse the container so no gap is left.
- Make the button as wide as the Add to cart row and give it that row's height and corner radius through the three CSS properties. The docs do not say whether `--shop-pay-button-width` accepts a percentage. If it does not, measure the container and set pixels, and update on resize.
- Disable it with `Buttons.disable()` while the selection is not valid (the same two conditions `addToBag()` checks), and show the reason under it with `role="status"`. Enable it when the selection is valid.
- `sessionrequested`: post the current selection to `/api/shop-pay/session` and complete with the server's token, checkout URL, source identifier and payment request. If the server refuses, the docs do not say how to end a session request with an error. Try `completeSessionRequest` with `errors`, and if that does not work, `session.close()`. Either way show the server's message under the button.
- `shippingaddresschanged` and `deliverymethodchanged`: post to `/api/shop-pay/quote` and complete with what comes back. Remember the last shipping address and delivery method code.
- `deliverymethodtypechanged`, `pickuplocationchanged`, `pickuplocationfilterchanged`, `discountcodechanged`: these should not fire, because pickup and discount codes are off. Answer them anyway with the current request, so a surprise cannot hang the window for 15 seconds.
- `paymentconfirmationrequested`: post the source identifier, `session.paymentRequest.paymentMethod`, the delivery method code and both addresses to `/api/shop-pay/submit`. Complete with nothing on success, or with the server's errors.
- `paymentcomplete`: call `session.close()`, then post to `/api/shop-pay/complete`. On `paid`, go to `/account`. On `processing`, ask again every 2 seconds for up to 30 seconds and show "Confirming your payment…". If it is still processing after that, say that the payment is being confirmed and that the order will appear under Account, and do not offer to pay again.
- `paymentattemptfailed`: do **not** close the session. The customer can try another card in the same window.
- `windowclosed`: with `processingStatus.status` of `completed`, do nothing more. With `unknown`, treat it like `paymentcomplete`'s `processing` case. With `failed`, `abandoned`, or no `processingStatus`, post to `/api/shop-pay/cancel`. The server decides whether anything is really cancelled.
- **Must:** every event is completed exactly once, also when your own request fails or times out. Put a 12 second limit on each request to your server and complete with a `generalError` when it passes.
- When the shopper moves to another product, the component unmounts: close any open session and remove listeners.

### Things the docs do not say

Find each of these out in test mode with `debug: true`, and report what you found.

1. How the rendered button is tied to a session. The docs create a button and a session separately and never connect them. My reading is that a click on the button dispatches `sessionrequested` on the session that exists. Find out whether the session has to exist before the click, and whether it can be reused after the window closes or has to be created again.
2. Whether `completeSessionRequest` accepts `errors`.
3. What `ev.shippingAddress` holds before payment: the whole address, or only the city, region, postcode and country.
4. Whether Shop Pay selects a single delivery method by itself and sends `deliverymethodchanged`, or whether the first request after an address should already carry the shipping line.
5. Whether the script works when it is added by `next/script` after the page loads, since the docs ask for it in `<head>`.
6. Which form the Storefront and Admin credentials in the Shop sales channel take.
7. Whether a `USD` charge is accepted for this shop, or whether the shop's own currency has to be used.

## Traps

From the docs:

1. **Two payment request types.** The browser's has `deliveryMethods`, `supportedDeliveryMethodTypes`, `pickupLocations` and `buyerCapabilities`. The mutation's does not. Build the mutation's from your own data. Do not forward the browser's object.
2. **`deliveryMethods` is deprecated in the mutation's input.** Leave it out there.
3. **Discounts are positive numbers.**
4. **A successful submit is not a successful payment.** It only means the payment is queued.
5. **Orders are created in Shopify asynchronously.** Straight after `paymentcomplete` the Admin API may not have the order yet. That is why `complete` can answer `processing`.
6. **Each event may be completed once.** A second call is an error. A missing call hangs the window for 15 seconds and then fails.
7. **`session.close()` in `paymentattemptfailed` takes away the customer's retry.**
8. **A missing `processingStatus` on `windowclosed` does not mean nothing was charged**, if your server already submitted. That is why `cancel` asks the Admin API first.
9. **Client credentials tokens last 24 hours** and the grant only works when the app and the store are in the same Shopify organisation. Otherwise it answers `shop_not_permitted`.
10. **The domain allow list takes origins without a port.** `http://localhost` covers local testing.
11. **If a Content-Security-Policy is ever added to this site**, it has to allow `cdn.shopifycloud.com`, `cdn.shopify.com`, `shop.app`, `shop.com`, `pay.shopify.com`, `*.shopifysvc.com` and `*.stripe.com`. There is none today.
12. **Shop Pay test cards do not work with Shop Pay Installments.**

From the repo:

13. **`createStorefrontOrder` decides Paid or Pending from `settings.paymentEnabled`**, which is the mock gateway's switch. A Shop Pay order is Pending whatever that switch says. Do not create one through the mock path.
14. **`createStorefrontOrder` adds to the customer's order count and lowers stock.** Cancelling has to undo both, in one transaction.
15. **Order codes and invoice numbers are the highest existing number plus one**, worked out inside a transaction. Keep the new order's creation inside one transaction too.
16. **`product-detail.tsx` is keyed by slug and metal** in the page (`key={`${product.slug}-${initialMetal ?? product.metal}`}`), so it remounts when either changes through the URL.
17. **Product pictures can be `data:` URLs.**
18. **The Reset button in the admin's settings wipes every order.** See "Before live payments".
19. **`storefront.css`, `product-detail.tsx` and `tests/domain.test.mjs` are CRLF in the working tree.** Keep them CRLF and do not reformat them. A diff of thousands of lines means your editor rewrote the line endings.
20. **The domain tests cannot import `admin-repository.ts`:** it uses `@/` path aliases. They read source files as text, and import only files with no runtime imports. That is why `src/lib/shop-pay.ts` has none.
21. **Git Bash drops backslashes** in heredocs and in `node -e '…'`. Write files with your file tool.
22. **Other sessions commit in this checkout.** Check the branch and `HEAD` again right before you branch and right before you commit.
23. **The repo is in a OneDrive folder.** `npm run typecheck` can take several minutes.

## Leave these as they are

- **The normal checkout** (`/checkout`, `/api/checkout`), apart from `createStorefrontOrder` calling the shared totals function with the same result. It stays a mock. Replacing it with a real payment provider is a separate piece of work.
- **The bag, the bag drawer and `/cart`.** No Shop Pay button there in this version.
- **The email field on `/checkout`.** Shopify's email recognition component (`createLogin`) belongs there, not on a product page. It is not part of this change.
- **The "Share this product" row** and a "More payment options" link.
- **Refunds, captures, fulfilment and tracking through Shopify's Admin API.** Not in this version. See "Before live payments".
- **Webhooks.** Not in this version. See "Before live payments".
- **Prices, GST and shipping rules.** Use them as they are. Do not change what a normal order costs.
- **The Payment Policy page's text.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `fb957fd` or a later commit, and a clean tree apart from untracked briefs. If a file you need is already modified, stop and say so: that is another session's unfinished work.
2. Ask the user for the credentials listed under "Settings". Put them in `.env.local`, which is ignored by git. Never commit them and never print them.
   - **With credentials:** do Phase A and Phase B.
   - **Without credentials:** do Phase A only, say clearly in your report that nothing was run against Shopify, and leave the settings unset so the button stays off.
3. Create `feat/shop-pay` from the current `HEAD`.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Filter the test output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. My baseline on `fb957fd`: 54 tests, 51 passing. If the share row has landed, it is 56 and 53. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Don't fix them.
5. Record what a normal order costs before you touch `createStorefrontOrder`, so you can prove it did not change: on a copy of the database, place the same three orders through `POST /api/checkout` before and after (a ring with a size, a piece with a discount code from the database, and two lines of one product) and compare every amount on the order and the invoice.

## Verify

### Phase A: without Shopify

Everything here runs against a stand-in for Shopify that you write. It proves GEMOIRE's side. It proves nothing about Shopify's.

1. **A stand-in Shopify server** (a small Node `http` server, kept with your check scripts outside `src/`): the Storefront endpoint with the two mutations, the Admin token endpoint, and the Admin endpoint with the receipt query. It records every request. It can be told to answer `userErrors`, to keep a receipt in `PROCESSING` for a number of calls, to complete it, to fail it, and to complete it with a different total. It refuses a submit whose `paymentRequest` has a field that is not in `ShopPayPaymentRequestInput`.
2. **A stand-in script** served by the same server, which defines `window.ShopPay.PaymentRequest` with `configure`, `build`, `createButton`, `createSession` and `Buttons` as the docs describe them, records what it is given, and lets a check fire each event and see which `complete…` method was called, how often and with what.
3. **Static.** `npm run typecheck` is clean. New tests in `tests/domain.test.mjs`, inserted before the test "payment, shipping and refund mutations keep linked records in sync", cover at least:
   - Shop Pay is off unless every setting is present and well formed, off on Vercel's temp database, and the two test-only settings are ignored when `VERCEL=1`;
   - the payment request for a quote, in both shapes, and the three money rules;
   - the mutation's shape has no field outside the list in "How Shop Pay Wallet works", point 10;
   - the idempotency key is the same for the same source identifier and payment token and different for a different token;
   - the receipt verdict: paid only for `COMPLETED` with the same source identifier, total and currency;
   - `createStorefrontOrder` and Shop Pay use the same totals function;
   - no Shop Pay setting is read from a `NEXT_PUBLIC_` variable, and no route writes a token to the console.

   Then check that each new test can fail: break the rule it guards, see that test fail and no other new one, and undo it. List the breakages and results in your report.
4. **Server checks**, on an isolated production build pointed at the stand-in (see "An isolated server" below):
   - with no settings, a product page's HTML has no Shop Pay container and no `shopify` script, and all five routes answer 404;
   - `session` for a ring without a size is a 400 with the repo's own message, and nothing was sent to the stand-in;
   - `session` with a price of 1 in the body: the request that comes back has the real price;
   - `session` twice gives two different source identifiers;
   - `quote` after the admin's price for that product changed gives the new price;
   - `submit` creates one Pending order with the method "Shop Pay", lowers the stock by one, and sends `orderName` equal to the order's code, a `paymentRequest` with only allowed fields, and the payment token;
   - `submit` again with the same token sends the same idempotency key and creates no second order. With another token it sends another key and still uses the same order;
   - `complete` while the receipt is `PROCESSING` answers `processing` and the order is still Pending;
   - `complete` after `COMPLETED` answers `paid`, the order is Paid with one invoice, the cookie is set, and `/account` with that cookie lists the order. Called five more times, there is still one invoice;
   - `complete` after `COMPLETED` with a different total leaves the order Pending;
   - `cancel` with no receipt cancels the order and the stock is back. `cancel` after `COMPLETED` cancels nothing;
   - the admin's `mark-paid` on a Pending Shop Pay order whose receipt is not complete answers with an error and the order is still Pending;
   - the three normal orders from "Before you start", step 5, cost exactly what they did.
5. **Browser checks** in headless Chrome with the stand-in script:
   - with settings, the button's container is directly under the Add to cart row and as wide as it, and the page does not move when the button appears;
   - on a ring, the button is disabled and the reason is shown until a size is chosen;
   - when the stand-in removes the button, no gap is left;
   - each event is answered with exactly one `complete…` call, also when the server route is made to fail or to hang for 20 seconds;
   - the whole run: click, address, delivery method, pay, complete, and the browser is on `/account` with the order;
   - a declined attempt, then a second one: one order, two idempotency keys, the session not closed in between;
   - the window closed before paying: `cancel` was called and the order is Cancelled;
   - no uncaught errors and no `console.error`.

### Phase B: Shopify Payments test mode

Only with real credentials, and with `SHOP_PAY_DEBUG=1`. Run the site where the database is durable and the address is in the Domains allow list: `next start` on this machine at `http://localhost:<port>` is enough.

1. Confirm in the Shopify admin that Shopify Payments is in **test mode** before any payment. If you cannot confirm it, stop.
2. Answer the seven questions under "Things the docs do not say".
3. Run the list from Shopify's own "Test the integration" step that applies here:
   - a successful payment with `4242 4242 4242 4242` (card nickname `test_card`);
   - a declined card (`4000 0000 0000 0341`), then a successful retry in the same window;
   - a shipping address change and a delivery method change;
   - the window closed before paying;
   - the window closed straight after clicking Pay now;
   - the same product bought twice in a row.
4. After each, compare three things: the GEMOIRE order, the order in the Shopify admin (its name is the GEMOIRE code), and the amount on both.
5. Look at the button on a desktop and on a phone-sized viewport and take screenshots.

### An isolated server

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s. Don't stop a server another session started.
2. `git archive HEAD | tar -x -C <temp>/site` (in Git Bash give `tar -C` a POSIX path), then copy your changed files over it.
3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`. The checks write orders, so always use a copy.
4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>` with the settings in the environment.
6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy.

The headless Chrome driver the other briefs used is `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sub\cdp3.mjs`. Wait for network idle before navigating away or closing Chrome: on `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.

## Commit

Commit by path, which leaves out whatever else is staged. Add new files first. Two commits are easier to review than one:

1. `refactor: work out order totals in one function` (the shared totals function and its test, with no change in behaviour);
2. `feat: add a Buy with Shop button on product pages` (everything else).

Never commit `.env.local` or any credential. Don't push.

## Report

In your final message give:

- which phases you ran, and for Phase B the answers to the seven open questions;
- the diff;
- the baseline and final test numbers, and the results of breaking each new test's rule;
- the measured result of each server and browser check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, anything in the docs that differed from this brief, and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- A "Buy with Shop" button under Add to cart on product pages. It is Shopify's own button, and it opens Shop Pay's window to pay for that one piece.
- It appears only when the Shopify settings are in place. Without them the site looks exactly as before.
- Whether it has been run against Shopify, and in which mode.

**Decisions made for you, which you can change**

- **The button buys the piece on the page, not the bag.**
- **Shop Pay charges in US dollars**, also when the shopper is viewing prices in another currency.
- **Shop Pay charges the price plus 18% GST**, because that is what an order costs on this site today. The product page shows the price without GST, so a piece shown at $2,831 is $3,341 in the Shop Pay window. Please confirm the tax rule for the business that holds the Shopify Payments account.
- **Delivery is one method, "Insured delivery", with the note "Made to order".** It is free, as on the rest of the site.
- **Every country's address is accepted.** I found no list of countries GEMOIRE ships to. Give one if some must be refused.
- **Promo codes cannot be entered in the Shop Pay window** in this version. They still work in the normal checkout.
- **After paying, the customer lands on the Account page**, where the order is listed. There is no separate thank-you page.

**Before live payments**

The button must stay in Shopify Payments test mode until all of these are done. None of them is part of this change.

1. **A Shopify Payments account for a business in a supported country.** India is not supported.
2. **A durable database.** On Vercel today the order database is a temporary file. Each server instance has its own and a redeploy deletes it. The button turns itself off there. Live payments need a host with a persistent disk, or a hosted database.
3. **The site's normal checkout is still a mock.** With Shop Pay live, the site would take real money through one button and pretend to through the other.
4. **Order emails.** Shopify sends the customer nothing for these orders, and this site sends no email at all yet.
5. **Refunds.** The admin's Refund button changes this site's records only. A Shop Pay payment has to be refunded in the Shopify admin until that button is connected.
6. **Webhooks and a scheduled re-check.** Shopify's go-live list asks for the `ORDERS_CREATE` and `ORDER_TRANSACTIONS_CREATE` webhooks and a reconciliation job. In this version an order whose customer closed the window too early stays Pending until someone presses "mark paid" on it in the admin, which asks Shopify.
7. **Tracking.** For the customer to follow the parcel in the Shop app, shipping details have to be sent to Shopify when an order is marked shipped.
8. **The admin's Reset button** deletes every order. It has to be removed or locked before real orders exist.
9. **The tax and currency questions above**, answered.
10. **PCI DSS.** Shopify is responsible for its own payment window. The site owner is responsible for every page that shows the button and for the scripts on those pages.
11. **The live site address added to the Domains allow list** in the Shop sales channel, and `SHOP_PAY_DEBUG` unset.
