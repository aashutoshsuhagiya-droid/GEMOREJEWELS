# Codex prompt: diamond size options on single-stone product pages

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> Diamond Size Options (for solitaire style by default). For every solitaire or single-stone style product, such as Solitaire Rings, Solitaire Pendants, Solitaire Chain Bracelets, and Solitaire Diamond Studs, provide diamond size options from 0.50 CT to 5.00 CT. EG: something like this (reference from ourosjewels.com).

The reference screenshot is not in the repo. It shows an open dropdown on another jeweller's product page: one column of plain rows reading 0.50 CT, 0.75 CT, 1.00 CT, 1.50 CT, 2.00 CT, 2.50 CT, 3.00 CT, 3.50 CT, 4.00 CT, 4.50 CT and 5.00 CT, above a closed select with a chevron at the right.

What the site does today:

- The product page (`src/components/commerce/product-detail.tsx`) has a "Diamond" row of buttons: the product's own carat, 1.50ct and 2.00ct. Only 2.00ct changes the price, by a flat $813 (`productPrice` in `src/lib/product-options.ts`).
- Nothing marks a product as a solitaire. The admin's "Setting style" is a free-text field.
- Checkout (`selectStorefrontProducts` in `src/lib/admin-repository.ts`) takes the price the browser sends if it is between the product's price and twice that price. Otherwise it charges the product's price.
- The bag (`src/components/commerce/cart-store.tsx`) keeps one line per product, so the same ring added in two sizes becomes one line with the first size and a quantity of 2.

## What to build

These points are decided. I built this change in a copy of the repo at `0047442`, ran a production build and drove it in headless Chrome. The numbers in this brief come from that build.

1. **A switch on each product in the admin.** The product editor gets a "Diamond size options" box under "Metal swatches", with a checkbox: "Offer diamond sizes from 0.50ct to 5.00ct on the product page". It is off for every existing product. A record without the field counts as off, so there is no migration and no seed change.
2. **Eleven sizes:** 0.50, 0.75, 1.00, 1.50, 2.00, 2.50, 3.00, 3.50, 4.00, 4.50 and 5.00ct.
3. **A price for each size, typed in the admin.** It is the USD price of the whole piece at that size, before the metal surcharge. Platinum (+$182) and 18ct rose gold (+$59) add the same surcharge they add today. A size left empty is not offered.
4. **The product's own carat and price stay.** They are always one of the choices, and the page opens on them. The card in a collection and the product page therefore show the same price when the page loads. If the own carat is one of the eleven, that box shows the product price and cannot be edited. If it is not (for example 1.70ct), it is listed among the sizes in size order.
5. **The admin cannot save a size setup that would charge the wrong amount.** With the switch on, at least one size besides the own carat needs a price. Every price must be above 0 and at most 1,000,000. Carat must start with a number. Prices must go up with the size, counting the product's own carat and price. The editor and the admin API run the same function. With the switch off, the prices are kept, so turning it back on restores them.
6. **On the product page, a native `<select>` labelled "Diamond size" replaces the Diamond buttons**, in the same place, when the switch is on. Choosing a size updates the price, the Carat value in the spec line and the Diamond row in "The Details". A product with the switch off keeps its buttons exactly as today.
7. **The server prices a sized product.** At checkout and when quoting a discount code, a sized product costs the price of the chosen size plus the metal surcharge. The browser's price is ignored. A size or metal the product does not offer is refused with a message. Products without sizes keep today's rule.
8. **One bag line per product, metal and size.** Stock is checked and deducted per product, over all its lines.
9. **Sizes are written like the rest of the site:** "1.00ct", not "1.00 CT" as in the reference. That is how the spec line, the bag, orders and invoices already write a carat.

Why the server has to price it: today's rule accepts a browser price only between the product's price and twice that price. In the prototype, before the server change, a 5.00ct ring on a $3,999 product would have been charged $3,999, and a 0.50ct ring would have been charged more than the page showed.

Why the bag and stock change: with one line per product, choosing 1.00ct, adding it, then choosing 2.00ct and adding again gave "2 × 1.00ct". Once two lines of one product can exist, `createStorefrontOrder` wrote the product back once per line from the same starting record, so only the last line's quantity came off the stock.

Why a native select: the reference is a dropdown, eleven or twelve buttons would wrap onto three rows, and a native select brings the phone's own picker and keyboard support with it.

### How it looks

Measured on `/products/aaria-cathedral-oval` with test prices for all eleven sizes. That product's own carat is 1.70ct, its price is $3,999 and its first metal is 18ct rose gold, so the page opens on "from $4,058.00".

- **Label.** "Diamond size", in the style of the "Metal" and "Setting" labels: 11px, weight 500, uppercase, 0.88px letter spacing, 10px above the select.
- **Select.** As wide as the product info column: 518.41px at 1536, 514.81 at 1280, 399.61 at 1024, 344.25 at 901, 820 at 900, 688 at 768, 727 at 767, 440 at 480, 335 at 375 and 280 at 320. It is 45px tall with 15px text from 1024px up, and 47px with 16px text below that (the global storefront rule for form controls). White, a 1px `--cullen-border` border (`rgb(231, 227, 218)`), 10px radius, 11px padding, `--cullen-charcoal` text, the browser's own arrow. It is the same box as the collection page's sort menu and the postcode field below it.
- **Admin.** A bordered box under "Metal swatches": the checkbox, one line of help text, and with the switch on, eleven price boxes in a grid (two columns, three from `sm`, four from `xl`). An error appears in red under the grid. While it shows, Save draft and Publish are disabled and the status line in the sticky footer shows the same message.

## Traps

I hit each of these. The code below already handles them.

