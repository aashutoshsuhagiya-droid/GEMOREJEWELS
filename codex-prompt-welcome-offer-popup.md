# Codex prompt: a "welcome offer" scratch card popup, run from the admin, with the discount applied through to checkout

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin is styled with Tailwind classes. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The site owner's note, in short:

> ourosjewels.com shows a data collection popup: a scratch card that reveals a discount, then asks for the visitor's details. Check how it works end to end. We want the same idea on our site, run from our admin, with the discount working all the way to checkout. The UI must look like our site, not a copy of theirs.

Two screenshots came with it. They are not in the repo. They show the reference popup (a black full-screen panel, "HOW LUCKY ARE YOU THIS BLACK FRIDAY? / SCRATCH TO REVEAL", a gold card that reads "SCRATCH HERE") and the red pill it leaves behind when closed ("Don't Miss Your 40% Off ×").

## Read this first

**I did not build or run this change.** What I did:

- drove the reference popup in headless Chrome on 2026-12-04, on a 1440×900 desktop and a 390×844 phone, with real mouse and touch events, and read the settings its popup app loads. The next section is what I measured;
- read this repo at `8b3d440` (`main`) on 2026-12-04. Every statement below about the repo is from that;
- ran `npm run test:domain` there: 65 tests, 62 passing;
- asked the live site to price a code: `POST /api/discounts/validate` with `GEMOIRE-10` and one ring answered 200 with 10% off, and an unknown code answered 404 "That code is not active.".

No code in this brief was run. Where a behaviour depends on a browser, check it in one.

## What the reference does

Use this for the behaviour. Do not use it for the look or the words.

- It is a rented popup app on a Shopify store. There is nothing to install here: we build our own.
- **It opens 40 seconds after a page opens.** Its setting is "time on page: 40", and it opened at 40.8, 41.3, 41.4 and 41.6 seconds in four runs. The count starts again on every page.
- **It opens early when the visitor looks like leaving.** On desktop, when the mouse leaves the page (it opened at 15.9 seconds). On a phone, when the page is scrolled up by more than 500px within 200ms (it opened at 24.6 seconds).
- **Step 1, the scratch card.** A 300×220 card covered by a gold picture. Dragging rubs the cover away. The step unlocks when 40% of the cover is gone: two passes cleared 21% and 33% and did nothing, the third unlocked it. The cover fades, "You got 40% off" shows, and a "Claim My Reward" button appears.
- **The prize is not a draw.** "You got 40% off" is fixed text. Every visitor gets the same offer.
- **Step 2, email.** "YOU'VE UNLOCKED 40% OFF! Enter your email to claim your Black Friday savings." An empty submit shows "Email is required" and sends nothing.
- **Step 3, phone, optional.** A phone field, a "Claim your discount now" button and a "No, thanks." button that skips it.
- **Step 4, the code.** "Black Friday Savings Activated! Discount auto applied at checkout", the code with a copy button, and "Shop now".
- **Closing with the X does not end it.** The popup shrinks to a pill at the bottom left. Pressing the pill reopens the popup at the step the visitor had reached. The pill has its own ×. After that × nothing came back on the next page in 60 seconds. Its setting says it may show again after 5 days.
- I did not submit an email or a phone number on their site. Steps 3 and 4 are from its settings, not from watching them.

## What the site does today

- **Discount codes exist.** Admin → Discounts (`src/components/admin/repository-discounts-screen.tsx`) creates a `Discount` (`src/shared/admin-types.ts`): a code, `percentage`, `fixed` (a USD value) or `shipping`, a scope, an expiry date, a usage cap and a status.
- **The server prices every code.** `discountForSelections` in `src/lib/admin-repository.ts` accepts a code when its status is `active`, `new Date(expiresAt)` is not in the past, and `usageCount < usageCap`. `POST /api/discounts/validate` returns the quote. `POST /api/checkout` prices the order again with the code, and `createStorefrontOrder` adds 1 to `usageCount`.
- **The bag keeps a code in memory only.** `CartProvider` (`src/components/commerce/cart-store.tsx`) holds `promotion` in React state. `addItem`, `updateQuantity` and `removeItem` all call `setPromotion(null)`, so any change to the bag drops the code and the shopper has to type it again on `/cart`. The bag itself is also only in memory.
- **Where a code shows.** `/cart` has the code field and a "Discount · CODE" line. `/checkout` shows "CODE applied · … off" and sends `discountCode`. The bag drawer (`cart-drawer.tsx`) shows the subtotal only. Its buttons go to `/cart` and straight to `/checkout`.
- **Email sign-ups exist.** `Subscriber` is `{ id, email, addedAt, source, unsubscribed }`. `POST /api/storefront/newsletter` saves one with the source "Newsletter band". The homepage band and the footer form both post to it. Admin → Newsletter (`RepositoryNewsletterScreen` in `src/components/admin/repository-marketing-content.tsx`) lists them, filters them and exports a CSV. There is no phone field anywhere.
- **Nothing sends email or SMS.** The repo has no mail or message provider.
- **Settings.** `StoreSettings` is one record. `currentSettings()` spreads the seed under what is stored and merges `billing`, `bankDetails` and `igi` one level deep. `src/app/api/admin/[resource]/route.ts` has a `storefront-config` branch that reads and writes a slice of it for any signed-in admin user. Copy that pattern.
- **Editable pictures.** `src/lib/site-images.ts` lists picture slots with an upload size each. Admin → Site images edits them. A server component reads one with `siteImage("<key>")` from `src/lib/site-image-store.ts`.
- **The root layout wraps everything**, the admin included. `src/app/layout.tsx` renders `<Header/>`, the page and `<Footer/>` inside `CurrencyProvider` and `CartProvider`. The admin hides the storefront header and footer with CSS (`src/components/admin/shell.tsx`, `body:has(.admin-root) …{display:none}`).
- **Layers.** Header `z-index: 50`, mobile menu 60, phone filter panel 70, bag drawer 80, currency list 85. The existing backdrops are `rgba(16, 14, 13, 0.4)` with `backdrop-filter: blur(4px)`.
- **Dialog behaviour.** `useDialogFocus` (`src/components/admin/use-dialog-focus.ts`, already used by the storefront bag drawer) moves focus in, keeps Tab inside, closes on Escape and gives focus back. It focuses the element marked `data-autofocus` first.
- **Copying text.** `src/components/commerce/share-product.tsx` copies with `navigator.clipboard` and falls back to a hidden text field where the page is not https.

