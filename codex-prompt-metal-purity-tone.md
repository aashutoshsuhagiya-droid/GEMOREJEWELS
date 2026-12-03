# Codex prompt: metal purity and metal tone on product pages

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> 0.2 Metal Purity & Metal Tone
> Option 1: Separate Metal Type & Metal Tone
> Metal Type/Purity: Show selection buttons for 10K Gold, 14K Gold, 18K Gold, Silver (925), and Platinum (950).
> Metal Tone: Show three small colour bars: Yellow Gold, Rose Gold, and White Gold.
>
> Option 2: All Metal Options Together
> Show all available metal variants as small, round colour buttons/swatches. Customers can directly select their preferred metal option from the available choices.

Two screenshots came with it. Neither is in the repo.

- The first is our own product page, with the "METAL — PLATINUM" label and its row of swatches boxed in red.
- The second is from ourosjewels.com. It shows a "Material" label over a closed dropdown reading "10K Solid Gold", and a "Metal Tone: White Gold" label over three small square boxes holding a grey, a rose and a yellow circle, with the grey one selected.

The owner of this repo chose:

- **Option 1.** Purity and tone are separate. Option 2 is not built. 10K, 14K and 18K yellow gold are the same colour, so in Option 2 a product could show up to eleven dots that look almost alike.
- **Prices set per product in the admin.** The admin ticks the metals a piece comes in and enters, for each one, what it adds to the product price or takes off it.
- **"18K", as the client wrote it.** The site said "18ct" until now. "K" also keeps gold apart from the diamond's "1.00ct".
- **After the diamond size options.** They are on `main` (`934cc55`). This change builds on them.

What the site does today:

- `src/lib/product-options.ts` lists four metals: 18ct Yellow Gold, 18ct Rose Gold, 18ct White Gold and Platinum. Every product card and every product page shows all four swatches, whatever the admin ticked under "Metal swatches". The first ticked metal is only the one the page opens on.
- Yellow and white gold cost the product price. Rose gold adds $59, platinum $182 (`metalSurcharge`).
- Checkout (`selectStorefrontProducts` in `src/lib/admin-repository.ts`) prices a product with diamond sizes on the server. Any other product takes the price the browser sends, if it is between the product's price and twice that, and otherwise the product's price.
- The collection page's Metal filter turns "Yellow Gold" into "18ct Yellow Gold" and matches it against the product's first metal.

## What to build

These points are decided. I built this change in a copy of the repo at `9d0489d`, ran a production build and drove it in headless Chrome. `9d0489d` is `fix/admin-auth-secrets`, one commit ahead of `main` at `6b02667`. The patch below applies to both. The numbers in this brief come from that build.

1. **Eleven metals**, written exactly like this: 10K Yellow Gold, 10K Rose Gold, 10K White Gold, 14K Yellow Gold, 14K Rose Gold, 14K White Gold, 18K Yellow Gold, 18K Rose Gold, 18K White Gold, Silver (925), Platinum (950). Silver and platinum have no tone.
2. **A "Metals" box in the admin product editor** replaces "Metal swatches". Each metal has a checkbox. A ticked metal shows a "Price difference USD" box: what it adds to the product price, a minus amount if it costs less, 0 for the same price. With two or more metals ticked, a select "The card and product page open on" picks the one the product opens on. The editor and the admin API run the same save rules (`metalError`):
   - at least one metal;
   - every ticked metal needs a price difference, and an empty box counts as missing, not as 0;
   - no metal may take the cheapest version of the piece to 0 or below. The cheapest version is the product price, or the lowest diamond size price while sizes are on.
3. **Older products keep exactly what they have today.** A record without `metalPrices` offers the four original metals (18K yellow, rose and white gold, Platinum (950)) at $0, +$59, $0 and +$182, opening on its first saved metal. Nothing changes on the site until the admin saves a product's metals. The editor shows such a product with those four ticked at those amounts, so saving it unchanged keeps the site the same. There is no migration and no seed change.
4. **Product page.** A "Metal — 18K Gold" label over one button per purity the product comes in, in the order 10K, 14K, 18K, Silver (925), Platinum (950). Then, for gold only, a "Metal tone — Rose Gold" label over one round swatch per tone that purity comes in. Silver and platinum have no tone row. Choosing another purity keeps the tone if that purity has it, otherwise the gold tone last chosen, otherwise the first. So 14K White, then Platinum, then 14K again comes back as White.
5. **Product card.** One swatch per colour the product comes in, in the order yellow, rose and white gold, silver, platinum. A gold colour offered in several purities stands for the purity the product opens on, if it comes in it, and otherwise for the lowest purity. The price and the `?metal=` link follow the swatch, as today. An older product therefore keeps today's four swatches.
6. **One price function.** `productPrice` gives the size price, or for a product without sizes the product price plus $813 at 2.00ct, then adds the metal's difference. The card, the page and checkout all call it.
7. **The server prices every line.** For every product, checkout and discount quotes price the line from its metal and carat with `productPrice`. The browser's price is ignored. A metal or carat the product does not offer is refused with the diamond-size message.
8. **Old names still read.** "18ct Yellow Gold", "18ct Rose Gold", "18ct White Gold" and "Platinum" read as the new names in saved products, the seed, old `?metal=` links and old bag lines.
9. **Two CSS fixes the new swatches need.** A swatch keeps its "chosen" ring after a mouse click. A card with five swatches keeps them on one row on the two-column phone grid.

Why the server must price every line: with the old rule, a 10K line that costs less than the product price would have been charged the full product price. In the prototype an older product's legitimate orders were charged the same amounts as before. 2.00ct in 18K Yellow Gold on Aaria Bezel Light is still $2,712.

### How it looks

Measured on `/products/aaria-cathedral-oval` (1.70ct, $3,999, first metal 18ct Rose Gold, diamond sizes on) with test differences: 10K −700, 14K −450, 18K yellow 0, 18K rose +59, 18K white 0, Silver (925) −1600, Platinum (950) +182.

- **Order of the blocks:** Metal, Metal tone (gold only), Diamond size (or the old Diamond buttons), Setting.
- **Labels.** "METAL — 18K GOLD" and "METAL TONE — ROSE GOLD" use the existing `.variant-block>span` style: 11px, weight 500, uppercase, 0.88px letter spacing. The value in each label is an `aria-live="polite"` span.
- **Purity buttons.** These are the existing `.variant-choice` pills from the Setting row: 12px text, white, 1px `rgb(231, 227, 218)` border, 9999px radius, 41.2px tall, and 44px at 767px and below. The chosen one is `.active` with `aria-pressed="true"`. They sit on one row at 1536, 1280, 900, 768 and 767. At 1024, 901, 480, 375 and 320 they take two rows. No button passes the info column or the viewport at any of those widths.
- **Tone swatches.** These are the existing product-page swatches: a 40px hit box and a 24px dot.
- **Prices on the page:** it opens at "from $4,058.00". 14K Gold costs $3,549.00, Platinum (950) $4,181.00, Silver (925) $2,399.00 and 10K Gold $3,299.00. 14K White at 2.00ct costs $4,350.00.
- **Spec line.** The Metal value is the short form: "18K Rose", "14K White", "Silver" or "Platinum". It stays on one line at every width from 320 to 1536. The full names wrapped onto two lines from 901 to 1179px. "The Details", the bag, orders and invoices keep the full name ("14K White Gold", "Platinum (950)").
- **Cards.** Swatches are 28px hit boxes with a 20px dot, as today. A card with five swatches uses 24px boxes with an 18px dot between 360 and 480px. Five 28px boxes wrapped onto a second row at 390, 375 and 360, and made that grid row 30px taller. With the rule, the row stays on one line at every width from 320 to 1536, and cards in a row keep the same height. Four-swatch cards do not change.
- **Admin.** The "Metals *" fieldset is under the product details: help text, then a grid with one column below `sm` and three from `sm`. That gives rows of 10K, 14K and 18K, then Silver (925) and Platinum (950). A ticked cell has the green border and background (`border-[#236339] bg-[#eef5ef]`) and its "Price difference USD" box. Below the grid are the "The card and product page open on" select and a red error line. While the error shows, Save draft and Publish are disabled and the footer status shows the same message.