1. **The old price rule at checkout.** See "Why the server has to price it". Do not widen the 2× range; price sized products from the size.
2. **Stock written once per line.** See "Why the bag and stock change". Add up each product's quantity over all lines, both for the stock check and for the write.
3. **Keep `src/lib/diamond-sizes.ts` free of runtime imports.** `tests/domain.test.mjs` imports it directly. Node strips the types but does not resolve the `@/` alias.
4. **Never send the price of the size that equals the product's own carat.** The editor shows that box read-only. If a value typed there earlier were still sent, the save would fail with an error about a box the admin cannot edit. For the same reason, while the switch is off the editor drops any price that would not pass, so a hidden box can never block a save.
5. **`.variant-block>span` only styles a `span`.** The new label is a `<label>`, so add it to that selector. Do not wrap the select in a second `span`.
6. **`<span>Diamond</span>` is also in "The Details"** (`.details-table`). A check for the old buttons has to look for `<div class="variant-block"><span>Diamond</span><div class="variant-choices">`.

## The change

Thirteen files: one new, twelve edited.

| File | Change |
| --- | --- |
| `src/lib/diamond-sizes.ts` | New. The sizes, the choices a product offers, the save rules. No runtime imports. |
| `src/shared/admin-types.ts` | Two optional fields on `AdminProduct`. |
| `src/data/products.ts` | One optional field on `Product`. |
| `src/lib/product-options.ts` | `metalSurcharge`, `productPrice` for sized products, `cartLineKey`. |
| `src/lib/admin-repository.ts` | Server pricing for sized products, stock per product, `diamondSizes` on `StorefrontProduct`. |
| `src/app/api/admin/[resource]/route.ts` | Runs the save rules on products. |
| `src/components/admin/connected-product-editor.tsx` | The switch and the eleven price boxes. |
| `src/components/commerce/product-detail.tsx` | The dropdown. |
| `src/components/commerce/cart-store.tsx` | Bag lines keyed by product, metal and size. |
| `src/components/commerce/cart-drawer.tsx` | Uses the line key. |
| `src/app/cart/page.tsx` | Uses the line key. |
| `src/app/storefront.css` | The label selector and `.diamond-size-select`. |
| `tests/domain.test.mjs` | Four new tests. |

The same change may still be on this machine as a patch against `0047442`, with the thirteen finished files next to it:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sizes\reference\diamond-sizes.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sizes\reference\files\
```

If the patch is there and `git apply --check <patch>` passes, apply it and read the diff against the sections below. I checked that it applies to the repo at `0047442`. If the check fails only on `tests/domain.test.mjs` (another change added tests first), run `git apply --exclude=tests/domain.test.mjs <patch>` and make section 13 by hand. If it fails anywhere else, or the patch is gone, make every edit by hand. The sections below are the same change.

Line endings: on this machine `git apply` writes every file it touches with CRLF. Ten of these files are LF in the working tree: everything in the table except `storefront.css` and `admin-repository.ts`, which are CRLF, and the new file. Run `git ls-files --eol` on them before you start. Afterwards, restore LF with `sed -i 's/\r$//' <file>` on the ten and on `src/lib/diamond-sizes.ts`. The commit is not affected either way.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The nine points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/diamond-sizes.ts` (new)

```ts
// Diamond size options for single-stone pieces: solitaire rings, pendants, chain bracelets and studs.
// The admin turns them on for each product and gives every size its own USD price
// (src/components/admin/connected-product-editor.tsx). The product page lists the sizes in a dropdown
// (src/components/commerce/product-detail.tsx), and checkout charges the price of the size the shopper
// chose (selectStorefrontProducts in src/lib/admin-repository.ts).
//
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const DIAMOND_SIZES = ["0.50ct", "0.75ct", "1.00ct", "1.50ct", "2.00ct", "2.50ct", "3.00ct", "3.50ct", "4.00ct", "4.50ct", "5.00ct"] as const;
export type DiamondSize = typeof DIAMOND_SIZES[number];

// The USD price of the whole piece at each size, before the metal surcharge. A size with no price is not offered.
export type DiamondSizePrices = Partial<Record<DiamondSize, number>>;
export type DiamondSizeChoice = { carat: string; usdPrice: number };

type SizedProduct = { carat: string; priceUsd: number; diamondSizeOptions?: boolean; diamondSizePrices?: DiamondSizePrices };

// "1.00ct", "1ct" and "1.0 ct" are all 1. Anything that does not start with a number is NaN.
export const caratValue = (carat: string) => Number.parseFloat(carat);

export const isDiamondSizePrice = (price: unknown): price is number => typeof price === "number" && Number.isFinite(price) && price > 0 && price <= 1_000_000;

// The sizes the product page offers, smallest first, or undefined when the product offers none.
// The product's own carat is always one of them, at the product's own price, so the page opens on the
// price the product card shows. A standard size equal to the product's own carat is left out.
export function diamondSizeChoices(product: SizedProduct): DiamondSizeChoice[] | undefined {
  if (product.diamondSizeOptions !== true) return undefined;
  const own = caratValue(product.carat);
  const choices: DiamondSizeChoice[] = [{ carat: product.carat, usdPrice: product.priceUsd }];
  for (const size of DIAMOND_SIZES) {
    const price = product.diamondSizePrices?.[size];
    if (caratValue(size) !== own && isDiamondSizePrice(price)) choices.push({ carat: size, usdPrice: price });
  }
  if (choices.length < 2) return undefined;
  return choices.sort((a, b) => caratValue(a.carat) - caratValue(b.carat));
}

// Why a product's size settings cannot be saved, or null when they can. The admin editor and the admin
// API (src/app/api/admin/[resource]/route.ts) both call it, so the rules live in one place.
export function diamondSizeError(value: { carat?: unknown; priceUsd?: unknown; diamondSizeOptions?: unknown; diamondSizePrices?: unknown }): string | null {
  const { diamondSizeOptions: enabled, diamondSizePrices: prices } = value;
  if (enabled !== undefined && typeof enabled !== "boolean") return "Diamond size options must be on or off.";
  if (prices !== undefined) {
    if (!prices || typeof prices !== "object" || Array.isArray(prices)) return "Diamond size prices must be a list of sizes and prices.";
    for (const [size, price] of Object.entries(prices)) {
      if (!(DIAMOND_SIZES as readonly string[]).includes(size)) return `${size} is not one of the diamond sizes.`;
      if (!isDiamondSizePrice(price)) return `Enter a price above 0 and up to 1,000,000 for ${size}, or leave it empty.`;
    }
  }
  if (enabled !== true) return null;
  if (typeof value.carat !== "string" || !(caratValue(value.carat) > 0)) return "Set Carat to a size such as 1.00ct before offering diamond sizes.";
  if (typeof value.priceUsd !== "number" || !(value.priceUsd > 0)) return "Set the product price before offering diamond sizes.";
  const choices = diamondSizeChoices({ carat: value.carat, priceUsd: value.priceUsd, diamondSizeOptions: true, diamondSizePrices: prices as DiamondSizePrices | undefined });
  if (!choices) return "Enter a price for at least one diamond size, or turn diamond size options off.";
  // A bigger diamond never costs less, so a price that goes down is almost always a typing mistake.
  for (let index = 1; index < choices.length; index += 1) {
    const smaller = choices[index - 1];
    const bigger = choices[index];
    if (bigger.usdPrice <= smaller.usdPrice) return `The ${bigger.carat} price must be higher than the ${smaller.carat} price (${smaller.usdPrice}).`;
  }
  return null;
}
```

