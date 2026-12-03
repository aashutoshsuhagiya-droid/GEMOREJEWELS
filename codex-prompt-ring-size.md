# Codex prompt: ring size buttons in place of the Setting buttons

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root, except where this brief names `codex-prompt-metal-purity-tone.md`.

## The request

The client's note:

> 03. Ring Size Selection
>
> Replace the Setting option with a Ring Size selection.. Show the available ring sizes variants, as selection buttons. Remove the Setting option.
>
> Reference:( https://www.bluenile.com/)

Two screenshots came with it. Neither is in the repo.

- The first is our own product page. Under the "Metal" swatches and the "Diamond" buttons, the "SETTING" row with its two buttons, "Solitaire" and "Bezel", is boxed in red. "Add to cart" is below it.
- The second is from bluenile.com. It shows "Ring Size: 3" with an open dropdown listing Select, 3, 3.5, 4, 4.5, 5, 5.5, 6 and more below a scrollbar, and a "RING SIZE CHART" link at the right of the label.

What the site does today:

- The product page (`src/components/commerce/product-detail.tsx`) has a "Setting" row of buttons: the product's own setting, Solitaire and Bezel. Choosing one changes only the Setting row in "The Details". The bag (`src/components/commerce/cart-store.tsx`) does not keep it, so an order always records the product's own setting. The server still reads a `setting` field from the request (`item.setting ?? product.setting` in `selectStorefrontProducts`, `src/lib/admin-repository.ts`), so anyone posting to `/api/checkout` can write any text there.
- Nothing on the site knows a ring size: not the page, the bag, the order or the invoice.
- Every product has a `jewelryType`: `ring`, `earring`, `bracelet`, `necklace` or `loose-stone` (`src/lib/jewelry-type.ts`). In the local database 38 of the 49 products are rings, including the bands and signet rings.
- The ring size guide at `/ring-sizing` (`src/app/ring-sizing/page.tsx`) has a chart of India sizes 6 to 18, with UK, US, diameter and circumference columns. It says "Sizes shown in Indian standard", and its step 4 tells the shopper "The corresponding India size is your perfect fit."
- That chart's US and UK columns do not match its own millimetres. A US 7 ring is about 17.3mm across. The chart puts US 7 at 16.0mm, which is about a US 5½. The India and millimetre columns agree with each other.

## What to build

These points are decided. I built this change in a copy of the repo at `9d0489d`, ran a production build, and drove it in headless Chrome. I built it a second time on top of the metal purity change (see "If the metal purity change is already in"). The numbers in this brief come from those builds.

1. **Rings only.** A product whose `jewelryType` is `ring` gets a "Ring size (India)" row of buttons where the Setting row was. Every other product (earrings, bracelets, necklaces, loose stones) loses the Setting row and gets nothing in its place.
2. **Thirteen sizes: India 6 to 18**, the India column of the site's own size guide. Every ring offers the same thirteen. There is no admin setting. Whole sizes only.
3. **Buttons, as the client asked**, not a dropdown like the reference. They are the same pills as the Diamond buttons, seven to a row, so the thirteen sizes make two rows (7 + 6) at every width. The chosen size has the forest border and text. The label reads "Ring size (India)", and "Ring size (India) — 12" once a size is chosen. A "Size guide" link to `/ring-sizing` sits at the right end of the label row.
4. **No size is chosen when the page opens.** "Add to cart" on a ring with no size adds nothing. It shows "Choose a ring size to add this ring to your bag." in red under the buttons (`role="alert"`) and moves focus to size 6. Choosing a size removes the message.
5. **The ring size does not change the price.**
6. **One bag line per product, metal, diamond size and ring size.** The bag drawer and the bag page add "· Ring size 12 (India)" after the carat and metal.
7. **The server requires a ring size on every ring line**, at checkout and when quoting a discount code. It must be one of the thirteen, sent as a string. Otherwise the request is refused with "Choose a ring size for {product name}. Remove it from your bag and add it again with a size." A ring size sent for any other product is ignored.
8. **Orders and invoices record the ring size** at the end of the variant: `1.70ct · 18ct Rose Gold · Solitaire · Ring size 12 (India)`.
9. **The setting is no longer a choice anywhere.** An order records the product's own setting, and the server no longer reads a `setting` from the request. "The Details" shows `product.setting`.

Why no size is chosen in advance: a preselected size would be ordered by every shopper who did not notice it. A ring in the wrong size is a remake.

Why India sizes: the site's guide measures in India sizes, and its US column is wrong. A shopper who follows the guide gets the right India size. The same shopper reading the US column would order a ring one to two sizes too small.

Why "(India)" on the page, in the bag and on the order: India 12 is about a US 6. A shopper who reads "7" as a US size would get a ring about three US sizes too small. The workshop also needs to know which scale an order means.

Why the server checks the size: the bag lives in the browser. A page that was open before the deploy, or a direct request to `/api/checkout`, could send a ring with no size, and the workshop would get an order it cannot make.

Why a grid of seven: with the Diamond buttons' wrapping and a 44px minimum width, the thirteen sizes wrap as 10 + 3 at 1536 and 6 + 6 + 1 at 375 and 390, which leaves "18" alone on a third row on the most common phone widths.

### How it looks

Measured on `/products/aaria-cathedral-oval` (a ring: Solitaire, 1.70ct, $3,999, first metal 18ct rose gold, so the page opens on "from $4,058.00").

- **Label.** The same computed style as the "Diamond" label: 11px, weight 500, uppercase, 0.88px letter spacing, charcoal, 10px above the buttons.
- **Size guide link.** 12px, underlined with a 3px offset, `--cullen-charcoal`, `--cullen-forest` on hover. Its right edge is the info column's right edge at every width.
- **Buttons.** White, 1px `--cullen-border` (`rgb(231, 227, 218)`), fully rounded, 12px text, no side padding. Chosen: `--cullen-forest` border and text (`rgb(27, 56, 43)`). Seven columns, each at most 64px, 8px gaps. Width: 64px at 1536, 1280, 900, 768 and 767; 50.22 at 1024; 42.31 at 901; 56 at 480; 41 at 375; 33.14 at 320. Height: 41.19px from 768 up and 44px from 767 down (the existing `.variant-choice` phone rule). Two rows, 7 + 6, at all ten widths.
- **Message.** 12px, `#b42318`, 10px under the buttons, the width of the column. `--cullen-red` (`#D9383A`) is only 4.44:1 against the linen page background, below the 4.5:1 that 12px text needs. `#b42318` is 6.36:1.
- **Info column.** Unchanged: 518.41px at 1536, 514.81 at 1280, 399.61 at 1024, 344.25 at 901, 820 at 900, 688 at 768, 727 at 767, 440 at 480, 335 at 375 and 280 at 320. Nothing overflows at any of them.

## Traps

Each of these breaks the change. The code below already handles them.

1. **`.variant-block>span` only styles a direct child.** The label sits inside `.variant-heading` next to the link, so add `.variant-heading>span` to that selector.
2. **`<span>Setting</span>` is also in "The Details"** (`.details-table`). A check for the old buttons has to look for `<span>Setting</span><div class="variant-choices">`.
3. **Keep `src/lib/ring-sizes.ts` free of runtime imports.** `tests/domain.test.mjs` imports it directly. Node strips the types but does not resolve the `@/` alias.
4. **The bag page's discount request lists its fields one by one** (`applyPromo` in `src/app/cart/page.tsx`). Without `ringSize` there, "Apply" fails for any bag with a ring, with the ring size message.
5. **Both API routes copy each line's fields by name** (`src/app/api/checkout/route.ts`, `src/app/api/discounts/validate/route.ts`). Add `ringSize` to both, or the server never sees it.
6. **Do not give these buttons the 44px minimum width.** Seven 44px buttons and six gaps are 356px, wider than the 280px column at 320.
7. **The metal purity brief changes the same lines.** `codex-prompt-metal-purity-tone.md` rewrites `selectStorefrontProducts`, including its `variant` line, and the metal rows of the product page. See the next section.

## If the metal purity change is already in

Run `grep -c metalChoices src/lib/product-options.ts`.

- **0:** the metal purity change is not in. Follow this brief as written.
- **1 or more:** it is in. Everything below still applies, with three differences:
  - Use `ring-size-after-metal.patch` instead of `ring-size.patch` (paths below).
  - In `selectStorefrontProducts` the variant line is the metal change's `[carat, metal, item.setting ?? product.setting]`. It becomes `[carat, metal, product.setting, ringSize && ringSizeText(ringSize)]`, with the `ringSize` line above it. `orderedRingSize` goes after the function, because the metal change deletes `sizedPrice`. Section 3 shows both forms.
  - Metal names in the bag, orders and invoices are the new ones: "18K Rose Gold", "18K White Gold", "Platinum (950)". Prices for existing products are the same as before. Where a check below names a metal, read the new name.

I built and checked both orders. On top of the metal change, the merge of `ring-size.patch` conflicts only in `admin-repository.ts` and `product-detail.tsx`. The other nine files merge cleanly.

## The change

Eleven files: one new, ten edited.

| File | Change |
| --- | --- |
| `src/lib/ring-sizes.ts` | New. The thirteen sizes, `isRingSize`, `ringSizeText`. No runtime imports. |
| `src/lib/product-options.ts` | `cartLineKey` includes the ring size. |
| `src/lib/admin-repository.ts` | Ring size required for rings, written into the variant. No `setting` from the request. |
| `src/components/commerce/product-detail.tsx` | Ring size buttons in place of the Setting row. Add to cart asks for a size. |
| `src/components/commerce/cart-store.tsx` | Bag lines carry `ringSize`. |
| `src/components/commerce/cart-drawer.tsx` | Shows the ring size. |
| `src/app/cart/page.tsx` | Shows the ring size and sends it with the discount request. |
| `src/app/api/checkout/route.ts` | Passes `ringSize` on, not `setting`. |
| `src/app/api/discounts/validate/route.ts` | Passes `ringSize` on, not `setting`. |
| `src/app/storefront.css` | The label row, the seven-column grid, the message. |
| `tests/domain.test.mjs` | Three new tests. |

The same change is on this machine as two patches, with the eleven finished files of each next to them:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\ringsize\reference\ring-size.patch               (against 9d0489d)
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\ringsize\reference\files\
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\ringsize\reference\ring-size-after-metal.patch   (against 9d0489d plus the metal purity patch)
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\ringsize\reference\files-after-metal\
```

Pick the patch from the section above and run `git apply --check <patch>`. If it passes, apply it and read the diff against the sections below. `ring-size.patch` applies to `9d0489d` as it is. On `main` (`6b02667`) only `tests/domain.test.mjs` fails, because `main` does not have the admin-auth test that `9d0489d` adds at the end of that file. If the check fails only on `tests/domain.test.mjs`, run `git apply --exclude=tests/domain.test.mjs <patch>` and make section 11 by hand. If it fails anywhere else, or the patches are gone, make every edit by hand. The sections below are the same change. Do not copy the finished files over the repo's files: other work may have changed them since.

Line endings: on this machine `git apply` writes every file it touches with CRLF. In the working tree `storefront.css` and `admin-repository.ts` are CRLF, and the other eight edited files are LF. Run `git ls-files --eol` on them before you start. Afterwards, restore LF on those eight and on `src/lib/ring-sizes.ts` with `sed -i 's/\r$//' <file>`. The commit is unaffected either way, because the index stores LF.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The nine points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/ring-sizes.ts` (new)

```ts
// Ring sizes for every ring (jewelry type "ring"). The product page shows them as buttons where the
// Setting buttons used to be (src/components/commerce/product-detail.tsx), the bag keeps one line per
// size (src/components/commerce/cart-store.tsx), and checkout refuses a ring without one
// (selectStorefrontProducts in src/lib/admin-repository.ts).
//
// These are the India sizes of the ring size guide (src/app/ring-sizing/page.tsx), which tells shoppers
// to measure their finger in millimetres and read off the India size. Keep the two lists the same.
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const RING_SIZES = ["6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18"] as const;
export type RingSize = typeof RING_SIZES[number];

export const isRingSize = (value: unknown): value is RingSize => typeof value === "string" && (RING_SIZES as readonly string[]).includes(value);

// How a ring size is written in the bag, on orders and on invoices.
export const ringSizeText = (size: string) => `Ring size ${size} (India)`;
```

### 2. `src/lib/product-options.ts`

Replace `cartLineKey` and its comment:

```ts
// One bag line per product, metal, diamond size and ring size, so the same piece in two sizes is two lines.
export function cartLineKey(line: { slug: string; metal: string; carat: string; ringSize?: string }): string {
  return JSON.stringify([line.slug, line.metal, line.carat, line.ringSize ?? ""]);
}
```

A line without a ring size keeps the key it has today.

### 3. `src/lib/admin-repository.ts`

The file is CRLF. Keep it CRLF. Four edits.

Under the `@/lib/product-options` import (two import lines after the metal change; put it under both):

```ts
import { isRingSize, ringSizeText } from "@/lib/ring-sizes";
```

`StorefrontLineInput` takes `ringSize` instead of `setting`:

```ts
type StorefrontLineInput = { slug: string; quantity: number; usdPrice?: number; metal?: string; carat?: string; ringSize?: string };
```

In `selectStorefrontProducts`, replace the `const variant = …` line. Without the metal change:

```ts
    // The setting is no longer a choice on the product page, so an order always records the product's own.
    const ringSize = orderedRingSize(product, item);
    const variant = [item.carat ?? product.carat, item.metal ?? product.metal[0], product.setting, ringSize && ringSizeText(ringSize)].filter(Boolean).join(" · ");
```

With the metal change, where the line it replaces is `const variant = [carat, metal, item.setting ?? product.setting]…`:

```ts
    // The setting is no longer a choice on the product page, so an order always records the product's own.
    const ringSize = orderedRingSize(product, item);
    const variant = [carat, metal, product.setting, ringSize && ringSizeText(ringSize)].filter(Boolean).join(" · ");
```

The rest of the callback stays as it is. Add this function after `sizedPrice`, or after `selectStorefrontProducts` if `sizedPrice` is gone:

```ts
// Every ring is made to one of the sizes the product page offers. Other pieces have no ring size.
function orderedRingSize(product: AdminProduct, item: StorefrontLineInput) {
  if (product.jewelryType !== "ring") return undefined;
  if (!isRingSize(item.ringSize)) throw new Error(`Choose a ring size for ${product.name}. Remove it from your bag and add it again with a size.`);
  return item.ringSize;
}
```

`quoteStorefrontDiscount` and `createStorefrontOrder` both go through `selectStorefrontProducts`, so both get the check. The invoice line is built from the order's variant, so it carries the size with no further edit.

### 4. `src/components/commerce/product-detail.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing.

- The first imports become:

```tsx
import Image from "next/image";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";
import type { Metal, Product, StorefrontProductImage } from "@/data/products";
import { RING_SIZES, type RingSize } from "@/lib/ring-sizes";
```

- Replace `const [setting, setSetting] = useState(product.setting);` with:

```tsx
  // Rings have no ring size until the shopper picks one, so nobody orders a size they never chose.
  const isRing = product.jewelryType === "ring";
  const [ringSize, setRingSize] = useState<RingSize>();
  const [ringSizeMissing, setRingSizeMissing] = useState(false);
  const ringSizeLabelId = useId();
  const ringSizeGroup = useRef<HTMLDivElement>(null);
```

- Under `const adjusted = productPrice(product, metal, carat);` (and under anything the metal change added after it), with a blank line before it:

```tsx
  function addToBag() {
    if (isRing && !ringSize) {
      setRingSizeMissing(true);
      ringSizeGroup.current?.querySelector("button")?.focus();
      return;
    }
    addItem({ ...product, usdPrice: adjusted, metal, carat, ringSize });
  }
```

- The whole Setting line (`<div className="variant-block"><span>Setting</span><div className="variant-choices">{[product.setting, "Solitaire", "Bezel"]…`) becomes:

```tsx
        {isRing ? <div className="variant-block" role="group" aria-labelledby={ringSizeLabelId} ref={ringSizeGroup}><div className="variant-heading"><span id={ringSizeLabelId}>Ring size (India){ringSize ? ` — ${ringSize}` : null}</span><Link href="/ring-sizing">Size guide</Link></div><div className="variant-choices ring-size-choices">{RING_SIZES.map(size => <button type="button" className={`variant-choice ${ringSize === size ? "active" : ""}`} aria-pressed={ringSize === size} onClick={() => { setRingSize(size); setRingSizeMissing(false); }} key={size}>{size}</button>)}</div>{ringSizeMissing ? <p className="ring-size-message" role="alert">Choose a ring size to add this ring to your bag.</p> : null}</div> : null}
```

- In the `pdp-buttons` line, `onClick={() => addItem({ ...product, usdPrice: adjusted, metal, carat, setting })}` becomes `onClick={addToBag}`. Nothing else on that line changes.
- In "The Details", `<span>Setting</span><b>{setting}</b>` becomes `<span>Setting</span><b>{product.setting}</b>`.

### 5. `src/components/commerce/cart-store.tsx`

- `CartItem` and its comment:

```tsx
// key is cartLineKey(): one line per product, metal, diamond size and ring size. ringSize is set for rings only.
export type CartItem = Pick<Product, "slug" | "name" | "image" | "usdPrice" | "metal" | "carat"> & { ringSize?: string; key: string; quantity: number };
```

- In `CartContextValue`, `addItem: (product: Product) => void;` becomes `addItem: (product: Product & Pick<CartItem, "ringSize">) => void;`.
- In `addItem`, the new line object gets `ringSize: product.ringSize` after `carat: product.carat`: `… metal: product.metal, carat: product.carat, ringSize: product.ringSize, quantity: 1 }`. `cartLineKey(product)` already receives `ringSize`.

The checkout page posts `items` as they are, so `ringSize` reaches `/api/checkout` with no change there.

### 6. `src/components/commerce/cart-drawer.tsx`

Import under the `./currency-store` import:

```tsx
import { ringSizeText } from "@/lib/ring-sizes";
```

`<p>{item.carat} · {item.metal}</p>` becomes:

```tsx
              <p>{item.carat} · {item.metal}{item.ringSize ? ` · ${ringSizeText(item.ringSize)}` : null}</p>
```

### 7. `src/app/cart/page.tsx`

- Import under the `currency-store` import: `import { ringSizeText } from "@/lib/ring-sizes";`
- In `applyPromo`, the mapped line `({ slug: item.slug, quantity: item.quantity, usdPrice: item.usdPrice, metal: item.metal, carat: item.carat })` ends `carat: item.carat, ringSize: item.ringSize })`.
- `<p>{item.carat} · {item.metal}</p>` becomes `<p>{item.carat} · {item.metal}{item.ringSize ? ` · ${ringSizeText(item.ringSize)}` : null}</p>`.

### 8 and 9. `src/app/api/checkout/route.ts` and `src/app/api/discounts/validate/route.ts`

In both files the line type ends `carat?: string; ringSize?: string }` instead of `carat?: string; setting?: string }`, and the mapping ends `carat: item.carat, ringSize: item.ringSize }` instead of `carat: item.carat, setting: item.setting }`. Leave the rest of both files alone.

### 10. `src/app/storefront.css`

The file is CRLF. Keep it, and touch nothing outside these two places.

The label selector in the `PRODUCT DETAIL PAGE` block:

```css
.variant-block>span,
.variant-block>label,
.variant-heading>span {
```

After the `.diamond-size-select` rule, with one blank line before and after:

```css
/* Ring size buttons, shown for rings where the Setting buttons used to be
   (src/lib/ring-sizes.ts). The label and the size guide link share one row, and
   seven sizes to a row keep the thirteen sizes on two rows at every width. */
.variant-heading {
  align-items: baseline;
  display: flex;
  gap: 12px;
  justify-content: space-between;
}

.variant-heading a {
  color: var(--cullen-charcoal);
  font-size: 12px;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.variant-heading a:hover {
  color: var(--cullen-forest);
}

.ring-size-choices {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 64px));
}

.ring-size-choices .variant-choice {
  padding-inline: 0;
}

/* Darker than --cullen-red, which is only 4.4:1 on the linen page. */
.ring-size-message {
  color: #b42318;
  font-size: 12px;
  margin: 10px 0 0;
}
```

`.ring-size-choices` keeps the 8px `gap` of `.variant-choices`. The 44px phone height comes from the existing `.variant-choice` rule.

### 11. `tests/domain.test.mjs`

Under the `diamond-sizes` import:

```js
import { RING_SIZES, isRingSize, ringSizeText } from "../src/lib/ring-sizes.ts";
```

Add these three tests at the end of the file. `read`, `repository` and `cartLineKey` are already there.

```js
test("rings offer the India sizes of the ring size guide, written the same way everywhere", () => {
  const guide = read("src/app/ring-sizing/page.tsx");
  assert.deepEqual([...RING_SIZES], [...guide.matchAll(/\{ india: (\d+),/g)].map(match => match[1]), "the product page and the size guide must list the same India sizes");
  assert.equal(RING_SIZES.length, 13);
  assert.ok(isRingSize("12"));
  for (const value of [12, "12.5", "5", "19", "", " 12", undefined, null]) assert.equal(isRingSize(value), false, JSON.stringify(value));
  assert.equal(ringSizeText("12"), "Ring size 12 (India)");
});

test("the product page asks rings for a size where the Setting buttons were, and drops the Setting choice", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  assert.doesNotMatch(page, /setSetting|"Solitaire", "Bezel"|<span>Setting<\/span><div className="variant-choices">/, "the Setting buttons must be gone");
  assert.match(page, /<span>Setting<\/span><b>\{product\.setting\}<\/b>/, "The Details still names the product's own setting");
  assert.match(page, /const isRing = product\.jewelryType === "ring";/);
  assert.match(page, /RING_SIZES\.map\(size => <button type="button"[^>]*aria-pressed=\{ringSize === size\}/);
  assert.match(page, /useState<RingSize>\(\)/, "no ring size is chosen until the shopper picks one");
  assert.match(page, /if \(isRing && !ringSize\) \{[^}]*setRingSizeMissing\(true\);[^}]*return;/, "a ring without a size must not reach the bag");
  assert.match(page, /addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize \}\)/);
  assert.match(page, /<Link href="\/ring-sizing">Size guide<\/Link>/);
});

test("the ring size reaches the bag, the discount quote and the order", () => {
  const line = { slug: "aaria-cathedral-oval", metal: "Platinum", carat: "1.70ct" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line, ringSize: undefined }), "pieces without a ring size keep their key");
  assert.notEqual(cartLineKey({ ...line, ringSize: "12" }), cartLineKey({ ...line, ringSize: "13" }));
  assert.notEqual(cartLineKey({ ...line, ringSize: "12" }), cartLineKey(line));
  assert.match(read("src/components/commerce/cart-store.tsx"), /carat: product\.carat, ringSize: product\.ringSize, quantity: 1/);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    assert.match(read(file), /\{item\.carat\} · \{item\.metal\}\{item\.ringSize \? ` · \$\{ringSizeText\(item\.ringSize\)\}` : null\}/, `${file} must show the ring size`);
  }
  assert.match(read("src/app/cart/page.tsx"), /carat: item\.carat, ringSize: item\.ringSize \}\)\)/, "the discount quote must send the ring size");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/validate/route.ts"]) {
    const source = read(file);
    assert.match(source, /carat: item\.carat, ringSize: item\.ringSize \}/, `${file} must pass the ring size on`);
    assert.doesNotMatch(source, /setting/, `${file} must not take a setting from the browser`);
  }
  assert.match(repository, /const ringSize = orderedRingSize\(product, item\);/);
  assert.match(repository, /const variant = \[[^;]*?(product\.metal\[0\]|metal), product\.setting, ringSize && ringSizeText\(ringSize\)\]/, "the order records the metal, the product's own setting and the ring size");
  assert.match(repository, /type StorefrontLineInput = \{ slug: string; quantity: number; usdPrice\?: number; metal\?: string; carat\?: string; ringSize\?: string \};/);
  assert.doesNotMatch(repository, /item\.setting/, "checkout no longer takes a setting from the browser");
  assert.match(repository, /if \(product\.jewelryType !== "ring"\) return undefined;\s*if \(!isRingSize\(item\.ringSize\)\) throw new Error/, "checkout must refuse a ring without a valid size");
});
```

The variant assertion accepts both forms of the line, with and without the metal change. Every existing test must still pass unchanged.

## Leave these as they are

They look related and are not part of this task.

- **The size guide page**, including its wrong US and UK columns. Fixing them is the client's decision. Mention it in your report.
- **The Diamond buttons and the diamond size dropdown.** Unchanged, on loose stones too.
- **The collection pages.** The Setting filter and the homepage quiz's `?setting=` link filter by the product's own setting, which stays on every product.
- **The admin.** No ring size settings, no per-product sizes. The order screens show the variant text as it is stored.
- **Prices.** No price per ring size.
- **The URL and storage.** No `?size=` parameter. The bag stays in React state.
- **Product structured data** (`jsonLdForPath` in `src/lib/seo.ts`).
- **Which products are rings.** Use `jewelryType` only. Do not infer it from the name or the setting.
- **Half sizes, US or UK sizes.** Not offered.
- **No new dependency.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status` and `git log --oneline -3`. I expect `9d0489d fix: refuse the demo session key and password on Vercel`, or `main` at `6b02667`, or a later commit, with a clean tree apart from untracked `codex-prompt*.md` files and possibly a modified `next-env.d.ts`. If any of the ten files this task edits is already modified, stop and say so: that is another session's unfinished work and it would end up in your commit.
2. Confirm the starting point. `ls src/lib/ring-sizes.ts` finds nothing. `grep -c '"Solitaire", "Bezel"' src/components/commerce/product-detail.tsx` prints 1. `grep -c 'item.setting ?? product.setting' src/lib/admin-repository.ts` prints 1. `grep -c metalChoices src/lib/product-options.ts` tells you which patch to use (see "If the metal purity change is already in").
3. Create `feat/ring-size-options` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. The typecheck can take several minutes here, because the repo is in a OneDrive folder. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. At `9d0489d` I get a clean typecheck and 39 tests, 36 passing and 3 failing ("currency choice is searchable…", "header exposes the requested click-to-call number", "storefront responsive rules cover tablet, mobile, and narrow phones"). Those three are old regex mismatches. Don't fix them. `main` has one test fewer, and the metal purity change adds five. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus three passing tests: 42 tests, 39 passing and the same 3 failing at `9d0489d`; 47, 44 and 3 on top of the metal change. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it:

   | Change | Test that fails |
   | --- | --- |
   | `if (false) {` instead of `if (isRing && !ringSize) {` | "the product page asks rings for a size…" |
   | `useState<RingSize>("12")` | "the product page asks rings for a size…" |
   | Append `{["Solitaire", "Bezel"].join("")}` after the Size guide link | "the product page asks rings for a size…" |
   | Drop `line.ringSize ?? ""` from `cartLineKey` | "the ring size reaches the bag…" |
   | Drop `ringSize: item.ringSize` from `applyPromo` | "the ring size reaches the bag…" |
   | `(item as { setting?: string }).setting ?? product.setting` in the variant line | "the ring size reaches the bag…" |
   | `if (!item.ringSize) throw` instead of `if (!isRingSize(item.ringSize)) throw` | "the ring size reaches the bag…" |
   | Remove `"18"` from `RING_SIZES` | "rings offer the India sizes…" |

2. **Server.** The checks below save products and place orders. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|3100|3101|3102|3103|3104) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Don't stop a server another session started. Pick a free port; I used 3103 and 3104.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your eleven changed files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. The admin API needs an admin session cookie: `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`). A local `next start` accepts it.

   The fixtures are `aaria-cathedral-oval` (`prod-031`: ring, Solitaire, 1.70ct, $3,999, first metal 18ct rose gold), `mira-pendant-light` (necklace, East-West, 1.85ct, $3,474) and `lab-round-1-00ct-d-vs1` (loose stone). Set the ring's and the necklace's stock to 20 through the admin API first.

   - `GET /products/aaria-cathedral-oval` has `<div class="variant-block" role="group" aria-labelledby="X"><div class="variant-heading"><span id="X">Ring size (India)</span><a href="/ring-sizing">Size guide</a></div><div class="variant-choices ring-size-choices">`, with thirteen `<button type="button" class="variant-choice " aria-pressed="false">` reading 6 to 18. It sits after the Diamond row and before "Add to cart". There is no `<span>Setting</span><div class="variant-choices">`, and "The Details" still has `<span>Setting</span><b>Solitaire</b>`.
   - The necklace and the loose stone pages have no Setting buttons and no "Ring size", and their "The Details" still names their setting (East-West, Loose Stone).
   - `POST /api/checkout` with one line of the ring (18ct rose gold, 1.70ct) and `ringSize` missing, `""`, `"5"`, `"19"`, `"12.5"`, `12` (a number) or `"7.5"` answers 400: "Choose a ring size for Aaria Cathedral Oval. Remove it from your bag and add it again with a size." No stock changes.
   - Checkout with three lines (the ring in 18ct rose gold, size 12, with `setting: "Bezel"`; the ring in platinum, size 14, ×2; the necklace in 18ct white gold with `ringSize: "12"` and `setting: "Halo"`) answers 201. The order lines are `1.70ct · 18ct Rose Gold · Solitaire · Ring size 12 (India)` 4058, `1.70ct · Platinum · Solitaire · Ring size 14 (India)` 8362 (2 × 4181) and `1.85ct · 18ct White Gold · East-West` 3474. The first invoice line is `Aaria Cathedral Oval · 1.70ct · 18ct Rose Gold · Solitaire · Ring size 12 (India)`. The ring's stock goes from 20 to 17 and the necklace's from 20 to 19. `GET /api/admin/orders` returns the same lines.
   - `POST /api/discounts/validate` with `GEMOIRE-10` (10% sitewide) and the ring with no `ringSize` answers 400 with the ring size message. With `ringSize: "12"` it answers 200 with `amount: 406`.
   - With diamond sizes on for the ring (the diamond size brief's test prices: 0.50ct 2100 up to 5.00ct 14100), the page shows both the diamond size dropdown and the ring size buttons. A 5.00ct platinum line in size 16 with `usdPrice: 1` is charged 14282 and recorded as `5.00ct · Platinum · Solitaire · Ring size 16 (India)`. The same line without a ring size is refused. Put the record back as it was afterwards.

   With the metal change in, the same checks give the same amounts, and the names read `18K Rose Gold`, `Platinum (950)` and `18K White Gold`. Requests can keep sending the old names, which that change still reads.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse and key events. Six things cost time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - The sticky header covers the top of the viewport. After scrolling to "Add to cart", the metal row can sit under it, and a click there lands on the header. Scroll each target into view on its own before you click it.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first.
   - A key event needs `text` to activate a button: send Enter as `keyDown` with `windowsVirtualKeyCode: 13` and `text: "\r"`.
   - Load each page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.

   **Ring page**, `/products/aaria-cathedral-oval` at 1536×900:
   - The rows are Metal, Diamond, Ring size (India), in that order (Metal, Metal tone, Diamond, Ring size (India) with the metal change). Thirteen buttons, none pressed. "from $4,058.00".
   - "Add to cart" with no size: the bag stays closed and empty, the message shows with `role="alert"`, and focus is on size 6.
   - Click 12: only 12 has `aria-pressed="true"` and `active`, the label reads "Ring size (India) — 12", and the message is gone. Tab moves focus to 13, and Enter chooses 13.
   - Add to cart: the drawer has one line, "1.70ct · 18ct Rose Gold · Ring size 13 (India)", $4,058.00. Close it, choose 14 and add, choose 13 and add: 13 ×2 and 14 ×1, subtotal $12,174.00. Choose Platinum (scroll it into view first) and add: a third line, "1.70ct · Platinum · Ring size 13 (India)", $4,181.00, subtotal $16,355.00. "Remove" on the 14 line leaves $12,297.00.
   - "View cart" shows the same two lines on `/cart`. Promo code `GEMOIRE-10` and Apply: "GEMOIRE-10 applied — $1,230.00 off.", total $11,067.00.
   - "Continue to checkout", fill the six fields, Continue, Continue, "Place mock order": the receipt shows an order code. That order has `1.70ct · 18ct Rose Gold · Solitaire · Ring size 13 (India)` ×2 at 8116 and `1.70ct · Platinum · Solitaire · Ring size 13 (India)` ×1 at 4181, discount `GEMOIRE-10` 1230, subtotal 12297.
   - With 12 chosen, at 1536, 1280, 1024, 901, 900, 768, 767, 480, 375 and 320: two rows of 7 and 6, button sizes as under "How it looks", the link's right edge on the column's right edge, nothing past the viewport. `html` and `body` have `overflow-x: clip`, so compare element rects with the viewport, not only `scrollWidth`.
   - At 375, "Add to cart" with no size shows the message under the buttons and focuses size 6.
   - `/products/mira-pendant-light`: Metal and Diamond rows only, no ring sizes. "Add to cart" goes straight to the bag: "1.85ct · 18ct White Gold", $3,474.00.
   - "Size guide" goes to `/ring-sizing`, whose chart lists India 6 to 18.
   - No uncaught errors and no `console.error` on any of these pages.

5. **Screenshots to take and look at:** the info column at 1536 when the page opens; the ring size block with the message at 1536 and at 375; the block with a size chosen at 1024, 768, 375 and 320; the drawer with three lines at 1536; the bag page with the discount; the necklace page. The row should read as part of the page: the same label style as Metal and Diamond, the same pills as the Diamond buttons.

The scripts I used are on this machine, in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\ringsize\scripts\`: `api-checks.mjs` (step 3; it places orders and resets its fixtures, so it can be run again), `probe.mjs` (step 4; it imports the driver `..\..\sub\cdp3.mjs` and places an order through the form) and `mutate.mjs` (the table in step 1). Set `AFTER_METAL=1` for `api-checks.mjs` when the metal change is in.

```
ORIGIN=http://localhost:<port> node api-checks.mjs
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node probe.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `..\reference\`: `api.log`, `probe.log` and `shots\` for `9d0489d`; `api-after-metal.log`, `probe-after-metal.log` and `shots-after-metal\` for the build with the metal change; and `mutate.log`. `api-checks.mjs` ends with `"failures":0` (29 checks pass on both builds). Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome;
- a real phone;
- a screen reader (I checked the group's name, `aria-pressed` and `role="alert"` in the DOM only);
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- how the admin order screens, the account page and the invoice page show the longer variant. I checked the stored text and the API responses only.

## Commit

One commit with the eleven files. Add the new file, then commit by path, which leaves out whatever else is staged:

```
git add src/lib/ring-sizes.ts
git commit -m "feat: replace the Setting buttons with ring sizes on ring product pages" -- src/lib/ring-sizes.ts src/lib/product-options.ts src/lib/admin-repository.ts src/components/commerce/product-detail.tsx src/components/commerce/cart-store.tsx src/components/commerce/cart-drawer.tsx src/app/cart/page.tsx src/app/api/checkout/route.ts src/app/api/discounts/validate/route.ts src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 11 files changed, 148 insertions and 22 deletions, the same with or without the metal change: `tests/domain.test.mjs` 44, `storefront.css` 39 and 1, `product-detail.tsx` 21 and 5, `ring-sizes.ts` 16, `admin-repository.ts` 12 and 2, `cart-store.tsx` 4 and 4, `product-options.ts` 3 and 3, `cart/page.tsx` 3 and 2, `checkout/route.ts` 2 and 2, `discounts/validate/route.ts` 2 and 2, and `cart-drawer.tsx` 2 and 1. If the stat shows thousands of lines for `storefront.css` or `admin-repository.ts`, your editor rewrote their CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give the diff, the baseline and final test numbers, the mutation results, which patch and which server you used, the measured result of each check, and which screenshots you looked at. List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- Every ring now asks for a ring size where the Setting buttons were. Earrings, bracelets, necklaces and loose stones have neither. The Setting option is gone everywhere, and each order records the piece's own setting.
- The sizes are India 6 to 18, the same as the site's ring size guide, and they are labelled "(India)" on the page, in the bag and on orders. Blue Nile uses US sizes (3, 3½, 4 and up). If the client wants US sizes instead, the list is one line of code, but the guide's US column has to be corrected first.
- The ring size guide's US and UK columns do not match its own millimetres. For example, it lists US 7 at 16.0mm, where a US 7 is about 17.3mm. Its India and millimetre columns agree. The client should correct the chart before anyone relies on the US or UK columns.
- The page opens with no size chosen. "Add to cart" asks for a size first, so nobody gets a size they did not pick.
- Every ring offers the same thirteen sizes, including ready-to-ship rings, bands and signet rings. If some rings only come in certain sizes (a ready-to-ship ring made in one size, for example), that needs a per-product setting in the admin, which is not built.
- The ring size does not change the price.
- The size appears in the bag, on the order and on the invoice as "Ring size 12 (India)". The same ring in two sizes is two lines in the bag.
- Checkout refuses a ring without a size. A shopper whose bag was filled before this change goes live is asked to remove the ring and add it again with a size.
- The client's text asked for buttons and the reference shows a dropdown. This change uses buttons, seven to a row.