## What to build

One feature, called **Welcome offer** everywhere (screen name, file names, storage keys).

The site owner decided these three:

1. **The popup asks for an email, then for a phone number. The phone step can be skipped.**
2. **One common code.** The admin picks one of the codes from Admin → Discounts. Everyone who signs up gets that code.
3. **It must look like GEMOIRE**, not like the reference.

The rest are my decisions. They are listed again in the Report so the client can change them.

4. **Four steps:** scratch card → email → phone (when the admin has it switched on) → the code.
5. **The offer the card reveals is read from the chosen discount**, never typed: "10% off", "$50 off" in the shopper's currency, or "Free shipping". The popup cannot promise something the code does not give.
6. **No "luck" wording.** Everyone gets the same offer, so the popup says "reveal your welcome offer" and does not suggest a draw.
7. **It opens after a set time on the site**, 40 seconds unless the admin changes it. The count runs across pages and reloads in the same tab. It does not start again on each page as the reference does.
8. **It opens early when the visitor looks like leaving**, if the admin leaves that switched on: the mouse leaves through the top of the page on a desktop, or a fast scroll up on a touch screen. Never in the first 5 seconds.
9. **It never interrupts.** It waits while the bag drawer, the mobile menu or the phone filter panel is open, while the shopper is typing in a field, and while the tab is in the background. It never shows on `/cart`, `/checkout`, `/invoice/…`, `/login`, `/account` or `/admin/…`.
10. **Closing it leaves a small tag at the bottom left.** The tag reopens the popup at the step the visitor reached. The tag's own × puts everything away for 5 days (the admin can change the number).
11. **The code reaches the visitor only after a valid email.** It is not in the page's HTML, in the props of any component, or in any answer a visitor can get without posting an email.
12. **No email or SMS is sent.** The code is shown on screen and remembered in that browser.
13. **The bag applies the remembered code by itself**, and applies it again after every change to the bag. The server still prices it, exactly as it does for a typed code.
14. **After an order is placed with the code, that browser stops applying it.**
15. **The scratch card has a button that reveals it without scratching**, for keyboards, screen readers and anyone who would rather not.
16. **Admin → Welcome offer** switches it on and off, picks the code, sets the two lines of text, the timing and the phone step, shows why it is not showing when it is not, and has a preview.
17. **The popup's picture is a slot in Admin → Site images.**
18. **It starts switched off.** Nothing appears on the storefront until the admin picks a code and switches it on.

## Design

### The pieces

| File | What it is |
| --- | --- |
| `src/lib/welcome-offer.ts` | New. The rules, with no runtime imports so `tests/domain.test.mjs` can load it. |
| `src/shared/admin-types.ts` | `WelcomeOfferSettings`, `StoreSettings.welcomeOffer`, `Subscriber.phone?`. |
| `src/lib/admin-repository.ts` | The seed default, the one-level merge, `getWelcomeOffer()`. |
| `src/app/api/admin/[resource]/route.ts` | A `welcome-offer` branch for GET and POST. |
| `src/app/api/storefront/welcome-offer/route.ts` | New. POST only: the email step and the phone step. |
| `src/components/marketing/welcome-offer.tsx` | New. The popup, the scratch card and the tag. |
| `src/components/marketing/welcome-offer-storage.ts` | New. Reads and writes what the browser remembers. Used by the popup, the bag and checkout. |
| `src/app/layout.tsx` | Mounts the popup inside `CartProvider`, after `<Footer />`. |
| `src/components/commerce/cart-store.tsx`, `cart-drawer.tsx`, `src/app/checkout/page.tsx` | The code in the bag. |
| `src/components/admin/welcome-offer-screen.tsx`, `src/app/admin/welcome-offer/page.tsx`, `src/components/admin/sidebar.tsx` | The admin screen. |
| `src/components/admin/repository-marketing-content.tsx` | A Phone column in Newsletter and its CSV. |
| `src/lib/site-images.ts` | One new slot in a new group. |
| `src/app/storefront.css` | The styles, in one block with a comment that names this feature. |