### 2. `src/shared/admin-types.ts`

A type-only import at the top of the file, then a blank line:

```ts
import type { DiamondSizePrices } from "@/lib/diamond-sizes";
```

Two fields at the end of `AdminProduct`, after the line that ends `baseCurrency?: "USD";`:

```ts
  // Diamond size dropdown on the product page (src/lib/diamond-sizes.ts). Absent on older records, which means off.
  diamondSizeOptions?: boolean; diamondSizePrices?: DiamondSizePrices;
```

### 3. `src/data/products.ts`

Under `import type { AdminProduct } from "@/shared/admin-types";`:

```ts
import type { DiamondSizeChoice } from "@/lib/diamond-sizes";
```

At the end of `Product`, after `color?: string;`:

```ts
  // Set when the admin offers diamond sizes for this product: every size the page lists, smallest first.
  diamondSizes?: DiamondSizeChoice[];
```

### 4. `src/lib/product-options.ts`

Replace `productPrice` (keep the comment above it):

```ts
// USD is canonical; adjustments preserve the approximate value of the former AUD configurator increments.
export function metalSurcharge(metal: Metal): number {
  return metal === "Platinum" ? 182 : metal === "18ct Rose Gold" ? 59 : 0;
}

// A product with diamond sizes charges the admin's price for the chosen size. Any other product keeps
// the old configurator rule, where only 2.00ct adds to the price.
export function productPrice(product: Pick<Product, "usdPrice" | "diamondSizes">, metal: Metal, carat: string): number {
  const base = product.diamondSizes
    ? product.diamondSizes.find(size => size.carat === carat)?.usdPrice ?? product.usdPrice
    : product.usdPrice + (carat === "2.00ct" ? 813 : 0);
  return base + metalSurcharge(metal);
}

// One bag line per product, metal and diamond size, so the same piece in two sizes is two lines.
export function cartLineKey(line: { slug: string; metal: string; carat: string }): string {
  return JSON.stringify([line.slug, line.metal, line.carat]);
}
```

The product card already calls `productPrice(product, metal, product.carat)`, which gives the product's own price for a sized product, so the card needs no change.

### 5. `src/lib/admin-repository.ts`

The file is CRLF. Keep it CRLF. Four edits.

Two imports under the `@/lib/jewelry-type` import:

```ts
import { diamondSizeChoices, type DiamondSizeChoice } from "@/lib/diamond-sizes";
import { metalSurcharge, parseMetal } from "@/lib/product-options";
```

Replace `selectStorefrontProducts` and add `sizedPrice` after it:

```ts
function selectStorefrontProducts(items: StorefrontLineInput[]): StorefrontSelection[] {
  const selections = items.map(item => {
    const product = entityList("products").find(candidate => candidate.slug === item.slug && candidate.status === "active");
    if (!product) throw new Error("One of the selected pieces is no longer available.");
    const quantity = Math.max(1, Math.min(9, Math.floor(Number(item.quantity) || 1)));
    const variant = [item.carat ?? product.carat, item.metal ?? product.metal[0], item.setting ?? product.setting].filter(Boolean).join(" · ");
    // A product with diamond sizes is priced here, from the size and the metal, never from the browser's price.
    const sizes = diamondSizeChoices(product);
    if (sizes) return { product, quantity, price: sizedPrice(product, sizes, item), variant };
    const requestedPrice = Number(item.usdPrice);
    const price = Number.isFinite(requestedPrice) && requestedPrice >= product.priceUsd && requestedPrice <= product.priceUsd * 2 ? Math.round(requestedPrice) : product.priceUsd;
    return { product, quantity, price, variant };
  });
  // The same piece can be on several lines (one per metal and size), so stock is counted per product.
  for (const { product } of selections) {
    const ordered = selections.reduce((sum, line) => line.product.id === product.id ? sum + line.quantity : sum, 0);
    if (product.stock < ordered) throw new Error(`${product.name} no longer has enough stock available.`);
  }
  return selections;
}

function sizedPrice(product: AdminProduct, sizes: DiamondSizeChoice[], item: StorefrontLineInput) {
  const size = sizes.find(choice => choice.carat === (item.carat ?? product.carat));
  const metal = parseMetal(item.metal ?? product.metal[0]);
  if (!size || !metal) throw new Error(`The size or metal chosen for ${product.name} is no longer available. Remove it from your bag and choose it again.`);
  return size.usdPrice + metalSurcharge(metal);
}
```

In `createStorefrontOrder`, replace the line

```ts
      products.forEach(item => put(db, "products", { ...item.product, stock: item.product.stock - item.quantity }));
```