## Traps

I hit each of these. The code below already handles them.

1. **The old 1×–2× checkout rule overcharges cheaper metals.** Do not widen it. Price every line with `productPrice` on the server.
2. **`legacyMetalNames` must be a `Map`.** As a plain object, `parseMetal("constructor")`, `"toString"` and `"__proto__"` return inherited values, which come from a query string.
3. **`ProductCard` keeps its metal in state.** The admin's card preview did not follow "The card and product page open on" until the card got `key={preview.metal}`.
4. **`globals.css` has `:focus:not(:focus-visible) { outline: none; }`.** The chosen swatch's ring is an outline, so after a mouse click nothing showed which tone was chosen until focus moved on. This happens on the live site today too, on cards and on the product page. The fix is one rule with higher specificity.
5. **Five 28px swatches do not fit a two-column phone card narrower than about 400px.** Four do. The rule is scoped to five swatches (`:has(> :nth-child(5))`) and to 360–480px, the two-column phone grid. Below 360px the grid has one column.
6. **The full metal name wraps in the five-column spec line** from 901 to 1179px. Show the short form there.
7. **`Number("")` is 0.** An empty price box must be left out of `metalPrices`, so it fails as missing.
8. **Keep `src/lib/product-options.ts` free of runtime imports.** `tests/domain.test.mjs` imports it directly. Node strips the types but does not resolve the `@/` alias, and the type-only import that is there now is fine.
9. **The diamond-size tests call `productPrice` and `metalSurcharge` with the old names** ("18ct Yellow Gold", "Platinum"). Both functions take a `string` and read old names, so those tests pass unchanged. One diamond-size assertion looked for the removed `sizedPrice` line, and section 11 updates it.
10. **React separates text nodes with `<!-- -->` in server HTML.** "Rose<!-- --> Gold" and "from <!-- -->$4,058.00" are examples. Strip it before matching page HTML.

## The change

Thirteen files edited, none new.

| File | Change |
| --- | --- |
| `src/lib/product-options.ts` | The eleven metals, old-name reading, `metalChoices`, `metalError`, `cardMetalOptions`, `caratChoices`, `productPrice` with the metal's difference. |
| `src/data/products.ts` | The `Metal` type, `metals` on `Product`, the static blueprints renamed. |
| `src/shared/admin-types.ts` | `metalPrices` on `AdminProduct`. |
| `src/lib/admin-repository.ts` | Server pricing for every line, `metals` on `StorefrontProduct`. |
| `src/app/api/admin/[resource]/route.ts` | Runs `metalError` on products. |
| `src/components/admin/connected-product-editor.tsx` | The Metals box. |
| `src/components/commerce/metal-swatches.tsx` | Takes the options to show. |
| `src/components/commerce/product-card.tsx` | One swatch per colour. |
| `src/components/commerce/product-detail.tsx` | Purity buttons, tone swatches, short spec value. |
| `src/app/collections/[slug]/collection-client.tsx` | The Metal filter matches the new names. |
| `src/app/globals.css` | `.swatch-silver`. |
| `src/app/storefront.css` | The ring after a click, five card swatches on phones. |
| `tests/domain.test.mjs` | Five new tests, one updated assertion. |

The same change is on this machine as a patch, with the thirteen finished files next to it:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\metal\reference\metal-purity-tone.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\metal\reference\files\
```

If the patch is there and `git apply --check <patch>` passes, apply it and read the diff against the sections below. I checked that it applies to `6b02667` (`main`) and to `9d0489d`. If the check fails only on `tests/domain.test.mjs` or on `collection-client.tsx`, another change touched them first. In that case run `git apply --exclude=tests/domain.test.mjs "--exclude=src/app/collections/[[]slug]/collection-client.tsx" <patch>` and make sections 10 and 11 by hand. If it fails anywhere else, or the patch is gone, make every edit by hand. The sections below are the same change. Do not copy the finished files over the repo's files: other work may have changed them since.

Line endings: on this machine `git apply` writes every file it touches with CRLF. In the working tree, nine of these files are LF: everything in the table except `globals.css`, `storefront.css` and `admin-repository.ts`, which are CRLF, and `product-card.tsx`, which is mixed. Run `git ls-files --eol` on them before you start. Afterwards, restore LF on the nine with `sed -i 's/\r$//' <file>`. The commit is unaffected either way, because the index stores LF.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The nine points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/product-options.ts`

Replace the four-entry `metalOptions` at the top with:

```ts
export type MetalPurity = "10K" | "14K" | "18K" | "Silver" | "Platinum";
export type MetalTone = "Yellow" | "Rose" | "White";
export type MetalOption = { name: Metal; purity: MetalPurity; tone?: MetalTone; swatch: string };

// Every metal a product can be offered in, in the order the product page, the product card and the admin
// list them. The admin ticks the ones each product comes in (src/components/admin/connected-product-editor.tsx).
export const metalOptions: ReadonlyArray<MetalOption> = [
  { name: "10K Yellow Gold", purity: "10K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "10K Rose Gold", purity: "10K", tone: "Rose", swatch: "swatch-rose" },
  { name: "10K White Gold", purity: "10K", tone: "White", swatch: "swatch-white" },
  { name: "14K Yellow Gold", purity: "14K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "14K Rose Gold", purity: "14K", tone: "Rose", swatch: "swatch-rose" },
  { name: "14K White Gold", purity: "14K", tone: "White", swatch: "swatch-white" },
  { name: "18K Yellow Gold", purity: "18K", tone: "Yellow", swatch: "swatch-yellow" },
  { name: "18K Rose Gold", purity: "18K", tone: "Rose", swatch: "swatch-rose" },
  { name: "18K White Gold", purity: "18K", tone: "White", swatch: "swatch-white" },
  { name: "Silver (925)", purity: "Silver", swatch: "swatch-silver" },
  { name: "Platinum (950)", purity: "Platinum", swatch: "swatch-platinum" },
];

// The purity buttons on the product page. Silver and platinum have no tone.
export const purityLabels: Record<MetalPurity, string> = { "10K": "10K Gold", "14K": "14K Gold", "18K": "18K Gold", Silver: "Silver (925)", Platinum: "Platinum (950)" };

// The names used before 10K, 14K and silver were added. Older product records, the seed and old
// ?metal= links still carry them.
const legacyMetalNames = new Map<string, Metal>([["18ct Yellow Gold", "18K Yellow Gold"], ["18ct Rose Gold", "18K Rose Gold"], ["18ct White Gold", "18K White Gold"], ["Platinum", "Platinum (950)"]]);

// The four metals every product was offered in before the admin set a price for each metal. A product
// saved without metal prices still offers these four.
export const legacyMetals: readonly Metal[] = ["18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"];
```

Replace the body of `parseMetal` and add `metalOption` after it:

```ts
export function parseMetal(value: string | string[] | undefined): Metal | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (typeof candidate !== "string") return undefined;
  return metalOptions.find(option => option.name === candidate)?.name ?? legacyMetalNames.get(candidate);
}

export const metalOption = (name: Metal): MetalOption => metalOptions.find(option => option.name === name)!;
```

Replace `metalSurcharge` and `productPrice`, keeping the comment line above `metalSurcharge`. `cartLineKey` and `productHref` stay as they are.