### Settings

```ts
export type WelcomeOfferSettings = {
  enabled: boolean;        // false
  discountId: string;      // "" — the id of a Discount
  heading: string;         // "A little something for your first piece" — 60 characters at most
  text: string;            // "Scratch the card to reveal your welcome offer." — 140 at most
  delaySeconds: number;    // 40 — a whole number from 5 to 600
  exitIntent: boolean;     // true
  askPhone: boolean;       // true
  showAgainDays: number;   // 5 — a whole number from 1 to 90
};
```

- Add `welcomeOffer` to `StoreSettings`, to the seed, and to the merges in `currentSettings()` and `updateSettings()`, the way `billing` is merged. A database saved before this change has no such key and must read as the defaults.
- `normalizeWelcomeOffer(input, current)` in `src/lib/welcome-offer.ts` trims the two texts, cuts them to their limits, rounds and clamps the two numbers, and keeps the current value for anything missing or of the wrong type. An empty heading or text becomes the default.
- The heading and text are plain text. Render them as text, never as HTML.

### When the offer is live

`adminRepository.getWelcomeOffer()` returns `{ settings, discount, live, problem }`.

- `live` is true when `enabled` is true, `discountId` names a discount that exists, and that discount passes the same three checks as `discountForSelections`: status `active`, `new Date(expiresAt)` not in the past, `usageCount < usageCap`. Put the three checks in one exported function in `src/lib/welcome-offer.ts` and use it here.
- `problem` is one sentence for the admin when `enabled` is true and `live` is false: "No discount code is chosen.", "WELCOME10 no longer exists.", "WELCOME10 is not active.", "WELCOME10 expired on 2026-12-31." or "WELCOME10 has reached its usage limit (100 of 100).".
- When the offer is not live the storefront shows no popup and no tag. A browser that already holds the code keeps trying it in the bag (see "The code in the bag").

### What the layout passes

`RootLayout` is a server component and already reads the repository. When the offer is live it passes this to `<WelcomeOffer>`, and `null` when it is not:

```ts
{ heading, text, offer: { type, value }, delaySeconds, exitIntent, askPhone, showAgainDays }
```

plus the picture from `siteImage("welcome.picture")`. **The code and `discountId` are never in these props**: client component props are written into the page's HTML.

### What the browser remembers

`localStorage["gemoire-welcome-offer"]` holds one JSON object. No email and no phone number is ever stored in the browser.

```ts
type WelcomeVisitor = {
  v: 1;
  status: "new" | "minimized" | "dismissed" | "claimed" | "used";
  step: "scratch" | "email" | "phone" | "code";
  scratched: boolean;
  dismissedAt?: number;     // ms, set when the tag's × is pressed
  subscriberId?: string;    // lets the phone step add to the right record
  code?: string;            // set when the email step succeeds
};
```

| Status | Meaning | What shows |
| --- | --- | --- |
| nothing stored, or `new` | never opened | the popup, when its time comes |
| `minimized` | opened at least once, not finished | the tag |
| `dismissed` | the tag's × was pressed | nothing until `showAgainDays` have passed, then as `new` (keeping `scratched`) |
| `claimed` | the email step succeeded | nothing. The bag applies `code` |
| `used` | an order was placed with the code, or the server said the code is over | nothing, and the bag stops applying it |

- Set `minimized` at the moment the popup opens by itself. A reload then shows the tag, not the popup again.
- `sessionStorage["gemoire-welcome-first-seen"]` holds the time of the visitor's first page in this tab. The delay counts from it.
- Every write also runs `window.dispatchEvent(new Event("gemoire-welcome-offer"))`, so the bag hears a claim made on the same page.
- Wrap every storage read and write in `try`/`catch`. Where storage is blocked, keep the state in a module variable so the popup still works on that page.
- `parseVisitor(raw)` and `shouldAutoOpen(visitor, now, showAgainDays)` belong in `src/lib/welcome-offer.ts`, where they can be tested. Anything unreadable parses as `new`.

### When it opens

The popup component renders nothing on the server and on its first client render. It reads storage in an effect. This avoids a hydration mismatch.

- **By time.** Once a second, open when `shouldAutoOpen` is true, `Date.now() - firstSeen >= delaySeconds * 1000`, and nothing in the next list is in the way.
- **Early, when `exitIntent` is on and at least 5 seconds have passed:**
  - on a device that matches `(hover: hover) and (pointer: fine)`: a `mouseleave` on `document.documentElement` with `clientY <= 0`;
  - on any other device: read `window.scrollY` every 200ms, and trigger when it has dropped by more than 500px since the last reading.
- **Wait, and look again a second later, while any of these is true:**
  - `document.visibilityState` is not `visible`;
  - `.cart-drawer.open`, `.mobile-menu.open` or `.filters.mobile-open` is in the page;
  - another `[role="dialog"][aria-modal="true"]` that is not `aria-hidden="true"` is in the page;
  - `document.activeElement` is an `input`, `textarea`, `select` or an editable element.