with

```ts
      // One write per product: two lines of the same piece both carry the same starting stock.
      const sold = new Map<string, { product: AdminProduct; quantity: number }>();
      products.forEach(item => sold.set(item.product.id, { product: item.product, quantity: (sold.get(item.product.id)?.quantity ?? 0) + item.quantity }));
      sold.forEach(({ product, quantity }) => put(db, "products", { ...product, stock: product.stock - quantity }));
```

In `StorefrontProduct`, add `diamondSizes?: DiamondSizeChoice[];` as the last field. In `toStorefrontProduct`, end the returned object with:

```ts
    readyToShip: product.readyToShip,
    diamondSizes: diamondSizeChoices(product)
```

`quoteStorefrontDiscount` already goes through `selectStorefrontProducts`, so discount quotes use the server price with no further change.

### 6. `src/app/api/admin/[resource]/route.ts`

Import under the `isJewelryType` import:

```ts
import { diamondSizeError } from "@/lib/diamond-sizes";
```

In `mutationError`, at the end of the `if (resource === "products")` block, after the `priceUsd` check:

```ts
    const sizeError = diamondSizeError(value);
    if (sizeError) return sizeError;
```

### 7. `src/components/admin/connected-product-editor.tsx`

Import under the `jewelryTypeOptions` import:

```tsx
import { DIAMOND_SIZES, caratValue, diamondSizeError, isDiamondSizePrice, type DiamondSize, type DiamondSizePrices } from "@/lib/diamond-sizes";
```

State, under `const [metal, setMetal] = …`:

```tsx
  const [sizesOn, setSizesOn] = useState(initial?.diamondSizeOptions ?? false);
  const [sizePrices, setSizePrices] = useState(() => Object.fromEntries(DIAMOND_SIZES.map(size => [size, String(initial?.diamondSizePrices?.[size] ?? "")])) as Record<DiamondSize, string>);
```

Replace the `const valid = Boolean(…);` line with:

```tsx
  // The size equal to the product's own carat is priced by the main price field, so it is never sent.
  // Prices stay saved while the switch is off, minus any that would not pass, so turning it back on restores them.
  const enteredSizePrices: DiamondSizePrices = Object.fromEntries(DIAMOND_SIZES.flatMap(size => sizePrices[size].trim() && caratValue(size) !== caratValue(carat) ? [[size, Number(sizePrices[size])]] : []));
  const diamondSizePrices: DiamondSizePrices = sizesOn ? enteredSizePrices : Object.fromEntries(Object.entries(enteredSizePrices).filter(([, price]) => isDiamondSizePrice(price)));
  const sizeError = diamondSizeError({ carat, priceUsd: Number(priceUsd), diamondSizeOptions: sizesOn, diamondSizePrices });
  const detailsValid = Boolean(name.trim() && slug.trim() && Number(priceUsd) > 0 && primaryImage?.src.trim() && selectedCollectionIds.length && metal.length);
  const valid = detailsValid && !sizeError;
```

In `save`, the notice for an invalid form:

```tsx
      setNotice(detailsValid && sizeError ? sizeError : "Add a name, slug, price, primary image, metal and at least one collection before saving.");
```

In the `value: AdminProduct` object, after `baseCurrency: "USD"` (add the comma):

```tsx
        baseCurrency: "USD",
        diamondSizeOptions: sizesOn,
        diamondSizePrices
```

After the closing `</fieldset>` of "Metal swatches", inside the same "Product details" section:

```tsx
          <fieldset className="mt-5 rounded-md border border-[#e3e0dc] p-4">
            <legend className="px-1 text-xs font-medium">Diamond size options</legend>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sizesOn} onChange={(event) => setSizesOn(event.target.checked)} /> Offer diamond sizes from 0.50ct to 5.00ct on the product page</label>
            <p className="mt-1 text-[11px] text-[#737373]">For solitaires and other single-stone pieces. Enter the USD price of the whole piece at each size. Platinum and rose gold add the same surcharge as they do to the product price. Leave a size empty to leave it out. The product&apos;s own carat ({carat || "not set"}) is always offered, at the product price.</p>
            {sizesOn ? <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{DIAMOND_SIZES.map((size) => caratValue(size) === caratValue(carat)
              ? <label key={size} className="text-xs font-medium">{size} · product price<input value={priceUsd} readOnly className={`${fieldClass} bg-[#faf6ef]`} /></label>
              : <label key={size} className="text-xs font-medium">{size} price USD<input type="number" min="0" step="0.01" value={sizePrices[size]} onChange={(event) => setSizePrices((current) => ({ ...current, [size]: event.target.value }))} placeholder="Not offered" className={fieldClass} /></label>)}</div> : null}
            {sizesOn && sizeError ? <p className="mt-3 text-xs text-red-700">{sizeError}</p> : null}
          </fieldset>