```ts
// USD is canonical; adjustments preserve the approximate value of the former AUD configurator increments.
// It is the price difference of a product saved before the admin set one for each metal.
export function metalSurcharge(metal: string): number {
  const name = parseMetal(metal);
  return name === "Platinum (950)" ? 182 : name === "18K Rose Gold" ? 59 : 0;
}

// What each metal adds to the product price in USD, negative when it costs less. Saved on the product.
export type MetalPrices = Partial<Record<Metal, number>>;
export type MetalChoice = { name: Metal; usdAdjustment: number };

export const isMetalAdjustment = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1_000_000;

// The metals a product is offered in. The first is the one its card and page open on.
export function metalChoices(product: { metal: readonly string[]; metalPrices?: MetalPrices }): MetalChoice[] {
  const choices: MetalChoice[] = [];
  if (product.metalPrices) {
    for (const value of product.metal) {
      const name = parseMetal(value);
      const usdAdjustment = name ? product.metalPrices[name] : undefined;
      if (name && isMetalAdjustment(usdAdjustment) && !choices.some(choice => choice.name === name)) choices.push({ name, usdAdjustment });
    }
  }
  if (choices.length) return choices;
  // Saved before metal prices: the four metals the site has always offered, opening on the first saved one.
  const first = parseMetal(product.metal[0]);
  const opening = first && legacyMetals.includes(first) ? first : legacyMetals[0];
  return [opening, ...legacyMetals.filter(name => name !== opening)].map(name => ({ name, usdAdjustment: metalSurcharge(name) }));
}

const missingMetalPrice = (name: Metal) => `Enter a price difference for ${name}. Use 0 if it costs the same as the product price.`;

// Why a product's metals cannot be saved, or null when they can. The admin editor and the admin API
// (src/app/api/admin/[resource]/route.ts) both call it, so the rules live in one place.
export function metalError(value: { metal?: unknown; metalPrices?: unknown; priceUsd?: unknown; diamondSizeOptions?: unknown; diamondSizePrices?: unknown }): string | null {
  const { metal: list, metalPrices: prices } = value;
  if (!Array.isArray(list) || !list.length) return "Choose at least one metal.";
  const names: Metal[] = [];
  for (const item of list) {
    const name = typeof item === "string" ? parseMetal(item) : undefined;
    if (!name) return `${String(item)} is not one of the metals.`;
    if (names.includes(name)) return `${name} is listed twice.`;
    names.push(name);
  }
  // An older record without prices offers the four metals it always has. Any other metal needs a price.
  if (prices === undefined) {
    const unpriced = names.find(name => !legacyMetals.includes(name));
    return unpriced ? missingMetalPrice(unpriced) : null;
  }
  if (!prices || typeof prices !== "object" || Array.isArray(prices)) return "Metal prices must be a list of metals and amounts.";
  const extra = Object.keys(prices).find(name => !(names as string[]).includes(name));
  if (extra !== undefined) return `${extra} has a price but is not one of the metals this piece is offered in.`;
  // No metal may take the cheapest version of the piece (its price, or its lowest diamond size price) to 0 or below.
  const sizePrices = value.diamondSizeOptions === true && value.diamondSizePrices && typeof value.diamondSizePrices === "object" ? Object.values(value.diamondSizePrices).filter((price): price is number => typeof price === "number" && price > 0) : [];
  const lowest = typeof value.priceUsd === "number" && value.priceUsd > 0 ? Math.min(value.priceUsd, ...sizePrices) : undefined;
  for (const name of names) {
    const amount = (prices as Record<string, unknown>)[name];
    if (!isMetalAdjustment(amount)) return missingMetalPrice(name);
    if (lowest !== undefined && lowest + amount <= 0) return `${name} takes off more than the piece costs. Its price difference must be above -${lowest}.`;
  }
  return null;
}

// The product card shows one swatch per colour: yellow, rose and white gold, silver, platinum. A gold colour
// offered in several purities stands for the purity the product opens on, when it comes in that purity.
const cardSwatchOrder = ["swatch-yellow", "swatch-rose", "swatch-white", "swatch-silver", "swatch-platinum"];
export function cardMetalOptions(metals: readonly MetalChoice[]): MetalOption[] {
  const offered = metalOptions.filter(option => metals.some(choice => choice.name === option.name));
  const opening = metals[0] ? metalOption(metals[0].name) : undefined;
  return cardSwatchOrder.flatMap(swatch => {
    const colour = offered.filter(option => option.swatch === swatch);
    const pick = colour.find(option => option.purity === opening?.purity) ?? colour[0];
    return pick ? [pick] : [];
  });
}

// The diamond carats a product page offers: the admin's diamond sizes, or the old buttons.
export function caratChoices(product: Pick<Product, "carat" | "diamondSizes">): string[] {
  return product.diamondSizes ? product.diamondSizes.map(size => size.carat) : [...new Set([product.carat, "1.50ct", "2.00ct"])];
}

// The price of a piece in a metal and a diamond carat. The product card, the product page and checkout
// (selectStorefrontProducts in src/lib/admin-repository.ts) all call it. A product with diamond sizes charges
// the admin's price for the chosen size. Any other product keeps the old configurator rule, where only 2.00ct
// adds to the price. The metal's price difference comes on top.
export function productPrice(product: Pick<Product, "usdPrice" | "diamondSizes"> & Partial<Pick<Product, "metals">>, metal: string, carat: string): number {
  const base = product.diamondSizes
    ? product.diamondSizes.find(size => size.carat === carat)?.usdPrice ?? product.usdPrice
    : product.usdPrice + (carat === "2.00ct" ? 813 : 0);
  const name = parseMetal(metal);
  return base + (product.metals?.find(choice => choice.name === name)?.usdAdjustment ?? metalSurcharge(metal));
}
```

### 2. `src/data/products.ts`

Under the `DiamondSizeChoice` import:

```ts
import { metalChoices, type MetalChoice } from "@/lib/product-options";
```

Replace the `Metal` type:

```ts
// The metals listed in metalOptions (src/lib/product-options.ts), which also reads the older "18ct …" names.
export type Metal =
  | "10K Yellow Gold" | "10K Rose Gold" | "10K White Gold"
  | "14K Yellow Gold" | "14K Rose Gold" | "14K White Gold"
  | "18K Yellow Gold" | "18K Rose Gold" | "18K White Gold"
  | "Silver (925)" | "Platinum (950)";
```

In `Product`, replace `metal: Metal;` with:

```ts
  // The metal the card and page open on, and every metal the product is offered in (that one first).
  metal: Metal;
  metals: MetalChoice[];
```

The static `blueprints` list is not used at runtime, but it must typecheck. In its 24 rows, rename `metal: "18ct …"` to `metal: "18K …"` and `metal: "Platinum"` to `metal: "Platinum (950)"`. In the `products` map, under `jewelryType: inferJewelryType(product.name),`, add:

```ts
  metals: metalChoices({ metal: [product.metal] }),
```

### 3. `src/shared/admin-types.ts`

Under the `DiamondSizePrices` import:

```ts
import type { MetalPrices } from "@/lib/product-options";
```

At the end of `AdminProduct`, after the diamond-size line:

```ts
  // metal lists the metals the product is offered in, the one it opens on first. metalPrices holds what each adds
  // to the price (src/lib/product-options.ts). Older records have no metalPrices and offer the four original metals.
  metalPrices?: MetalPrices;
```

### 4. `src/lib/admin-repository.ts`

The file is CRLF in the working tree. Keep it CRLF.

The `product-options` import becomes two lines:

```ts
import { caratChoices, metalChoices, parseMetal, productPrice, type MetalChoice } from "@/lib/product-options";
import type { Metal } from "@/data/products";
```

In `selectStorefrontProducts`, replace everything from the `variant` line to the end of the `items.map` callback with:

```ts
    // Every line is priced here, from the metal and the carat the product offers, never from the browser's price.
    const offer = toStorefrontProduct(product);
    const metal = parseMetal(item.metal ?? offer.metal);
    const carat = item.carat ?? product.carat;
    if (!metal || !offer.metals.some(choice => choice.name === metal) || !caratChoices(offer).includes(carat)) throw new Error(`The size or metal chosen for ${product.name} is no longer available. Remove it from your bag and choose it again.`);
    const variant = [carat, metal, item.setting ?? product.setting].filter(Boolean).join(" · ");
    return { product, quantity, price: productPrice(offer, metal, carat), variant };
  });
```

Delete the `sizedPrice` function. The stock check after the map stays.

In `StorefrontProduct`, replace the `metal: "Platinum" | …` line with `metal: Metal; metals: MetalChoice[];`. In `toStorefrontProduct`, add `const metals = metalChoices(product);` just before `return {`. In the returned object, replace the `metal:` line with:

```ts
    metal: metals[0].name,
    metals,
```

`quoteStorefrontDiscount` already goes through `selectStorefrontProducts`.

### 5. `src/app/api/admin/[resource]/route.ts`

Under the `diamondSizeError` import:

```ts
import { metalError } from "@/lib/product-options";
```

In `mutationError`, after the `sizeError` lines:

```ts
    const metalsError = metalError(value);
    if (metalsError) return metalsError;
```

### 6. `src/components/admin/connected-product-editor.tsx`

Under the `diamond-sizes` import:

```tsx
import { metalChoices, metalError, metalOptions, type MetalChoice, type MetalPrices } from "@/lib/product-options";
import type { Metal } from "@/data/products";
```

Under `const placeholder = …`:

```tsx
// The metal the product opens on first, then the others in the order of metalOptions.
const orderMetals = (first: Metal, metals: Metal[]) => [first, ...metalOptions.map((option) => option.name).filter((name) => name !== first && metals.includes(name))];
const startingMetals = (initial?: AdminProduct): MetalChoice[] => initial ? metalChoices(initial) : [{ name: "18K Yellow Gold", usdAdjustment: 0 }];
```

Replace `const [metal, setMetal] = useState(initial?.metal ?? ["18ct Yellow Gold"]);` with:

```tsx
  // An older product (no metalPrices) opens with the four metals the storefront already offers, at their usual differences.
  const [metal, setMetal] = useState<Metal[]>(() => startingMetals(initial).map((choice) => choice.name));
  const [metalAmounts, setMetalAmounts] = useState(() => Object.fromEntries(startingMetals(initial).map((choice) => [choice.name, String(choice.usdAdjustment)])) as Partial<Record<Metal, string>>);
```

Replace `const valid = detailsValid && !sizeError;` with:

```tsx
  // Only the ticked metals are sent. An empty box is missing, not 0.
  const metalPrices: MetalPrices = Object.fromEntries(metal.flatMap((name) => metalAmounts[name]?.trim() ? [[name, Number(metalAmounts[name])]] : []));
  const metalsError = metalError({ metal, metalPrices, priceUsd: Number(priceUsd), diamondSizeOptions: sizesOn, diamondSizePrices });
  const optionError = sizeError ?? metalsError;
  const valid = detailsValid && !optionError;
```

In the `preview` object, replace the `metal:` line with the two lines below, and add `metalAmounts` to the `useMemo` dependency list after `metal`:

```tsx
    metal: metal[0] ?? "18K Yellow Gold",
    metals: metal.map((name) => ({ name, usdAdjustment: Number(metalAmounts[name]) || 0 })),
```

In `save`, `detailsValid && sizeError ? sizeError :` becomes `detailsValid && optionError ? optionError :`. Do the same in the footer status line. In the saved `value`, after `diamondSizePrices` (add the comma):

```tsx
        diamondSizePrices,
        metalPrices
```

The card preview gets a key, so it follows the opening metal:

```tsx
        {view === "card" ? <ProductCard key={preview.metal} product={preview} /> : <div className="overflow-hidden rounded-md bg-white">
```

Replace the whole "Metal swatches *" fieldset with:

```tsx
          <fieldset className="mt-4">
            <legend className="text-xs font-medium">Metals *</legend>
            <p className="mt-1 text-[11px] text-[#737373]">Tick every metal this piece is made in. For each one, enter what it adds to the product price in USD, or a minus amount if it costs less. Use 0 for the same price. Diamond size prices get the same difference.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">{metalOptions.map((option) => { const on = metal.includes(option.name); return <div key={option.name} className={`rounded-md border p-3 ${on ? "border-[#236339] bg-[#eef5ef]" : "border-[#d4d0cc]"}`}>
              <label className="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={on} onChange={() => setMetal((current) => on ? current.filter((name) => name !== option.name) : current.length ? orderMetals(current[0], [...current, option.name]) : [option.name])} /> {option.name}</label>
              {on ? <label className="mt-2 block text-[11px] text-[#737373]">Price difference USD<input type="number" step="0.01" value={metalAmounts[option.name] ?? ""} onChange={(event) => setMetalAmounts((current) => ({ ...current, [option.name]: event.target.value }))} className={fieldClass} /></label> : null}
            </div>; })}</div>
            {metal.length > 1 ? <label className="mt-3 block text-xs font-medium">The card and product page open on<select value={metal[0]} onChange={(event) => setMetal((current) => orderMetals(event.target.value as Metal, current))} className={fieldClass}>{metalOptions.filter((option) => metal.includes(option.name)).map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}</select></label> : null}
            {metalsError ? <p className="mt-3 text-xs text-red-700">{metalsError}</p> : null}
          </fieldset>
```

In the diamond-size help text, replace "Platinum and rose gold add the same surcharge as they do to the product price." with "The metal&apos;s price difference under Metals is added on top." The generic `toggle` helper stays, because the badges use it.

### 7. `src/components/commerce/metal-swatches.tsx`

The component takes the options to show:

```tsx
import type { Metal } from "@/data/products";
import type { MetalOption } from "@/lib/product-options";

// Round colour swatches. The product card passes one per colour (cardMetalOptions), the product page the
// tones of the chosen gold purity.
export function MetalSwatches({ options, value, onChange, label }: { options: readonly MetalOption[]; value: Metal; onChange: (metal: Metal) => void; label: string }) {
  return <div className="metal-swatches" role="group" aria-label={label}>
    {options.map(option => <button
```

The rest of the button is unchanged.

### 8. `src/components/commerce/product-card.tsx`

Import `cardMetalOptions` with `productHref` and `productPrice`. The swatch line becomes:

```tsx
      <MetalSwatches options={cardMetalOptions(product.metals)} value={metal} onChange={setMetal} label={`Choose metal for ${product.name}`}/>
```

### 9. `src/components/commerce/product-detail.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing.

- The `product-options` import becomes `import { caratChoices, metalOption, metalOptions, productPrice, purityLabels, type MetalPurity } from "@/lib/product-options";`.
- The metal state, with the tone state under it:

```tsx
  const [metal, setMetal] = useState<Metal>(initialMetal && product.metals.some(choice => choice.name === initialMetal) ? initialMetal : product.metal);
  // The gold tone last chosen, kept while silver or platinum is selected.
  const [tone, setTone] = useState(() => metalOption(metal).tone ?? "Yellow");
```

- Under `const adjusted = productPrice(product, metal, carat);`:

```tsx
  // Purity buttons, and tone swatches for gold, from the metals this product is offered in.
  const offered = metalOptions.filter(option => product.metals.some(choice => choice.name === option.name));
  const current = metalOption(metal);
  const purities = [...new Set(offered.map(option => option.purity))];
  const tones = offered.filter(option => option.tone && option.purity === current.purity);
  const chooseMetal = (name: Metal) => { setMetal(name); const chosen = metalOption(name).tone; if (chosen) setTone(chosen); };
  const choosePurity = (purity: MetalPurity) => { const same = offered.filter(option => option.purity === purity); chooseMetal((same.find(option => option.tone === tone) ?? same[0]).name); };
```