- **Never on these paths**, for the popup and the tag both: `/admin`, `/login`, `/cart`, `/checkout`, `/invoice`, `/account`, and anything under them. Use `usePathname()`.

### The flow

| Step | Eyebrow | Heading | Text | Controls |
| --- | --- | --- | --- | --- |
| scratch | A thoughtful welcome | the admin's heading | the admin's text | the card; "Or reveal it for me"; after the reveal, "Claim my offer" |
| email | Your welcome offer | "{offer} is yours" | Enter your email to see your code. | email field; "Show my code" |
| phone | One more thing | Add your phone number? | Optional. We will use it for order updates and the occasional offer. | country code and number; "Save my number"; "No, thanks" |
| code | Welcome offer unlocked | "{offer} on your order" | It is applied in your bag automatically on this device. | the code with "Copy"; "Start shopping" |

- `{offer}` is "10% off" for a percentage, `formatMoney(value)` + " off" for a fixed value (the value is in USD and `formatMoney` from `useCurrency()` converts it), and "Free shipping" for a shipping code. For a shipping code the headings read "Free shipping is yours" and "Free shipping on your order".
- **Email step.** Under the button, in 12px muted text: "By continuing you agree to receive emails from GEMOIRE. You can unsubscribe at any time." and a link "Privacy policy" to `/privacy-policy`. An empty field shows "Enter your email address." without calling the server. A server error shows under the field with `role="alert"`. While the request runs the button reads "One moment…" and is disabled.
- **On success of the email step:** store `status: "claimed"`, `code` and `subscriberId`, then go to the phone step, or to the code step when `askPhone` is false.
- **Phone step.** A `<select>` of country codes and a `type="tel"` field with `autoComplete="tel-national"`. The list: +91 India, +1 United States and Canada, +44 United Kingdom, +61 Australia, +971 United Arab Emirates, +65 Singapore, +64 New Zealand, +49 Germany, +33 France, +974 Qatar, +966 Saudi Arabia. Preselect from the browser's time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) with `dialCodeForTimeZone` in `src/lib/welcome-offer.ts`: `Asia/Kolkata` and `Asia/Calcutta` give +91, `Europe/London` +44, anything starting `Australia/` +61, `Asia/Dubai` +971, `Asia/Singapore` +65, `Pacific/Auckland` +64, `Europe/Berlin` +49, `Europe/Paris` +33, `Asia/Qatar` +974, `Asia/Riyadh` +966, and everything else +1. Do not use the shopper's currency for this: the currency list has no INR. "No, thanks" and a saved number both go to the code step. A number that fails shows "Enter a valid phone number.".
- **Code step.** "Copy" copies the code the way `share-product.tsx` does and reads "Copied" for 2.5 seconds. "Start shopping" closes the popup. From here closing leaves no tag.
- **Reopening** from the tag shows the stored step. When `scratched` is true the card is already revealed and "Claim my offer" is there.
- **Closing.** The × in the corner, a press on the backdrop and Escape all do the same thing: before the email step succeeds they leave the tag; after it they close everything.

### How it looks

It must read as part of this site: linen, forest green, soft gold, the editorial serif, pill buttons. Use the existing tokens (`--cullen-linen`, `--cullen-forest`, `--cullen-gold`, `--cullen-gold-light`, `--cullen-charcoal`, `--cullen-muted`, `--cullen-border`, `--display`, `--sans`, `--heading-weight`) and the existing classes `.eyebrow` and `.button`.

Not from the reference: no black panel, no red buttons, no full-screen blackout, no sale shouting, no countdown.

- **Backdrop:** `rgba(16, 14, 13, 0.4)` with `backdrop-filter: blur(4px)`, `z-index: 95`. The dialog is 96, above the bag drawer (80) and the currency list (85).
- **Desktop and tablet (768px and wider):** a centred panel, `width: min(880px, calc(100vw - 48px))`, 10px corners like the product page's share row, a soft shadow. Two columns: the picture on the left at 44% of the width, filling the height and cropped with `object-fit: cover`; the content on the right on `--cullen-linen` with 48px 44px padding, centred text, `min-height: 480px`.
- **Phone (767px and narrower):** a sheet fixed to the bottom, full width, 16px top corners, `max-height: 92dvh`, scrolling inside itself, no picture, padding `28px 20px max(24px, env(safe-area-inset-bottom))`. Write the media query with literal pixels: `var()` does not work in a media query condition (see the comment at the top of `globals.css`).
- **Close button:** top right of the panel, a 44px square touch area, a thin charcoal ×, `aria-label="Close"`.
- **Heading:** `var(--display)`, `font-weight: var(--heading-weight)`, 34px with 1.15 line height, 28px on a phone. Text: 15px, `--cullen-muted`, 1.65 line height.
- **Fields:** 52px high, pill shaped, transparent with a 1px charcoal border, like `.email-row input`. The field sits above its button. Each is as wide as the card (300px, or the full width when the column is narrower).
- **"No, thanks" and "Or reveal it for me":** plain text buttons, 13px, underlined, `--cullen-muted`, with a 44px high touch area.
- **The code:** in a box with a 1px dashed `--cullen-gold` border on `--cullen-gold-light`, the code in 20px charcoal with 0.12em letter spacing, the "Copy" button inside the box on the right.
- **The tag:** fixed at the bottom left, 16px from the edges (12px on a phone, plus `env(safe-area-inset-bottom)`), `z-index: 55` (above the header, under the menus). A 44px high forest green pill with a white 12px uppercase label "Your welcome offer" and, inside the pill on the right, its own × button with `aria-label="Hide the welcome offer"`. The label and the × are two separate buttons.
- **Movement:** the desktop panel fades in and rises 8px over 250ms; the phone sheet slides up over 300ms; both use `cubic-bezier(0.16, 1, 0.3, 1)`, the site's curve. Under `prefers-reduced-motion: reduce` nothing moves or fades.
- **The picture** is decorative: `alt=""`. Render it the way the homepage renders a slot picture, including `imageNeedsUnoptimized`.