```

The footer status line:

```tsx
{notice || (valid ? "Ready to save" : detailsValid && sizeError ? sizeError : "Required: name, slug, price, image, metal and collection")}
```

The read-only box uses the same `${fieldClass} bg-[#faf6ef]` pattern as the SKU field above it.

### 8. `src/components/commerce/product-detail.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing.

- `import { useMemo, useState } from "react";` becomes `import { useId, useMemo, useState } from "react";`.
- Under `const [carat, setCarat] = useState(product.carat);` add `const sizeSelectId = useId();`.
- The Diamond line becomes a choice between the dropdown and the old buttons. The old buttons stay character for character in the second branch:

```tsx
        {product.diamondSizes ? <div className="variant-block"><label htmlFor={sizeSelectId}>Diamond size</label><select id={sizeSelectId} className="diamond-size-select" value={carat} onChange={event => setCarat(event.target.value)}>{product.diamondSizes.map(size => <option value={size.carat} key={size.carat}>{size.carat}</option>)}</select></div> : <div className="variant-block"><span>Diamond</span><div className="variant-choices">{[...new Set([product.carat, "1.50ct", "2.00ct"])].map(option => <button type="button" className={`variant-choice ${carat === option ? "active" : ""}`} onClick={() => setCarat(option)} key={option}>{option} · {option === "2.00ct" ? "VVS1" : product.clarity}</button>)}</div></div>}
```

`adjusted = productPrice(product, metal, carat)`, the spec line and the Details table already read `carat`, so they follow the dropdown with no further edit. "Add to cart" already passes `carat`.

### 9. `src/components/commerce/cart-store.tsx`

- Under the `Product` type import: `import { cartLineKey } from "@/lib/product-options";`
- `CartItem` gains a `key`, with a comment above it:

```tsx
// key is cartLineKey(): one line per product, metal and diamond size.
export type CartItem = Pick<Product, "slug" | "name" | "image" | "usdPrice" | "metal" | "carat"> & { key: string; quantity: number };
```

- In `CartContextValue`: `updateQuantity: (key: string, quantity: number) => void; removeItem: (key: string) => void;`
- The three functions:

```tsx
    addItem: (product) => { const key = cartLineKey(product); setItems(current => { const found = current.find(item => item.key === key); return found ? current.map(item => item.key === key ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { key, slug: product.slug, name: product.name, image: product.image, usdPrice: product.usdPrice, metal: product.metal, carat: product.carat, quantity: 1 }]; }); setPromotion(null); setOpen(true); },
    updateQuantity: (key, quantity) => { setItems(current => quantity <= 0 ? current.filter(item => item.key !== key) : current.map(item => item.key === key ? { ...item, quantity } : item)); setPromotion(null); },
    removeItem: key => { setItems(current => current.filter(item => item.key !== key)); setPromotion(null); },
```

The bag lives in React state only (nothing in `localStorage`), so no saved bag needs migrating. The checkout page posts `items` as they are. The extra `key` field is ignored by the server.

### 10 and 11. `src/components/commerce/cart-drawer.tsx` and `src/app/cart/page.tsx`

In both files: `key={item.slug}` on `.cart-line` becomes `key={item.key}`, both `updateQuantity(item.slug, …)` calls become `updateQuantity(item.key, …)`, and `removeItem(item.slug)` becomes `removeItem(item.key)`. Leave `slug: item.slug` in the bag page's promo request alone.

### 12. `src/app/storefront.css`

The file is CRLF. Keep it, and touch nothing outside these two places.

The label selector, in the `PRODUCT DETAIL PAGE` block:

```css
.variant-block>span,
.variant-block>label {
```

After the `.variant-choice.active` rule, with one blank line before and after:

```css
/* Diamond size dropdown, shown instead of the diamond buttons when the admin offers
   sizes for the product (src/lib/diamond-sizes.ts). The same box as the sort menu and
   the postcode field. */
.diamond-size-select {
  background: white;
  border: 1px solid var(--cullen-border);
  border-radius: 10px;
  color: var(--cullen-charcoal);
  padding: 11px;
  width: 100%;
}
```

No size or font rules: the global storefront rule in `globals.css` already gives a select a 44px minimum height and 16px text below 1024px.

### 13. `tests/domain.test.mjs`

The `product-options` import becomes, with a new import under it:

```js
import { cartLineKey, diamondShapes, metalOptions, metalSurcharge, parseMetal, parseShape, productHref, productPrice } from "../src/lib/product-options.ts";
import { DIAMOND_SIZES, caratValue, diamondSizeChoices, diamondSizeError } from "../src/lib/diamond-sizes.ts";
```

Add these four tests at the end of the file. `read` and `repository` are already defined at the top.

```js
test("diamond sizes run from 0.50ct to 5.00ct and a product offers only the sizes the admin priced", () => {
  assert.deepEqual([...DIAMOND_SIZES], ["0.50ct", "0.75ct", "1.00ct", "1.50ct", "2.00ct", "2.50ct", "3.00ct", "3.50ct", "4.00ct", "4.50ct", "5.00ct"]);
  const prices = { "0.50ct": 1500, "1.00ct": 2500, "2.00ct": 4800 };
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizePrices: prices }), undefined, "older records have no switch and offer no sizes");
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: false, diamondSizePrices: prices }), undefined);
  assert.equal(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: true }), undefined, "the product's own carat alone is not a choice");
  assert.deepEqual(diamondSizeChoices({ carat: "1.70ct", priceUsd: 3999, diamondSizeOptions: true, diamondSizePrices: prices }), [
    { carat: "0.50ct", usdPrice: 1500 }, { carat: "1.00ct", usdPrice: 2500 }, { carat: "1.70ct", usdPrice: 3999 }, { carat: "2.00ct", usdPrice: 4800 },
  ], "the product's own carat is listed in size order at the product price");
  assert.deepEqual(diamondSizeChoices({ carat: "1ct", priceUsd: 2400, diamondSizeOptions: true, diamondSizePrices: prices }), [
    { carat: "0.50ct", usdPrice: 1500 }, { carat: "1ct", usdPrice: 2400 }, { carat: "2.00ct", usdPrice: 4800 },
  ], "a standard size equal to the product's own carat is replaced by it");
  assert.equal(caratValue("1.00ct"), 1);
  assert.ok(Number.isNaN(caratValue("ct")));
});

test("the admin cannot save diamond size settings that would charge the wrong amount", () => {
  const valid = { carat: "1.00ct", priceUsd: 2400, diamondSizeOptions: true, diamondSizePrices: { "0.50ct": 1500, "2.00ct": 4800 } };
  assert.equal(diamondSizeError(valid), null);
  assert.equal(diamondSizeError({ carat: "1.00ct", priceUsd: 2400 }), null, "older records without the fields still save");
  assert.equal(diamondSizeError({ ...valid, diamondSizeOptions: false, diamondSizePrices: { "0.50ct": 9999 } }), null, "prices are kept while the switch is off");
  for (const [change, message] of [
    [{ diamondSizeOptions: "yes" }, /on or off/],
    [{ diamondSizePrices: [] }, /list of sizes/],
    [{ diamondSizePrices: { "6.00ct": 9000 } }, /6\.00ct is not one of the diamond sizes/],
    [{ diamondSizePrices: { "2.00ct": 0 } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": -1 } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": "4800" } }, /above 0/],
    [{ diamondSizePrices: { "2.00ct": 2_000_000 } }, /1,000,000/],
    [{ diamondSizePrices: {} }, /at least one diamond size/],
    [{ carat: "" }, /Set Carat/],
    [{ priceUsd: 0 }, /product price/],
    [{ diamondSizePrices: { "0.50ct": 2400, "2.00ct": 4800 } }, /1\.00ct price must be higher than the 0\.50ct price/],
    [{ diamondSizePrices: { "0.50ct": 1500, "2.00ct": 2000 } }, /2\.00ct price must be higher than the 1\.00ct price/],
  ]) {
    assert.match(diamondSizeError({ ...valid, ...change }) ?? "", message, JSON.stringify(change));
  }
  assert.match(read("src/app/api/admin/[resource]/route.ts"), /const sizeError = diamondSizeError\(value\);/, "the admin API must run the same check as the editor");
});

test("a sized product charges its size price plus the metal surcharge, everywhere it is priced", () => {
  const product = { usdPrice: 2400, diamondSizes: [{ carat: "0.50ct", usdPrice: 1500 }, { carat: "1.00ct", usdPrice: 2400 }, { carat: "2.00ct", usdPrice: 4800 }] };
  assert.equal(productPrice(product, "18ct Yellow Gold", "1.00ct"), 2400);
  assert.equal(productPrice(product, "18ct Yellow Gold", "0.50ct"), 1500, "a smaller size costs less than the product price");
  assert.equal(productPrice(product, "Platinum", "2.00ct"), 4982, "2.00ct is the admin's price plus the platinum surcharge, without the old 813");
  assert.equal(productPrice(product, "18ct Rose Gold", "2.00ct"), 4859);
  assert.equal(metalSurcharge("18ct White Gold"), 0);
  assert.match(repository, /const sizes = diamondSizeChoices\(product\);\s*if \(sizes\) return \{ product, quantity, price: sizedPrice\(product, sizes, item\), variant \};/, "checkout must price a sized product on the server");
  assert.match(repository, /diamondSizes: diamondSizeChoices\(product\)/, "the product page must receive the sizes");
});

test("the bag keeps one line per product, metal and diamond size, and stock is counted per product", () => {
  const line = { slug: "aaria-cathedral-oval", metal: "Platinum", carat: "1.00ct" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line }));
  assert.notEqual(cartLineKey(line), cartLineKey({ ...line, carat: "2.00ct" }));
  assert.notEqual(cartLineKey(line), cartLineKey({ ...line, metal: "18ct Rose Gold" }));
  assert.notEqual(cartLineKey({ slug: "a|b", metal: "c", carat: "d" }), cartLineKey({ slug: "a", metal: "b|c", carat: "d" }));
  const cart = read("src/components/commerce/cart-store.tsx");
  assert.match(cart, /const key = cartLineKey\(product\);/);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    const source = read(file);
    assert.doesNotMatch(source, /(updateQuantity|removeItem)\(item\.slug/, `${file} must change bag lines by key`);
    assert.match(source, /key=\{item\.key\}/, `${file} must key bag lines by product, metal and size`);
  }
  assert.doesNotMatch(repository, /products\.forEach\(item => put\(db, "products"/, "two lines of one product must not overwrite each other's stock");
  assert.match(repository, /sold\.forEach\(\(\{ product, quantity \}\) => put\(db, "products", \{ \.\.\.product, stock: product\.stock - quantity \}\)\)/);
});
```

The existing test "metal and diamond price changes preserve the USD configurator quote" must still pass unchanged. It covers the old rule for products without sizes.

## Leave these as they are

They look related and are not part of this task.

- **Products without sizes.** Their Diamond buttons, the +$813 for 2.00ct and the checkout rule that accepts a browser price between 1× and 2× the product price all stay. Changing them is a separate decision.
- **The Setting buttons on the product page.** The bag drops the chosen setting, so an order always records the product's own setting. That is an old bug. Mention it in your report.
- **The product card, collection filters and sorting.** They keep using the product's own carat and price. The "Carat" filter matches the own carat only.
- **Product structured data** (`jsonLdForPath` in `src/lib/seo.ts`). The offer stays the product's own price. No `AggregateOffer`.
- **The URL.** No `?carat=` parameter. `?metal=` keeps working as it does.
- **The dropdown shows sizes only.** No price inside an option, no clarity, no "from" prices.
- **The admin product list, the seed, the seed version and migrations.** No change. No product gets sizes turned on by this change.
- **`AdminProduct.setting`.** The switch is the only thing that turns sizes on. Do not infer it from "Solitaire" in the setting or the name.
- **No new dependency.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status` and `git log --oneline -3`. I expect `0047442 feat: add a description and FAQs to collection pages` or a later commit, with a clean tree apart from untracked `codex-prompt*.md` files and possibly a modified `next-env.d.ts`. If any of the twelve files this task edits is already modified, stop and say so: that is another session's unfinished work and it would end up in your commit.
2. Confirm the starting point. `ls src/lib/diamond-sizes.ts` finds nothing. `grep -c diamondSize src/shared/admin-types.ts` prints 0. `grep -c '"1.50ct", "2.00ct"' src/components/commerce/product-detail.tsx` prints 1. `grep -c 'requestedPrice <= product.priceUsd \* 2' src/lib/admin-repository.ts` prints 1.
3. Create `feat/diamond-size-options` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. The typecheck can take several minutes here, because the repo is in a OneDrive folder. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. At `0047442` I get a clean typecheck and 33 tests, 30 passing and 3 failing ("currency choice is searchable…", "header exposes the requested click-to-call number", "storefront responsive rules cover tablet, mobile, and narrow phones"). Those three are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus four passing tests: I get 37 tests, 34 passing, and the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it:

   | Change | Test that fails |
   | --- | --- |
   | Put back `products.forEach(item => put(db, "products", …))` in `createStorefrontOrder` | "the bag keeps one line…" |
   | `const sizeError = null;` in the admin route | "the admin cannot save…" |
   | Add `+ (product.diamondSizes && carat === "2.00ct" ? 813 : 0)` to the return of `productPrice` | "a sized product charges…" |
   | `if (bigger.usdPrice < 0)` in `diamondSizeError` | "the admin cannot save…" |
   | Start `choices` as `[]` in `diamondSizeChoices` | "diamond sizes run…" and "the admin cannot save…" |
   | `removeItem(item.slug)` in `cart-drawer.tsx` | "the bag keeps one line…" |

2. **Server.** The checks below save products and place orders. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|3100|3101|3102) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Don't stop a server another session started. Pick a free port; I used 3102.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your thirteen changed files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p 3102`.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. The admin API needs an admin session cookie: `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`).

   The fixture is `aaria-cathedral-oval` (`prod-031`): Solitaire, 1.70ct, $3,999, first metal 18ct rose gold, 7 in stock. The test prices are 0.50ct 2100, 0.75ct 2500, 1.00ct 2900, 1.50ct 3600, 2.00ct 4800, 2.50ct 6100, 3.00ct 7500, 3.50ct 9000, 4.00ct 10600, 4.50ct 12300, 5.00ct 14100. They exist only to test with. Do not put them in the real database or in the seed.

   - `POST /api/admin/products` with the product plus each bad setting answers 400 with these errors, and nothing is saved:
     - `diamondSizeOptions: "yes"`: "Diamond size options must be on or off."
     - a `6.00ct` price: "6.00ct is not one of the diamond sizes."
     - `2.00ct: 0` or `"4800"`: "Enter a price above 0 and up to 1,000,000 for 2.00ct, or leave it empty."
     - switch on with `{}`: "Enter a price for at least one diamond size, or turn diamond size options off."
     - `1.50ct: 4100`: "The 1.70ct price must be higher than the 1.50ct price (4100)."
     - `carat: ""`: "Set Carat to a size such as 1.00ct before offering diamond sizes."
   - The valid setting saves (200).
   - `GET /products/aaria-cathedral-oval`: a `<label for=X>Diamond size</label><select id=X class="diamond-size-select">` with twelve options, 0.50ct, 0.75ct, 1.00ct, 1.50ct, 1.70ct, 2.00ct and on to 5.00ct, with 1.70ct selected. There is no `<div class="variant-block"><span>Diamond</span>`. `GET /products/aaria-bezel-light` still has the buttons and no select.
   - `POST /api/checkout` with three lines of the product: 5.00ct Platinum with `usdPrice: 1`, 0.50ct 18ct yellow gold ×2 with `usdPrice: 999999`, and 18ct rose gold with no carat. The answer is 201. The order lines are `5.00ct · Platinum · Solitaire` 14282, `0.50ct · 18ct Yellow Gold · Solitaire` 4200 (2 × 2100), `1.70ct · 18ct Rose Gold · Solitaire` 4058. The stock goes from 7 to 3, and the first invoice line ends `5.00ct · Platinum · Solitaire`.
   - Checkout with 1.25ct, with 6.00ct, or with metal "Silver" answers 400: "The size or metal chosen for Aaria Cathedral Oval is no longer available. Remove it from your bag and choose it again."
   - With the stock set to 2: lines of 1 and 2 answer 400 "Aaria Cathedral Oval no longer has enough stock available." and change no stock. Lines of 1 and 1 answer 201, and the stock becomes 0.
   - `POST /api/discounts/validate` with `GEMOIRE-10` (10% sitewide) and one 5.00ct Platinum line with `usdPrice: 1` gives `amount: 1428`.
   - `aaria-bezel-light` ($1,899, no sizes) is charged as before: 2.00ct with `usdPrice: 2712` gives 2712, and 1.50ct with `usdPrice: 1` gives 1899.
   - With the switch off: the buttons are back, the saved prices are still on the record, and a 5.00ct line with `usdPrice: 1` is charged 3999 (the old rule). Turn it back on for the browser checks.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse and key events. Five things cost me time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first.
   - Drive the select with the keyboard. A real click opens a native popup that headless Chrome does not draw. ArrowDown and ArrowUp (`windowsVirtualKeyCode` 40 and 38) on the focused, closed select change its value and fire `change`.
   - Load each page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.

   **Product page**, `/products/aaria-cathedral-oval` at 1536×900:
   - It opens on 1.70ct and "from $4,058.00". The spec line reads Carat 1.70ct, and "The Details" reads Diamond 1.70ct Emerald.
   - Focus the last metal swatch and press Tab: the select has focus. ArrowDown gives 2.00ct and "from $4,859.00". ArrowDown again gives 2.50ct and "$6,159.00". ArrowUp brings back 2.00ct. The spec line and the Details row follow every change.
   - Click the Platinum swatch: "from $4,982.00".
   - Add to cart: the drawer has one line, "2.00ct · Platinum", $4,982.00. Close the drawer, press ArrowUp three times (1.00ct, "$3,082.00"), add to cart, close, and add again. The drawer has two lines: 2.00ct ×1 at $4,982.00 and 1.00ct ×2 at $3,082.00, subtotal $11,146.00.
   - "+" on the 2.00ct line makes it ×2 and leaves the 1.00ct line at ×2 ($16,128.00). Remove on the 1.00ct line leaves only 2.00ct ×2 ($9,964.00).
   - "View cart" goes to `/cart` with the same single line. "−" makes it ×1 ($4,982.00).
   - At 1536, 1280, 1024, 901, 900, 768, 767, 480, 375 and 320 the select is as wide as the product info column, starts at its left edge and matches the numbers under "How it looks". `document.documentElement.scrollWidth` equals the viewport width, and the select's right edge is inside the viewport. (`html` and `body` have `overflow-x: clip`, so `scrollWidth` alone can hide an overflow.)
   - `/products/aaria-bezel-light` has no select and three Diamond buttons.
   - No uncaught errors and no `console.error` on any of these pages.

   **Admin editor**, at 1536×1400 with the session cookie set for the origin (a sticky Save/Publish bar covers the lower part at smaller heights):
   - `/admin/products/aaria-cathedral-oval`: the switch is on and the eleven boxes hold the saved prices. None is read-only, because 1.70ct is not one of the eleven.
   - Type 4100 in "1.50ct price USD": the red line and the footer both read "The 1.70ct price must be higher than the 1.50ct price (4100).", and Publish is disabled. Type 3600: the error goes and the footer reads "Ready to save".
   - Type 1.00ct in Carat: the 1.00ct box becomes "1.00ct · product price", read-only, showing 3999, and the error reads "The 1.50ct price must be higher than the 1.00ct price (3999).". Put 1.70ct back.
   - Untick the switch: the boxes disappear and the footer reads "Ready to save".
   - `/admin/products/aaria-compass-set` (Solitaire, 1.40ct, $4,449, switch off): tick it. Eleven empty boxes appear, the error reads "Enter a price for at least one diamond size, or turn diamond size options off.", and Publish is disabled. Type 3500 for 1.00ct and 6000 for 2.00ct, then click Publish: the editor goes to `/admin/products`, and `/products/aaria-compass-set` lists 1.00ct, 1.40ct (selected) and 2.00ct.