- In the spec line, `<strong>{metal.replace("18ct ", "")}</strong>` becomes `<strong>{current.tone ? `${current.purity} ${current.tone}` : current.purity}</strong>`.
- The Metal line becomes two lines:

```tsx
        <div className="variant-block"><span>Metal — <span aria-live="polite">{purityLabels[current.purity]}</span></span><div className="variant-choices" role="group" aria-label="Choose metal">{purities.map(purity => <button type="button" className={`variant-choice ${current.purity === purity ? "active" : ""}`} aria-pressed={current.purity === purity} onClick={() => choosePurity(purity)} key={purity}>{purityLabels[purity]}</button>)}</div></div>
        {tones.length ? <div className="variant-block"><span>Metal tone — <span aria-live="polite">{current.tone} Gold</span></span><MetalSwatches options={tones} value={metal} onChange={chooseMetal} label="Choose metal tone"/></div> : null}
```

- In the old Diamond buttons (products without sizes), `[...new Set([product.carat, "1.50ct", "2.00ct"])]` becomes `caratChoices(product)`, so the page and the server offer the same carats. Nothing else on that line changes.

"The Details" table (`<b>{metal}</b>`) and "Add to cart" already use `metal` and show the full name.

### 10. `src/app/collections/[slug]/collection-client.tsx`

In the `filtered` memo, the match drops the `18ct` rewrite:

```tsx
`${product.metal} ${product.carat} ${product.shape} ${product.setting} ${product.clarity}`.includes(filter)
```

The rest of that line stays. Before, it ended with `.includes(filter.replace("Yellow Gold", "18ct Yellow Gold").replace("Rose Gold", "18ct Rose Gold").replace("White Gold", "18ct White Gold"))`. "Yellow Gold" now matches 10K, 14K and 18K Yellow Gold, and "Platinum" matches "Platinum (950)".

### 11. CSS and tests

`src/app/globals.css` (CRLF), after `.swatch-white`:

```css
.swatch-silver { background-color: #BFC3C8; }
```

`src/app/storefront.css` (CRLF, touch nothing else), after the rule that sets `outline-offset: calc(2px - var(--swatch-pad));` for `.product-card .metal-swatch.active` and its siblings, with one blank line before and after:

```css
/* The `:focus:not(:focus-visible) { outline: none }` reset in globals.css also
   removed the chosen swatch's ring after a mouse click, so nothing showed which
   metal or tone was chosen until focus moved on. */
.metal-swatch.active:focus:not(:focus-visible) {
  outline: 1.5px solid var(--cullen-charcoal);
}

/* A card can show five swatches (yellow, rose and white gold, silver, platinum).
   On the two-up phone grid five 28px boxes do not fit a card narrower than about
   400px, and the fifth wraps onto a second row. */
@media (min-width: 360px) and (max-width: 480px) {
  .product-card .metal-swatches:has(> :nth-child(5)) {
    --swatch-box: 24px; /* 18px dot */
    --swatch-pad: 3px;
  }
}
```

`tests/domain.test.mjs`. The `product-options` import becomes:

```js
import { cardMetalOptions, caratChoices, cartLineKey, diamondShapes, metalChoices, metalError, metalOptions, metalSurcharge, parseMetal, parseShape, productHref, productPrice, purityLabels } from "../src/lib/product-options.ts";
```

In "a sized product charges its size price plus the metal surcharge, everywhere it is priced", the assertion that matches `const sizes = diamondSizeChoices\(product\);…sizedPrice…` becomes:

```js
  assert.match(repository, /price: productPrice\(offer, metal, carat\)/, "checkout must price a sized product on the server");
```

Insert these five tests right after the test "metal swatches cannot be stretched by a global button min-height". The code around that test is the same on `main` and on `9d0489d`, unlike the end of the file. `read`, `repository` and `storefrontCss` are already defined at the top.