### The scratch card

- **Size:** `width: min(300px, 100%)`, `aspect-ratio: 15 / 8`, 12px corners.
- **Underneath:** `--cullen-gold-light`, a 1px dashed `--cullen-gold` line 8px inside the edge, the offer in the display serif at 40px in `--cullen-forest`, and "your welcome offer" under it in 11px uppercase `--cullen-charcoal` text (`--cullen-muted` is only 4.37:1 on this background). This layer is `aria-hidden` until the reveal.
- **The cover is a `<canvas>` painted in code**, not a picture: a diagonal gold gradient (about `#E2CFA9` → `#C5A880` → `#B08F60`), one soft lighter band across it, and "SCRATCH HERE" in the centre in `--cullen-forest` uppercase sans with wide letter spacing. Not white: white on this gold is about 2.3:1, forest is 5.6:1. Size the canvas to its CSS size times `devicePixelRatio` (2 at most). Paint after `document.fonts.ready`. The canvas is `aria-hidden`.
- **Scratching uses pointer events**, which cover mouse, touch and pen. On `pointerdown` call `setPointerCapture` and erase a dot. On `pointermove` while pressed, erase a line from the last point. Erase with `globalCompositeOperation = "destination-out"`, a 48px wide line with round caps and joins.
- **`touch-action: none` on the canvas**, so the page does not scroll while a finger scratches.
- **Unlock at 40%.** After a stroke, in one `requestAnimationFrame`, read the canvas with `getImageData` and count the share of pixels whose alpha is 0. Reading every fourth pixel in each direction is enough. At 0.4 or more, reveal. Export the two numbers (0.4 and 48) from `src/lib/welcome-offer.ts`.
- **Reveal:** fade the canvas out over 200ms and remove it, store `scratched: true`, show "Claim my offer" and hide "Or reveal it for me". A `role="status"` line that only screen readers see says "Your welcome offer is {offer}.".
- **"Or reveal it for me"** does the same reveal. It is a real button, so Enter and Space work.

## The code in the bag

- **Applying.** In `CartProvider`, when there are items, `promotion` is `null`, and the browser holds `status: "claimed"` with a `code`, post the same body the cart page posts to `/api/discounts/validate` and call `setPromotion` with the answer. Run this when the items change and when the `gemoire-welcome-offer` event fires.
- **Once per bag.** Remember the last bag you tried (the item keys, the quantities and the code) and do not ask again for the same one. This also stops a loop, and it stops the welcome code jumping in right after the shopper typed a code that failed.
- **Late answers.** Ignore an answer when the bag has changed since the request was sent.
- **When the server says the code is over** (404, 410 or 409 from the validate route): store `status: "used"` and remove `code`. For any other failure (422 not valid for these pieces, 400 such as a ring with no size, a network error) do nothing, and try again at the next change to the bag.
- **A code the shopper typed stays.** While `promotion` is set, do nothing.
- **The drawer.** Under the Subtotal row in `cart-drawer.tsx`, when `promotion` is set, show a second row in the same `.subtotal` style: "Discount · CODE" and "−{amount}", or "CODE · free shipping" for a shipping code.
- **After an order.** In `src/app/checkout/page.tsx`, where the order succeeds and `clear()` is called, if the order's code is the stored welcome code, store `status: "used"` and remove `code`.
- **The server is unchanged.** `/api/discounts/validate`, `/api/checkout`, `discountForSelections` and `createStorefrontOrder` already do the pricing, the refusals and the usage count. Do not change the messages `discountForSelections` throws: the validate route turns them into status codes.

## Server and data

### `POST /api/storefront/welcome-offer`

`export const dynamic = "force-dynamic"`. Two bodies:

- **`{ email }`**
  - Trim and lower-case it. Refuse with 400 "Enter a valid email address." when it is longer than 254 characters or fails the test the newsletter route uses.
  - When the offer is not live, answer 409 "This offer has ended.".
  - Find a subscriber with that email, ignoring case. If there is one, save it with `unsubscribed: false` and keep its `source`. If not, create `{ id: "sub-<uuid>", email, addedAt, source: "Welcome offer", unsubscribed: false }`.
  - Answer `{ subscriberId, code, type, value }`, 200 for an existing subscriber and 201 for a new one.