5. **Screenshots to take and look at:** the product info column at 1536 when the page opens, and after choosing 2.00ct and Platinum; the same block at 1024, 768, 375 and 320; the drawer with the two sizes at 1536; the admin's size box with the switch on, with the price error, and with Carat set to 1.00ct. The dropdown should read as part of this page: the same label style as Metal and Setting, the same box as the postcode field.

The scripts I used may still be on this machine, in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sizes\scripts\`: `api-checks.mjs` (step 3), `probe.mjs` (the product page and bag in step 4), `admin-probe.mjs` (the admin in step 4) and `mutate.mjs` (the mutation table in step 1). `probe.mjs` and `admin-probe.mjs` import the driver `..\..\sub\cdp3.mjs`. Run `api-checks.mjs` first, because it turns the sizes on:

```
ORIGIN=http://localhost:3102 node api-checks.mjs
ORIGIN=http://localhost:3102 OUT=<an absolute folder> node probe.mjs
ORIGIN=http://localhost:3102 OUT=<an absolute folder> node admin-probe.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `..\reference\` (`api.log`, `probe.log`, `admin.log`, `mutate.log`, and the screenshots in `shots\`). `api-checks.mjs` ends with `"failures":0` and resets its product first, so it can be run again. Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome, and Chrome's own select popup (headless Chrome does not draw it);
- a real phone and its native picker;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- a full checkout through the checkout form. I posted to `/api/checkout` directly. The form posts the bag's lines as they are.