```js
test("metals are 10K, 14K and 18K gold in three tones, silver and platinum, and the old names still read", () => {
  assert.deepEqual(metalOptions.map(option => option.name), ["10K Yellow Gold", "10K Rose Gold", "10K White Gold", "14K Yellow Gold", "14K Rose Gold", "14K White Gold", "18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Silver (925)", "Platinum (950)"]);
  assert.deepEqual(Object.values(purityLabels), ["10K Gold", "14K Gold", "18K Gold", "Silver (925)", "Platinum (950)"]);
  assert.ok(metalOptions.every(option => (option.purity === "Silver" || option.purity === "Platinum") === !option.tone), "only gold has a tone");
  for (const [old, name] of [["18ct Yellow Gold", "18K Yellow Gold"], ["18ct Rose Gold", "18K Rose Gold"], ["18ct White Gold", "18K White Gold"], ["Platinum", "Platinum (950)"]]) {
    assert.equal(parseMetal(old), name, `an old ${old} record or link still opens ${name}`);
  }
  for (const value of ["18k rose gold", "Silver", "925 Silver", "constructor", "__proto__", "toString", ""]) assert.equal(parseMetal(value), undefined, value);
  assert.equal(metalSurcharge("Platinum (950)"), 182);
  assert.equal(metalSurcharge("18K Rose Gold"), 59);
  assert.equal(metalSurcharge("14K Rose Gold"), 0);
});

test("a product offers the metals the admin ticked at the admin's price differences, and older records keep the four original metals", () => {
  assert.deepEqual(metalChoices({ metal: ["Platinum"] }), [
    { name: "Platinum (950)", usdAdjustment: 182 }, { name: "18K Yellow Gold", usdAdjustment: 0 }, { name: "18K Rose Gold", usdAdjustment: 59 }, { name: "18K White Gold", usdAdjustment: 0 },
  ], "an older record opens on its first saved metal and still offers all four, at today's prices");
  assert.equal(metalChoices({ metal: ["18ct Rose Gold", "18ct White Gold"] })[0].name, "18K Rose Gold");
  assert.equal(metalChoices({ metal: [] })[0].name, "18K Yellow Gold");
  const saved = metalChoices({ metal: ["14K White Gold", "10K Yellow Gold", "Platinum (950)", "14K White Gold"], metalPrices: { "14K White Gold": -300, "10K Yellow Gold": -650, "Platinum (950)": 400 } });
  assert.deepEqual(saved, [{ name: "14K White Gold", usdAdjustment: -300 }, { name: "10K Yellow Gold", usdAdjustment: -650 }, { name: "Platinum (950)", usdAdjustment: 400 }]);
  assert.deepEqual(metalChoices({ metal: ["14K White Gold", "Silver (925)"], metalPrices: { "14K White Gold": 0 } }).map(choice => choice.name), ["14K White Gold"], "a metal without a price is not offered");
  const product = { usdPrice: 2000, metals: saved };
  assert.equal(productPrice(product, "14K White Gold", "1.00ct"), 1700);
  assert.equal(productPrice(product, "10K Yellow Gold", "2.00ct"), 2163, "the old 2.00ct step still applies to a product without diamond sizes");
  assert.equal(productPrice({ ...product, diamondSizes: [{ carat: "1.00ct", usdPrice: 2000 }, { carat: "2.00ct", usdPrice: 4800 }] }, "Platinum (950)", "2.00ct"), 5200, "a size price gets the metal's difference");
  assert.deepEqual(caratChoices({ carat: "1.20ct" }), ["1.20ct", "1.50ct", "2.00ct"]);
  assert.deepEqual(caratChoices({ carat: "1.50ct" }), ["1.50ct", "2.00ct"]);
  assert.deepEqual(caratChoices({ carat: "1.70ct", diamondSizes: [{ carat: "0.50ct", usdPrice: 1 }, { carat: "1.70ct", usdPrice: 2 }] }), ["0.50ct", "1.70ct"]);
});

test("the admin cannot save metal settings that would offer a metal without a price", () => {
  const valid = { priceUsd: 2000, metal: ["18K Yellow Gold", "14K Yellow Gold", "Platinum (950)"], metalPrices: { "18K Yellow Gold": 0, "14K Yellow Gold": -400, "Platinum (950)": 182 } };
  assert.equal(metalError(valid), null);
  assert.equal(metalError({ priceUsd: 2000, metal: ["18ct Yellow Gold", "Platinum"] }), null, "older records without prices still save");
  for (const [change, message] of [
    [{ metal: [] }, /Choose at least one metal/],
    [{ metal: "18K Yellow Gold" }, /Choose at least one metal/],
    [{ metal: ["18K Yellow Gold", "Gold"] }, /Gold is not one of the metals/],
    [{ metal: ["18K Yellow Gold", "18ct Yellow Gold"] }, /18K Yellow Gold is listed twice/],
    [{ metalPrices: undefined }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: [] }, /list of metals and amounts/],
    [{ metalPrices: { ...valid.metalPrices, "Silver (925)": -900 } }, /Silver \(925\) has a price but is not one of the metals/],
    [{ metalPrices: { "18K Yellow Gold": 0, "Platinum (950)": 182 } }, /Enter a price difference for 14K Yellow Gold\. Use 0/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": "-400" } }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": Number.NaN } }, /Enter a price difference for 14K Yellow Gold/],
    [{ metalPrices: { ...valid.metalPrices, "Platinum (950)": 2_000_000 } }, /Enter a price difference for Platinum \(950\)/],
    [{ metalPrices: { ...valid.metalPrices, "14K Yellow Gold": -2000 } }, /14K Yellow Gold takes off more than the piece costs\. Its price difference must be above -2000/],
    [{ diamondSizeOptions: true, diamondSizePrices: { "0.50ct": 300 } }, /14K Yellow Gold takes off more than the piece costs\. Its price difference must be above -300/],
  ]) {
    assert.match(metalError({ ...valid, ...change }) ?? "", message, JSON.stringify(change));
  }
  assert.equal(metalError({ ...valid, diamondSizeOptions: false, diamondSizePrices: { "0.50ct": 300 } }), null, "size prices count only while sizes are on");
  assert.match(read("src/app/api/admin/[resource]/route.ts"), /const metalsError = metalError\(value\);\s*if \(metalsError\) return metalsError;/, "the admin API must run the same check as the editor");
});

test("the product card shows one swatch per colour, and checkout prices every line on the server", () => {
  const card = names => cardMetalOptions(names.map(name => ({ name, usdAdjustment: 0 }))).map(option => option.name);
  assert.deepEqual(card(["Platinum (950)", "18K Yellow Gold", "18K Rose Gold", "18K White Gold"]), ["18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"], "an older product keeps today's four swatches");
  assert.deepEqual(card(["14K Rose Gold", "10K Yellow Gold", "10K Rose Gold", "14K Yellow Gold", "18K White Gold", "Silver (925)"]), ["14K Yellow Gold", "14K Rose Gold", "18K White Gold", "Silver (925)"], "a colour stands for the opening purity where the product comes in it");
  assert.match(repository, /const offer = toStorefrontProduct\(product\);/);
  assert.match(repository, /price: productPrice\(offer, metal, carat\)/, "checkout must price every line with the function the page uses");
  assert.doesNotMatch(repository, /requestedPrice/, "the browser's price must not be trusted");
  assert.match(repository, /!offer\.metals\.some\(choice => choice\.name === metal\) \|\| !caratChoices\(offer\)\.includes\(carat\)/, "a metal or carat the product does not offer is refused");
  assert.doesNotMatch(read("src/app/collections/[slug]/collection-client.tsx"), /18ct/, "the collection metal filter must match the new names");
});

test("the chosen metal swatch keeps its ring after a mouse click", () => {
  // globals.css removes the outline of anything focused by the mouse, and the chosen swatch's ring is an outline.
  const rules = [...storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  assert.ok(rules.some(([, selectors, body]) => selectors.split(",").some(selector => /\.metal-swatch\.active:focus:not\(:focus-visible\)\s*$/.test(selector)) && /outline:\s*1\.5px solid/.test(body)), "storefront.css must put back the chosen swatch's outline that :focus:not(:focus-visible) removes");
});
```

The existing tests "metal selections survive card-to-product navigation and reject unknown query values" and "metal and diamond price changes preserve the USD configurator quote" must still pass unchanged.

## Leave these as they are

They look related and are not part of this task.

- **Stored data and the seed.** No migration, no seed change and no seed version bump. The seed and older records keep their "18ct …" names, and those names read as 18K.
- **Old orders and invoices.** They keep the "18ct …" text they were saved with. New orders get the new names.
- **The collection Metal filter's meaning.** It still matches only the metal a product opens on. Only the name matching changes.
- **Copy that mentions metals:** the header's "Shop by metal" links, the engagement collection description ("platinum or 18ct yellow, white or rose gold" in `src/data/collection-content.ts`) and `/ring-styles`. Mention the collection copy in your report.
- **Diamond sizes and the old Diamond buttons.** Their behaviour does not change, including the +$813 at 2.00ct on products without sizes. Only the carat list moves into `caratChoices`.
- **The Setting buttons.** The bag drops the chosen setting, so an order records the product's own setting. That is an old bug. Mention it.
- **Product structured data** (`jsonLdForPath` in `src/lib/seo.ts`). The offer stays the product's own price.
- **The admin's "Detail" preview.** It shows the base price, as today.
- **The admin product list, the bag and checkout pages, cart keys and the `?metal=` parameter.** They need no change.
- **No new dependency.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `6b02667` (`main`), `9d0489d` (`fix/admin-auth-secrets`) or a later commit, and a clean tree apart from this untracked brief. Other sessions commit in this checkout. If any of the thirteen files is already modified, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point:
   - `ls src/lib/diamond-sizes.ts` finds the file;
   - `grep -c '"18ct Yellow Gold"' src/lib/product-options.ts` prints 1;
   - `grep -c metalPrices src/shared/admin-types.ts` prints 0;
   - `grep -c 'requestedPrice <= product.priceUsd \* 2' src/lib/admin-repository.ts` prints 1.
3. Create `feat/metal-purity-tone` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Because the repo is in a OneDrive folder, the typecheck can take several minutes. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. I get a clean typecheck on both bases. `6b02667` has 38 tests, 35 passing; `9d0489d` has 39, 36 passing. Both have the same 3 failures: "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Those are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus five passing tests. I get 43 tests with 40 passing on `6b02667`, and 44 with 41 passing on `9d0489d`, with the same 3 failing on both. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it:

   | Change | Test that fails |
   | --- | --- |
   | `const metalsError = null;` in the admin route | "the admin cannot save metal settings…" |
   | `if (!metal)` instead of the offered-metal-and-carat check in `selectStorefrontProducts` | "the product card shows one swatch per colour…" |
   | `return base + metalSurcharge(metal);` in `productPrice` | "a product offers the metals the admin ticked…" |
   | Drop `?? legacyMetalNames.get(candidate)` from `parseMetal` | "metals are 10K…", "metal and diamond price changes…", "a sized product charges…" and two more |
   | `return [opening].map(` in `metalChoices` | "a product offers the metals the admin ticked…" |
   | `lowest + amount < 0` in `metalError` | "the admin cannot save metal settings…" |
   | `value.priceUsd` instead of `Math.min(value.priceUsd, ...sizePrices)` | "the admin cannot save metal settings…" |
   | `colour[0]` instead of the opening-purity pick in `cardMetalOptions` | "the product card shows one swatch per colour…" |
   | `.metal-swatch.active:focus-visible {` instead of `…:focus:not(:focus-visible) {` | "the chosen metal swatch keeps its ring…" |
   | Put the `18ct` `.replace(…)` chain back in `collection-client.tsx` | "the product card shows one swatch per colour…" |