- **`{ subscriberId, phone }`**
  - `phone` must be `+` and 8 to 15 digits, first digit not 0 (`/^\+[1-9]\d{7,14}$/`). Otherwise 400 "Enter a valid phone number.".
  - An unknown `subscriberId` answers 404.
  - Save `phone` on the subscriber only when it has none. Answer `{ ok: true }` either way.

The client builds the number with `normalizePhone(dialCode, typed)` from `src/lib/welcome-offer.ts`: remove spaces, dashes, dots and brackets; when what was typed starts with `+`, use it as it is; otherwise drop one leading 0 and put the dial code in front. The server checks the result again.

Leave `/api/storefront/newsletter` and `/api/storefront/subscribers` as they are.

### `welcome-offer` in `src/app/api/admin/[resource]/route.ts`

Any signed-in admin user, like Discounts.

- **GET** answers `{ settings, live, problem, offer, storageIsTemporary }`. `offer` is `{ type, value }` of the chosen discount, or `null`. `storageIsTemporary` is `process.env.VERCEL === "1"` with no `GEMOIRE_DATA_DIR` set, which is when `sqliteDatabasePath` (`src/lib/sqlite-storage.ts`) uses the temp folder.
- **POST `{ value }`** runs `normalizeWelcomeOffer`. When `enabled` is true and the chosen discount is missing or fails the three checks, answer 400 "Choose an active discount code before switching the offer on.". Otherwise save with `adminRepository.updateSettings({ welcomeOffer })` and answer as GET does.

## The admin screen

`/admin/welcome-offer`, titled "Welcome offer", in the sidebar's Marketing group after Newsletter with the `spark` icon. Match the Discounts screen: the same heading block, white cards with the `#e3e0dc` border, the same field and button classes.

1. **Status.** A switch, and one line under it: "Live on the storefront.", "Switched off.", or "Not showing: " and the `problem` sentence, in red.
2. **Discount code.** A select of the discounts that pass the three checks, each as "WELCOME10 · 10% · expires 2027-12-31 · 3 of 1000 used". Under it "Shoppers will see: 10% off". A link "Create a code in Discounts" to `/admin/discounts`. A note: "Everyone who signs up gets this code. Give it a usage cap high enough for the whole campaign: when the cap is reached the popup stops showing."
3. **Words.** Heading (60) and Text (140), each with a character count.
4. **Timing.** "Open after … seconds on the site" (5 to 600). A switch "Also open when the visitor is about to leave". "After a visitor hides it, wait … days" (1 to 90).
5. **Phone number.** A switch "Ask for a phone number after the email (the visitor can skip it)".
6. **Picture.** "The picture on the left of the popup is under Site images → Welcome offer popup. Upload 1000 × 1200 px." with a link to `/admin/site-images`.
7. **Save**, and **"Preview on the storefront"**, which opens `/?welcome-offer=preview` in a new tab. The preview button is disabled, with the reason beside it, until a discount is chosen and the form has no unsaved changes.
8. **Numbers.** "Sign-ups from this popup: N (M with a phone number)", counted from subscribers whose `source` is "Welcome offer". "Orders that used WELCOME10: 3 of 1000", from the discount.
9. **When `storageIsTemporary` is true**, a notice at the top: "This server keeps its database in temporary storage. Sign-ups collected here can be lost when the site restarts or is redeployed. Export the list from Newsletter often, or move the database to permanent storage (README, "SQLite storage and Vercel")."

**The preview.** When the page address has `?welcome-offer=preview`, the popup component fetches `/api/admin/welcome-offer`. On 200 with an `offer`, it opens at once from the scratch step with the saved settings, whether the offer is switched on or not. In a preview nothing is read from or written to storage, the email and phone steps do not call the server, and the code step shows `PREVIEW`. On 401 the query is ignored.

**Newsletter.** In `RepositoryNewsletterScreen` add a Phone column after Email (an en dash when empty), add "Phone" to the CSV after "Email", and let the search match the phone.

**Site images.** Add the group "Welcome offer popup" to `SiteImageGroup` and `siteImageGroups`, and one slot: key `welcome.picture`, label "Popup picture", where "The left half of the welcome offer popup on desktop and tablet. Not shown on phones.", 1000 × 1200, `fit: "cover"`, `tip: CENTRE_TIP`, and a default built with the file's own `unsplash(RINGS, …)` helper.

## Accessibility

- The panel is `role="dialog"`, `aria-modal="true"`, `aria-labelledby` its heading. Use `useDialogFocus`. Put `tabIndex={-1}` and `data-autofocus` on the heading, so a screen reader starts at the title and not at the close button.
- While the dialog is open set `document.body.style.overflow = "hidden"` and put back the earlier value on close, as `src/components/admin/orders.tsx` does.
- When the step changes, move focus to the new heading.
- Every control is at least 44px high. Every field has a label that a screen reader can read.
- Errors use `role="alert"` and are 12px text in `#B42B2D`. `--cullen-red` is 4.44:1 on linen, just under the 4.5:1 that small text needs; `#B42B2D` is 6.1:1.
- Contrast on linen, computed from the tokens: `--cullen-muted` 4.68:1 and `--cullen-forest` 12.3:1 pass. `--cullen-gold` is 2.2:1, so it is for the eyebrow and for lines only, as elsewhere on the site.