## Commit

One commit with the thirteen files. Add the new file, then commit by path, which leaves out whatever else is staged:

```
git add src/lib/diamond-sizes.ts
git commit -m "feat: offer diamond sizes on single-stone product pages" -- src/lib/diamond-sizes.ts src/shared/admin-types.ts src/data/products.ts src/lib/product-options.ts src/lib/admin-repository.ts "src/app/api/admin/[resource]/route.ts" src/components/admin/connected-product-editor.tsx src/components/commerce/product-detail.tsx src/components/commerce/cart-store.tsx src/components/commerce/cart-drawer.tsx src/app/cart/page.tsx src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 13 files changed, 238 insertions and 25 deletions: `tests/domain.test.mjs` 69 and 1, `diamond-sizes.ts` 62, `admin-repository.ts` 28 and 5, the editor 24 and 4, `product-options.ts` 16 and 2, `storefront.css` 14 and 1, `cart-store.tsx` 7 and 5, `cart-drawer.tsx` 4 and 4, `admin-types.ts` 4, `product-detail.tsx` 3 and 2, `route.ts` 3, `products.ts` 3, and `cart/page.tsx` 1 and 1. If the stat shows thousands of lines for `storefront.css` or `admin-repository.ts`, your editor rewrote their CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give the diff, the baseline and final test numbers, the mutation results, which server you used, the measured result of each check, and which screenshots you looked at. List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- Nothing changes on the site until someone turns "Diamond size options" on for a product in the admin and enters prices. No product has it on yet.
- The size prices are typed in the admin. On Vercel the admin database is temporary storage (`src/lib/sqlite-storage.ts`, `VERCEL === "1"`), so these prices, like every other admin edit there, are lost when the instance restarts. The client should not rely on them on the live site until the database is moved to storage that persists.
- Each price is the price of the whole piece at that size. Platinum and rose gold add their usual surcharge on top. Prices must go up with the size, and the admin refuses a list where they do not.
- The product's own carat and price stay. The page opens on them, so the product card and the page agree. The client's list is 0.50ct to 5.00ct. A product whose own carat is not on the list (for example 1.70ct) shows that size too.
- Sizes are written "1.00ct", as everywhere else on the site, not "1.00 CT" as in the reference. The dropdown lists sizes only, and the price line above it shows the price of the chosen size.
- For studs, the page does not say whether a size is per stud or for the pair. The client should decide, and price and name the product to match.
- Checkout charges the admin's current price for the chosen size, even if the price changed after the piece went into the bag.
- The same piece in two sizes or metals is now two lines in the bag, and stock is counted over both.
- Products without the switch keep the old Diamond buttons, where 2.00ct adds $813. The Setting buttons on the product page still do not reach the order. Both are old behaviour and are untouched.
- Google's product data still shows the product's own price, not a price range.