2. **Server.** The checks below save products and place orders. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|3100|3101|3102) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Don't stop a server another session started. Pick a free port; I used 3102.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your thirteen changed files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p 3102`. A local `next start` still accepts the demo admin session key after `9d0489d`; only Vercel refuses it.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. The admin API needs an admin session cookie: `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`).

   Fixtures:
   - `aaria-cathedral-oval` (`prod-031`): Solitaire, 1.70ct, $3,999, `metal: ["18ct Rose Gold"]`, 7 in stock.
   - `aaria-bezel-light` (`prod-003`): 1.10ct, $1,899, `metal: ["18ct Rose Gold"]`, no sizes, no metal prices.

   Use the diamond-size test prices (0.50ct 2100, 0.75ct 2500, 1.00ct 2900, 1.50ct 3600, 2.00ct 4800, 2.50ct 6100, 3.00ct 7500, 3.50ct 9000, 4.00ct 10600, 4.50ct 12300, 5.00ct 14100). Use the metal differences listed under "How it looks", with 18K Rose Gold first. All of these exist only to test with. Do not put them in the real database or in the seed.

   - **Older product, unchanged.** `GET /products/aaria-bezel-light` has the purity buttons "18K Gold" (pressed) and "Platinum (950)", the tone swatches 18K Yellow, Rose (pressed) and White, and "from $1,958.00". The spec reads "18K Rose" and The Details read "18K Rose Gold".
     - `?metal=Platinum` opens Platinum (950) with no tone row, at $2,081.00.
     - `?metal=18ct+White+Gold` opens 18K White Gold at $1,899.00.
     - `?metal=14K+Yellow+Gold`, which this product doesn't offer, opens the default.
     - Its card on `/collections/engagement` (page 2) has 18K Yellow, Rose (pressed), White and Platinum (950), at $1,958.00, linking to `?metal=18K+Rose+Gold`.
   - **Refused metal settings.** `POST /api/admin/products` answers 400 with these errors, and nothing is saved:
     - `metal: []`: "Choose at least one metal."
     - `["18K Rose Gold", "Gold"]`: "Gold is not one of the metals."
     - `["18K Rose Gold", "18ct Rose Gold"]`: "18K Rose Gold is listed twice."
     - 14K Rose Gold added to a record without prices: "Enter a price difference for 14K Rose Gold. Use 0 if it costs the same as the product price."
     - a ticked metal with no price, or with `"-450"` as text: the same message for that metal.
     - Silver (925) priced but not ticked: "Silver (925) has a price but is not one of the metals this piece is offered in."
     - Silver (925) at −2100 with sizes on: "Silver (925) takes off more than the piece costs. Its price difference must be above -2100."
     - the same at −3999 with sizes off: "… must be above -3999."
   - **Saving.** All eleven metals with the test differences and the sizes save (200).
   - **Product page and card with all eleven metals.** `GET /products/aaria-cathedral-oval` has the purities 10K Gold, 14K Gold, 18K Gold (pressed), Silver (925) and Platinum (950). The tones are 18K Yellow, Rose (pressed) and White, at "from $4,058.00", and the spec reads "18K Rose".
     - `?metal=14K+White+Gold` opens 14K Gold and White at $3,549.00.
     - `?metal=Silver+%28925%29` has no tone row, at $2,399.00.
     - Its card (page 1) has 18K Yellow, 18K Rose (pressed), 18K White, Silver (925) and Platinum (950), at $4,058.00.
   - **Checkout.** `POST /api/checkout` with five lines of the product answers 201:

     | Line sent | Order line | Line total |
     | --- | --- | --- |
     | Platinum (950) 5.00ct, `usdPrice: 1` | `5.00ct · Platinum (950) · Solitaire` | 14282 |
     | 10K Yellow Gold 0.50ct ×2, `usdPrice: 999999` | `0.50ct · 10K Yellow Gold · Solitaire` | 2800 |
     | Silver (925), no carat, `usdPrice: 1` | `1.70ct · Silver (925) · Solitaire` | 2399 |
     | no metal, no carat | `1.70ct · 18K Rose Gold · Solitaire` | 4058 |
     | `metal: "18ct Rose Gold"` 2.00ct | `2.00ct · 18K Rose Gold · Solitaire` | 4859 |

     The stock goes from 7 to 1, and the first invoice line ends `5.00ct · Platinum (950) · Solitaire`.
   - **Refused checkout lines.** Each of these answers 400 with "The size or metal chosen for … is no longer available. Remove it from your bag and choose it again.":
     - metal "Gold";
     - metal "Silver";
     - carat 1.25ct;
     - 14K Yellow Gold on Aaria Bezel Light;
     - 3.00ct on Aaria Bezel Light.
   - **Older product without sizes at checkout.** Aaria Bezel Light is charged what its page shows: 2.00ct 18ct Yellow Gold with `usdPrice: 2712` gives 2712. 1.50ct Platinum with `usdPrice: 1` gives 2081; the old rule charged 1899 there. 1.10ct 18K White Gold gives 1899.
   - **Discount quote.** `POST /api/discounts/validate` with `GEMOIRE-10` and one 10K White Gold 1.70ct line with `usdPrice: 1` gives `amount: 330`.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse and key events. These cost me time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first.
   - Space and Enter need `text` in `Input.dispatchKeyEvent` (`" "` and `"\r"`), or they activate nothing.
   - A native select changes with ArrowDown and ArrowUp (`windowsVirtualKeyCode` 40 and 38) on the focused, closed select. A click opens a popup that headless Chrome does not draw.
   - A swatch under the mouse is scaled by `.metal-swatch:hover`, so its rect is off by a few pixels. Don't count rows from one hovered swatch.
   - Load each page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.

   **Product page**, `/products/aaria-cathedral-oval` at 1536×900, after the server checks:
   - It opens with "METAL — 18K GOLD", "METAL TONE — ROSE GOLD" and "from $4,058.00", the blocks in the order Metal, Metal tone, Diamond size, Setting.
   - Clicking "14K Gold" keeps Rose at $3,549.00. Clicking the 14K White swatch gives "Metal tone — White Gold". "Platinum (950)" hides the tone row at $4,181.00, and the spec reads "Platinum". "14K Gold" again comes back to White. "Silver (925)" gives $2,399.00.
   - After "18K Gold", focus "10K Gold" and press Space: 10K White Gold at $3,299.00. Focus "Platinum (950)" and press Tab: focus is on the swatch "10K Yellow Gold". Enter chooses it.
   - The chosen tone swatch has a solid outline both right after a mouse click and once focus moves on. Before the CSS fix it had none while focused.
   - Choose 14K Gold, then White, then 2.00ct with ArrowDown on the size select: $4,350.00. Add to cart, close the drawer, choose Platinum (950) and add again. The drawer has "2.00ct · 14K White Gold" $4,350.00 and "2.00ct · Platinum (950)" $4,982.00, subtotal $9,332.00.
   - At 1280, 1024, 901, 900, 768, 767, 480, 375 and 320 nothing passes the info column or the viewport. The purity buttons take one or two rows as listed under "How it looks", and the spec value stays on one line. `html` and `body` have `overflow-x: clip`, so compare element rects with the viewport, not only `scrollWidth`.
   - `/products/aaria-bezel-light` shows 18K Gold and Platinum (950), tones with Rose chosen, $1,958.00, and Platinum at $2,081.00. It still has its three Diamond buttons.
   - **Collection page.** On `/collections/engagement`, the Aaria Cathedral Oval card shows five swatches. Clicking Silver (925) gives $2,399.00 and a link ending `?metal=Silver+%28925%29`, and following the link opens the page on Silver (925).
   - **Card widths.** At 1024, 768, 480, 375 and 320 the five swatches sit on one row inside the card. They are 24px between 360 and 480, and 28px elsewhere. A four-swatch card on the same page stays at 28px.
   - No uncaught errors and no `console.error` on any of these pages.

   **Admin editor**, at 1536×1400, with the session cookie set for the origin:
   - **An older product.** Reset `aaria-compass-set` (Platinum, $4,449) to `metal: ["Platinum"]` without `metalPrices`, then open `/admin/products/aaria-compass-set`. Eleven cells in three columns, with 18K Yellow 0, 18K Rose 59, 18K White 0 and Platinum (950) 182 ticked. "The card and product page open on" reads Platinum (950), the footer reads "Ready to save", and the card preview shows $4,631.00 with four swatches.
   - **Errors.** Tick 14K White Gold: the red line and the footer read "Enter a price difference for 14K White Gold. Use 0 if it costs the same as the product price.", and Publish is disabled. Type −5000: "14K White Gold takes off more than the piece costs. Its price difference must be above -4449." Type −400: "Ready to save".
   - **Opening metal.** Press ArrowUp four times on the "open on" select to reach 14K White Gold. The card preview shows $4,049.00 with the 14K White swatch chosen.
   - **Publish.** The editor goes to `/admin/products`. The saved record has `metal: ["14K White Gold", "18K Yellow Gold", "18K Rose Gold", "18K White Gold", "Platinum (950)"]` and the five differences. `/products/aaria-compass-set` shows 14K Gold (pressed), 18K Gold and Platinum (950), with the one tone 14K White, at $4,049.00.
   - **Cheapest size.** `/admin/products/aaria-cathedral-oval` has all eleven metals ticked with the saved differences and opens on 18K Rose Gold. Silver at −2100: "Silver (925) takes off more than the piece costs. Its price difference must be above -2100."
   - **New product.** `/admin/products/new` starts with only 18K Yellow Gold at 0. Untick it: "Choose at least one metal." At 390 wide the grid has one column and nothing overflows.