## Traps

1. **The root layout wraps the admin.** Without the path check the popup opens over `/admin`.
2. **The code must not leak.** Not in the layout's props, not in the page HTML, not in any GET a visitor can call. Check it in "Server checks".
3. **Hydration.** Render nothing until the effect has read storage.
4. **`src/app/layout.tsx` line 43 is one long line**, as are parts of `cart/page.tsx` and `checkout/page.tsx`. Make the smallest edit that works. Do not reformat them.
5. **Storefront fields get global rules** from `globals.css` line 77 (`:where(body:not(:has(.admin-root))) :where(input…)`). They have no specificity, so a class rule wins.
6. **The admin gives every button, input and select a 48px minimum height** (`globals.css` line 90).
7. **A domain test checks that every picture slot is read by a page** ("slot that no page reads", near line 453 of `tests/domain.test.mjs`). It reads a fixed list of files. Add `src/app/layout.tsx` to that list, or the new slot fails it.
8. **Two domain tests list files.** "all requested admin destinations are implemented as App Router pages" and "storefront integration routes cover checkout, navigation, settings and content". Add the new page and the new route to them.
9. **An expiry date ends early.** `new Date("2026-12-31")` is the start of that day in UTC, so a code stops working when that day begins. The Discounts form marks it expired only at the end of that day. Use the engine's check for "live", so the popup never offers a code that checkout would refuse. Do not change the engine.
10. **React runs effects twice in development.** The bag may ask for the same quote twice. That is harmless, but do not count on one call.
11. **Canvas text needs the font loaded**, and a canvas does not read CSS variables: take the font family from `getComputedStyle`.
12. **The delay counts from the first page in the tab.** A test that opens a second page after 40 seconds will see the popup at once. That is intended.

## Leave these as they are

- `discountForSelections`, `quoteStorefrontDiscount`, `createStorefrontOrder`, `/api/discounts/validate` and `/api/checkout`.
- `/api/storefront/newsletter`, `/api/storefront/subscribers`, the homepage newsletter band and the footer form.
- The cart page's code field.
- No new package. No email, SMS or WhatsApp sending. No tracking of how often the popup is seen.
- The three domain tests that already fail (below).

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `8b3d440` or a later commit. Other sessions work in this folder. If a file you need is already modified, stop and say so.
2. Create `feat/welcome-offer` from the current `HEAD`.
3. Record a baseline with `npm run typecheck` and the domain tests. Filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. My baseline on `8b3d440`: 65 tests, 62 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Don't fix them.

## Verify

### Static

- `npm run typecheck` is clean.
- The domain tests: the same 3 failures and no others.
- `npx next build` succeeds (in the isolated copy below, not in the repo folder while a dev server runs there).
- Add domain tests for `src/lib/welcome-offer.ts`. Put them straight after the test "payment, shipping and refund mutations keep linked records in sync", not at the end of the file: every brief adds tests at the end and they collide. Cover at least:
  - `normalizeWelcomeOffer`: defaults for a missing key, 4 seconds becomes 5, 601 becomes 600, 0 days becomes 1, a 61-character heading is cut to 60, an empty text becomes the default, a wrong type keeps the current value;
  - the three checks: active and in date passes; `scheduled`, an expiry of yesterday, and `usageCount === usageCap` each fail;
  - the offer text for each of the three discount types;
  - `normalizePhone`: `("+91", "98765 43210")` gives `+919876543210`; `("+44", "07911 123456")` gives `+447911123456`; `("+1", "+61 412 345 678")` gives `+61412345678`; `("+91", "12345")` gives nothing;
  - `dialCodeForTimeZone`: `Asia/Kolkata` and `Asia/Calcutta` give `+91`, `Australia/Sydney` gives `+61`, `America/New_York` and an empty string give `+1`;
  - `parseVisitor`: `null`, broken JSON and an unknown status all read as `new`;
  - `shouldAutoOpen`: `new` is true; `minimized`, `claimed` and `used` are false; `dismissed` is false one minute before `showAgainDays` and true at it;
  - source checks: the layout mounts the popup inside `CartProvider`; the storefront route has no `GET`; `Subscriber` has `phone?`.
- For each new test, break the rule it guards once and see it fail.

### Server checks

Against the isolated server, with a discount `WELCOME10` (10%, site-wide, cap 1000, a future expiry):

| Request | Expect |
| --- | --- |
| offer off: `GET /` | the HTML does not contain `WELCOME10` |
| offer on: `GET /` | still no `WELCOME10` in the HTML |
| `GET /api/storefront/welcome-offer` | 405 |
| `GET /api/admin/welcome-offer` with no session | 401 |
| POST `{ "email": "abc" }` | 400 |
| POST `{ "email": "first@example.com" }` | 201 with `code: "WELCOME10"`. Newsletter lists it with the source "Welcome offer" |
| the same POST again | 200, and still one record |
| POST with that `subscriberId` and `"phone": "+919876543210"` | 200, and the record has the phone |
| the same with `"phone": "12345"` | 400 |
| a made-up `subscriberId` | 404 |
| offer switched off, then POST an email | 409 |
| admin POST `enabled: true` with no discount | 400 |
| admin POST `delaySeconds: 2` | saved as 5 |
| the discount's expiry set to yesterday | `GET /api/admin/welcome-offer` has `live: false` and the "expired" sentence |

### Browser checks

On 1440×900 and on 390×844 with touch, in a fresh profile each time. Set the delay to 10 seconds to keep the runs short, except in check 1.

1. With the default 40 seconds, the popup opens between 40 and 42 seconds after the first page opens.
2. Open a second page at 5 seconds. The popup still opens about 10 seconds after the first page, not 10 seconds after the second.
3. Desktop: move the mouse out through the top of the page at 3 seconds, and nothing happens. Do it at 6 seconds, and the popup opens. Phone: after 6 seconds jump the scroll from 3200 to 400, and it opens.
4. With the bag drawer open, and with the caret in the footer's email field, the popup waits. It opens within 2 seconds of closing the drawer or leaving the field.
5. Drag once across the full width of the card: a 48px line on a 160px card clears about 30%, and the cover is still there. A second pass beside the first takes it past 40%: the cover fades and "Claim my offer" appears. Log the cleared share after each pass. On the phone the page does not scroll while scratching.
6. With the keyboard only: Tab to "Or reveal it for me", press Enter, and the card is revealed. Tab never leaves the dialog. Escape closes it to the tag, and focus goes back to the page.
7. Email: an empty submit and `abc` each show an error and move nowhere. A real address moves on.
8. Phone: "No, thanks" goes to the code. In another run a valid number goes to the code and shows in Admin → Newsletter and in its CSV.
9. The code step shows `WELCOME10`. "Copy" puts it on the clipboard. Closing leaves no tag.
10. Add a ring to the bag. The drawer, `/cart` and `/checkout` each show the discount without anything being typed. Change the quantity, and the discount is still there with the new amount. Place the order: the order in Admin → Orders has the code, and Discounts shows one more use. Add another piece, and no discount is applied.
11. Close with the × at the email step: the tag is at the bottom left. Reload: the tag, and no popup. Press the tag: the email step, without scratching again. Press the tag's ×: gone. Reload and wait past the delay: nothing. Set `dismissedAt` in storage to six days ago and reload: the popup comes back.
12. No popup and no tag on `/cart`, `/checkout`, `/login` and `/admin`.
13. Admin: "Preview on the storefront" opens the popup at once. Go through all four steps. Afterwards `localStorage` has no `gemoire-welcome-offer` key and Newsletter has no new record.
14. At 320, 390, 768, 1024 and 1440 pixels wide, on every step: nothing is cut off, the page has no sideways scroll, and every control is at least 44px high.
15. With reduced motion set, nothing slides or fades.
16. Look at a screenshot of every step at both sizes beside the homepage. It should look like the same site.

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

1. `feat: add welcome offer settings, sign-up route and admin screen`;
2. `feat: show the welcome offer scratch card popup on the storefront`;
3. `feat: apply the welcome offer code in the bag automatically`.

Never commit anything in `data/`. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the measured result of each server and browser check, with the sizes you ran;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **A welcome offer popup.** A visitor scratches a card, sees the offer, gives an email, can add a phone number, and gets the code. If they close it, a small "Your welcome offer" tag stays at the bottom left.
- **Admin → Welcome offer.** Switch it on or off, pick the code, change the two lines of text, the timing and whether the phone is asked for, and preview it.
- **The code applies itself in the bag** on the browser that signed up, until an order is placed with it.
- **Sign-ups are in Admin → Newsletter** with the source "Welcome offer" and a Phone column, and in its CSV.

**To switch it on**

1. In Admin → Discounts, create the code. Give it a usage cap that covers the whole campaign and a later expiry date.
2. In Admin → Welcome offer, pick that code, save, press Preview, then switch it on.
3. In Admin → Site images → Welcome offer popup, upload the picture (1000 × 1200 px).

**Choices made for you, which can be changed**

- It opens after 40 seconds on the site, or sooner when a visitor is about to leave. A visitor who hides it does not see it for 5 days. All three are settings.
- The time counts across pages. On the reference site it starts again on every page.
- The popup does not say "how lucky are you": everyone gets the same offer, so it does not suggest a draw.
- No email or message is sent, because the site has no mail service yet. The code is shown on screen and remembered on that device.
- The email step has a line of consent text and no tick box. The phone number is not verified.
- Everyone gets the same code, so a visitor can pass it on to others.
- The popup does not show on the bag, checkout, sign-in or admin pages.

**One thing to know before relying on it**

On the live site the database is in temporary storage (README, "SQLite storage and Vercel"). Emails and phone numbers collected there can be lost when the site restarts or is redeployed. The admin screen says so when it applies. Export the list often, or move the database to permanent storage first.