5. **Screenshots to take and look at:**
   - the product info column at 1536 when the page opens, on 14K White, and on Platinum (950);
   - the same block at 1024, 768, 375 and 320;
   - the older product at 1536;
   - the card at 1536, 375 and 320;
   - the drawer with the two metals;
   - the admin Metals box for the older product, with the price error, after choosing the opening metal, and with all eleven ticked.

   The purity buttons should read as the same family as the Setting buttons. The tone row should look like today's swatch row, and the five card swatches should line up on one row.

My scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\metal\scripts\`:
- `api-checks.mjs`: step 3. It resets both fixtures first, so it can be run again.
- `probe.mjs`: the product page, bag, widths and card.
- `admin-probe.mjs`: the admin. It resets `aaria-compass-set` first.
- `card-widths.mjs` and `spec-widths.mjs`: the layout measurements.
- `mutate.mjs`: the table in step 1.

`probe.mjs`, `admin-probe.mjs`, `card-widths.mjs` and `spec-widths.mjs` import the driver `..\..\sub\cdp3.mjs`. Run `api-checks.mjs` first:

```
ORIGIN=http://localhost:3102 node api-checks.mjs
ORIGIN=http://localhost:3102 OUT=<an absolute folder> node probe.mjs
ORIGIN=http://localhost:3102 OUT=<an absolute folder> node admin-probe.mjs
ORIGIN=http://localhost:3102 OUT=<an absolute folder> node card-widths.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `..\reference\` (`api.log` ends with `"failures":0` after 34 passes, plus `probe.log`, `admin.log`, `cards.log`, `spec-widths.log`, `mutate.log` and the screenshots in `shots\`). Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script. Don't run `mutate.mjs` while a build of the same folder is running: it edits files and puts them back.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome;
- a real phone;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- a full checkout through the checkout form. I posted to `/api/checkout` directly. The form posts the bag's lines as they are.

## Commit

One commit with the thirteen files, by path, which leaves out whatever else is staged:

```
git commit -m "feat: offer 10K, 14K and 18K gold in three tones, silver and platinum on product pages" -- "src/app/api/admin/[resource]/route.ts" "src/app/collections/[slug]/collection-client.tsx" src/app/globals.css src/app/storefront.css src/components/admin/connected-product-editor.tsx src/components/commerce/metal-swatches.tsx src/components/commerce/product-card.tsx src/components/commerce/product-detail.tsx src/data/products.ts src/lib/admin-repository.ts src/lib/product-options.ts src/shared/admin-types.ts tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 13 files changed, 318 insertions and 78 deletions:

| File | Insertions | Deletions |
| --- | --- | --- |
| `product-options.ts` | 118 | 12 |
| `tests/domain.test.mjs` | 75 | 2 |
| `products.ts` | 34 | 25 |
| the editor | 30 | 11 |
| `storefront.css` | 17 | 0 |
| `product-detail.tsx` | 15 | 5 |
| `admin-repository.ts` | 13 | 17 |
| `metal-swatches.tsx` | 5 | 3 |
| `admin-types.ts` | 4 | 0 |
| `route.ts` | 3 | 0 |
| `product-card.tsx` | 2 | 2 |
| `collection-client.tsx` | 1 | 1 |
| `globals.css` | 1 | 0 |

If the stat shows thousands of lines for `storefront.css`, `globals.css` or `admin-repository.ts`, your editor rewrote their CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the measured result of each check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **Nothing changes until the admin acts.** Every existing product still shows the four metals it shows today, at today's prices. They are now written 18K Yellow Gold, 18K Rose Gold, 18K White Gold and Platinum (950). 10K, 14K and Silver (925) appear only on products where someone ticks them in the admin and enters a price difference.
- **Prices are per product.** Each metal adds an amount to the product price or takes one off, and diamond size prices get the same amount. The client needs to supply the differences for 10K, 14K and silver. The admin refuses a metal without a price, or one that would take the price to 0 or below.
- **On Vercel the admin database is temporary** (`src/lib/sqlite-storage.ts`, `VERCEL === "1"`). Metal prices, like every other admin edit there, are lost when the instance restarts.
- **Option 1 is built.** Purity is buttons, as the client's note asked; the reference site uses a dropdown for it. Tone is round swatches, the shape the client approved for the metal swatches earlier. Silver and platinum have no tone row. Option 2 is not built.
- **The product card shows one swatch per colour.** A product in all five colours shows five slightly smaller swatches on phones from 360 to 480px wide.
- **The spec line under the price uses a short form** ("14K White"). The full name is in the label above the buttons, in The Details, the bag, orders and invoices.
- **Checkout now prices every line on the server, for every product.** Before, that was only for products with diamond sizes. Legitimate orders cost the same as before; a tampered price no longer gets through. Checkout charges the admin's current price, even if it changed after the piece went into the bag.
- **Old links with `?metal=18ct …` still work.**
- **The collection Metal filter still matches only the metal a product opens on.** "Yellow Gold" now matches 10K, 14K and 18K yellow gold.
- **The engagement collection's description still says "18ct yellow, white or rose gold".** The client may want it updated.
- **Fixed on the way:** after a click, the chosen metal swatch lost its selection ring until focus moved on. This happened on the live site too.
- **Unchanged old behaviour:** the Setting buttons on the product page still do not reach the order, and Google's product data still shows the product's own price.
