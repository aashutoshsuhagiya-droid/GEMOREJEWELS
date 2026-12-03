# Codex prompt: free engraving under the ring size buttons

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> 4. Free engraving option
> Reference: (ourosjewels.com)
> Need to give this type of Add engraving option for free below ring size buttons

One screenshot came with it. It is not in the repo. It shows a wide box with a thin grey border and rounded corners, holding an unticked checkbox and the small grey text "Add Engraving (Free)".

What ourosjewels.com does, read from a product page on 2026-12-03 (`old-mine-moval-cut-hidden-halo-ring`):

- A box under the ring size picker: 1px border, 5px radius, 10px × 15px padding, 12px text. It holds a checkbox labelled "Add Engraving (Free)".
- Ticking it shows a textarea with the placeholder "Enter your engraving message", `maxlength="30"`, and a count "0 / 30" under it. Unticking hides it and clears the text.
- The text goes to the cart as a line item property, "Engraving Message". Nothing else checks it.

What the site does today, on `feat/ring-size-options` (`a08c812`), which has the metal purity change (`61f2588`) and the ring size change (`a159e11`):

- Rings (`jewelryType === "ring"`, 38 of the 49 products) show "Ring size (India)" buttons, 6 to 18, above "Add to cart" (`src/components/commerce/product-detail.tsx`). "Add to cart" refuses a ring with no size.
- The bag (`src/components/commerce/cart-store.tsx`) lives in React state only. Each line is keyed by `cartLineKey` (`src/lib/product-options.ts`): product, metal, carat and ring size.
- Checkout and discount quotes go through `selectStorefrontProducts` (`src/lib/admin-repository.ts`). It prices every line on the server and writes a `variant` string, for example `1.10ct · 18K Rose Gold · Bezel · Ring size 12 (India)`. The order line, the invoice line (`{product name} · {variant}`), the admin order drawer and the `/invoice/[number]` page all show that string.
- Nothing knows about engraving.

## What to build

These points are decided. I built this change in a worktree at the tree of `a159e11`, ran a production build, and drove it in headless Chrome. The numbers in this brief come from that build.

1. **Rings only.** Every ring gets an engraving box right under the ring size buttons, above "Add to cart". Earrings, bracelets, necklaces and loose stones get nothing.
2. **The box.** A bordered box with one checkbox, "Add engraving (free)", unticked when the page opens. Ticking it shows a one-line text field (placeholder "Enter your engraving message") and a count "0 / 30" at the right under it. Ticking does not move focus. Unticking hides the field. The text stays if the shopper ticks again, but it is sent only while the box is ticked.
3. **Up to 30 characters**, as on the reference: letters (accents are fine), numbers, spaces and `. , ' & - ! ? / +`. The field's `maxLength` is 30. The text is tidied before it is checked, counted or stored: composed accents (NFC), curly apostrophes made straight, runs of spaces made one, and no spaces at either end.
4. **Errors.** "Add to cart" checks the ring size first, as today, then the engraving:
   - Ticked and empty: "Enter your engraving, or untick Add engraving." Focus moves to the field.
   - A character outside the list shows "An engraving can use letters, numbers, spaces and . , ' & - ! ? / + only." as soon as it is typed. "Add to cart" then adds nothing and focuses the field.
   - The message is red (`#b42318`, the ring size message's colour), sits left of the count, and has `role="alert"`. The field gets `aria-invalid="true"` and a red border, and its `aria-describedby` names the count and the message.
5. **Free.** The engraving never changes a price: not on the page, in the bag, at checkout or in a discount quote.
6. **The bag keeps one line per engraving.** `cartLineKey` adds the engraving, so the same ring with "Forever" and with "Always" is two lines, and adding "Always" again raises that line's quantity. The drawer and the bag page show `Engraving “Forever”` on its own line under `1.10ct · 18K Rose Gold · Ring size 12 (India)`.
7. **The server checks it again**, at checkout and in discount quotes, with the same function the page uses. A missing `engraving` or `""` means no engraving. Anything else must pass the page's rules and be on a ring. Otherwise the request is refused with `The engraving for {product name} cannot be made. {reason} Remove it from your bag and add it again.` The reason is the page's message, or "Only rings can be engraved." The server stores the tidied text.
8. **Orders and invoices** get ` · Engraving “Forever”` at the end of the variant, after the ring size: `1.10ct · 18K Rose Gold · Bezel · Ring size 12 (India) · Engraving “Forever”`. The admin order drawer, the admin invoices and the `/invoice/[number]` page already show the variant, so they need no change. There is no new field on `Order` and no admin screen change.

Why a one-line field and not a textarea: an engraving is one line inside the band. A textarea invites line breaks that cannot be engraved.

Why a character list: the workshop has to be able to engrave it. Emoji, hearts and other scripts cannot be engraved in the same font. Double quotes are left out because the order writes the engraving between quotes. "·" is left out because it separates the parts of an order line.

Why tidy the text: iPhone keyboards type `’` for an apostrophe, and some Mac input sends "ë" as "e" plus a combining mark. Without tidying, "Mom’s ring" and "Zoë" would be refused or counted wrong.

Why the server checks again: the bag lives in the browser, and the text ends up on an invoice. A direct request to `/api/checkout` could otherwise put 500 characters, HTML or an engraving on a necklace into an order.

### How it looks

Measured on `/products/aaria-bezel-light` (ring, Bezel, 1.10ct, $1,899, first metal 18ct Rose Gold, so the page opens at "from $1,958.00").

- **Closed:** a white box with a 1px `rgb(231, 227, 218)` border (`--cullen-border`) and a 10px radius, the same as the postcode field and the diamond size select. It is the full width of the info column (518px at 1536) and 46px tall. The checkbox row is 44px tall with 12px text and a 16px checkbox in the forest colour (`accent-color`). There is 22px between the ring size buttons and the box, and 30px between the box and "Add to cart".
- **Open:** the field is as tall as the postcode field: 48px from 1024 up and 49.6px below 1024, where the site's global rule gives text fields a 16px font so iPhones do not zoom. The count is 11px and muted, at the right under the field.
- **The message** fits on one line at 1536, 1280, 900, 768 and 767. It takes two lines at 1024, 901, 480, 390, 375 and 360, and three at 320, with the count still at the right. At all twelve widths the box, the field, the message and the count stay inside the info column and the viewport.
- **The bag line:** "Engraving “Forever”" is a block under the options, in the same 11px muted text, 3px below.

## Traps

I hit each of these. The code below already handles them.

1. **The ring size tests pin the bag and request fields.** Six assertions in "the product page asks rings for a size…" and "the ring size reaches the bag…" end their regex right after `ringSize`. Adding `engraving` breaks them. Section 11 loosens each one so it still checks the ring size.
2. **Don't give the field its own `font-size` or `height`.** `globals.css` sets every storefront text field to `min-height: 44px`, and to `font-size: 16px` below 1024px. That rule stops iPhones zooming on focus. A `font-size` on `.engraving-field input` loses to it today, but a stronger selector would bring the zoom back.
3. **Keep the bag's engraving inside the existing `<p>`, as a block `<span>`.** A second `<p>` gets `.cart-line p`'s 8px bottom margin, and the ring size test expects that `<p>` to start with `{item.carat} · {item.metal}`.
4. **`JSON.stringify` drops `engraving: undefined`.** The server treats a missing field and `""` as no engraving. `null`, numbers and spaces only are refused.
5. **The page tidies the text before it goes to the bag.** Otherwise "Forever" and "Forever " are two bag lines that become the same order line.
6. **Keep `src/lib/engraving.ts` free of runtime imports.** `tests/domain.test.mjs` imports it directly, and Node does not resolve the `@/` alias.
7. **Server HTML escapes `'` as `&#x27;` and puts `<!-- -->` between adjacent text nodes.** Strip and unescape before matching page HTML in checks.

## Which patch

Run `ls src/lib/ring-sizes.ts` and `grep -c metalChoices src/lib/product-options.ts`.

- **`ring-sizes.ts` is missing:** stop. The engraving box sits under the ring size buttons, so the ring size change has to be in first (`codex-prompt-ring-size.md`). Say so in your report.
- **The count is 1 or more:** the metal purity change is in too, as on `feat/ring-size-options` today. Use `engraving.patch`.
- **The count is 0:** use `engraving-ring-size-only.patch`. It is the same change against the ring size change on its own (`a1eb6ca`, no longer on a branch). Only the context lines differ. I built and checked it the same way.

## The change

Eleven files: one new, ten edited.

| File | Change |
| --- | --- |
| `src/lib/engraving.ts` (new) | The 30-character limit, the character list, the tidying, the messages and how an engraving is written. |
| `src/lib/product-options.ts` | `cartLineKey` adds the engraving. |
| `src/components/commerce/cart-store.tsx` | `engraving` on `CartItem` and `addItem`. |
| `src/components/commerce/product-detail.tsx` | The box, its state, and the check in "Add to cart". |
| `src/components/commerce/cart-drawer.tsx` | Shows the engraving. |
| `src/app/cart/page.tsx` | Shows the engraving and sends it with the discount quote. |
| `src/app/api/checkout/route.ts` | Passes `engraving` on. |
| `src/app/api/discounts/validate/route.ts` | Passes `engraving` on. |
| `src/lib/admin-repository.ts` | `orderedEngraving`, and the engraving at the end of the variant. |
| `src/app/storefront.css` | The box, the field, the message, the count, the bag line. |
| `tests/domain.test.mjs` | Three new tests and six loosened ring size assertions. |

The change is on this machine as patches, with the finished files next to them:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\reference\engraving.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\reference\files\
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\reference\engraving-ring-size-only.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\reference\files-ring-size-only\
```

If the patch is there and `git apply --check <patch>` passes, apply it and read the diff against the sections below. If the check fails, `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\scripts\apply-edits.mjs` and `apply-tests.mjs` make the same edits by exact string replacement and stop at the first string they cannot find: `node apply-edits.mjs <repo root>`, then `node apply-tests.mjs <repo root>`. They work on both bases. If they stop too, another change touched those lines first: make the rest by hand from the sections below. Do not copy the finished files over the repo's files, because other work may have changed them since.

Line endings: `core.autocrlf` is `true` here, so the index stores LF whatever the working tree has. `git apply` writes the files it touches with CRLF and the scripts write LF. Neither changes the commit. The gate is the `git show --stat` numbers under "Commit".

If you find a cleaner way to get the same behaviour, use it and say so in your report. The eight points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/engraving.ts` (new)

```ts
// The free engraving offered on every ring, in a box under the ring size buttons
// (src/components/commerce/product-detail.tsx). The bag keeps one line per engraving (cartLineKey in
// src/lib/product-options.ts), and checkout and discount quotes check it again with the same rules
// (selectStorefrontProducts in src/lib/admin-repository.ts) before it is written on the order and the invoice.
// Engraving is free: it never changes the price.
// Keep this module free of runtime imports: tests/domain.test.mjs imports it directly.

export const ENGRAVING_MAX_LENGTH = 30;

// Letters (accents are fine), numbers, spaces and a little punctuation. No emoji, no double quotes (the order
// writes the engraving between quotes) and no "·" (it separates the parts of an order line).
const ENGRAVING_CHARACTERS = /^[\p{Script=Latin}0-9 .,'&!?/+-]*$/u;

// What the shopper meant: one space between words and none at either end, composed accents, and straight
// apostrophes for the curly ones that phone keyboards type.
export function normalizeEngraving(value: string): string {
  return value.normalize("NFC").replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();
}

// Why an engraving cannot be ordered, or null when it can. The product page and checkout both call it.
export function engravingError(value: string): string | null {
  const text = normalizeEngraving(value);
  if (!text) return "Enter your engraving, or untick Add engraving.";
  if (text.length > ENGRAVING_MAX_LENGTH) return `An engraving can be up to ${ENGRAVING_MAX_LENGTH} characters.`;
  if (!ENGRAVING_CHARACTERS.test(text)) return "An engraving can use letters, numbers, spaces and . , ' & - ! ? / + only.";
  return null;
}

// How an engraving is written in the bag, on orders and on invoices.
export const engravingText = (text: string) => `Engraving “${text}”`;
```

### 2. `src/lib/product-options.ts`

```ts
// One bag line per product, metal, diamond size, ring size and engraving, so the same ring with two engravings is two lines.
export function cartLineKey(line: { slug: string; metal: string; carat: string; ringSize?: string; engraving?: string }): string {
  return JSON.stringify([line.slug, line.metal, line.carat, line.ringSize ?? "", line.engraving ?? ""]);
}
```

### 3. `src/components/commerce/cart-store.tsx`

- The comment above `CartItem` becomes `// key is cartLineKey(): one line per product, metal, diamond size, ring size and engraving. ringSize is set for` / `// rings only, and engraving for rings the shopper asked to have engraved.`
- `CartItem` ends `& { ringSize?: string; engraving?: string; key: string; quantity: number };`
- `addItem` takes `Product & Pick<CartItem, "ringSize" | "engraving">`.
- The new line in `addItem` ends `ringSize: product.ringSize, engraving: product.engraving, quantity: 1 }`.

### 4. `src/components/commerce/product-detail.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing.

- Above the `ring-sizes` import: `import { ENGRAVING_MAX_LENGTH, engravingError, normalizeEngraving } from "@/lib/engraving";`
- Under `const ringSizeGroup = useRef<HTMLDivElement>(null);`:

```tsx
  // Free engraving, for rings only. The text goes to the bag only while the box is ticked.
  const [engrave, setEngrave] = useState(false);
  const [engraving, setEngraving] = useState("");
  const [engravingTried, setEngravingTried] = useState(false);
  const engravingId = useId();
  const engravingInput = useRef<HTMLInputElement>(null);
  const engravingProblem = isRing && engrave ? engravingError(engraving) : null;
  // A character that cannot be engraved shows at once, an empty box once the shopper tries to add the ring.
  const engravingMessage = engravingProblem && (engravingTried || normalizeEngraving(engraving)) ? engravingProblem : null;
```

- In `addToBag`, after the ring size check and before `addItem`:

```tsx
    if (engravingProblem) {
      setEngravingTried(true);
      engravingInput.current?.focus();
      return;
    }
    addItem({ ...product, usdPrice: adjusted, metal, carat, ringSize, engraving: isRing && engrave ? normalizeEngraving(engraving) : undefined });
```

- A new line between the ring size block (`{isRing ? <div className="variant-block" role="group" …}`) and `<div className="pdp-buttons">`:

```tsx
        {isRing ? <div className="engraving-option"><label className="engraving-toggle"><input type="checkbox" checked={engrave} onChange={event => { setEngrave(event.target.checked); setEngravingTried(false); }}/>Add engraving (free)</label>{engrave ? <div className="engraving-field"><label className="sr-only" htmlFor={engravingId}>Engraving message</label><input id={engravingId} ref={engravingInput} type="text" value={engraving} maxLength={ENGRAVING_MAX_LENGTH} onChange={event => setEngraving(event.target.value)} placeholder="Enter your engraving message" autoComplete="off" spellCheck={false} aria-invalid={Boolean(engravingMessage)} aria-describedby={engravingMessage ? `${engravingId}-count ${engravingId}-message` : `${engravingId}-count`}/><div className="engraving-meta">{engravingMessage ? <p className="engraving-message" id={`${engravingId}-message`} role="alert">{engravingMessage}</p> : null}<span className="engraving-count" id={`${engravingId}-count`}>{engraving.length} / {ENGRAVING_MAX_LENGTH}</span></div></div> : null}</div> : null}
```

`.sr-only` already exists in `globals.css`.

### 5 and 6. `src/components/commerce/cart-drawer.tsx` and `src/app/cart/page.tsx`

In both, add `import { engravingText } from "@/lib/engraving";` above the `ring-sizes` import, and end the options paragraph with the engraving:

```tsx
<p>{item.carat} · {item.metal}{item.ringSize ? ` · ${ringSizeText(item.ringSize)}` : null}{item.engraving ? <span className="cart-engraving">{engravingText(item.engraving)}</span> : null}</p>
```

In `cart/page.tsx`, `applyPromo` sends the engraving: `… carat: item.carat, ringSize: item.ringSize, engraving: item.engraving }))`. The checkout page already posts the bag's lines as they are.

### 7 and 8. `src/app/api/checkout/route.ts` and `src/app/api/discounts/validate/route.ts`

In both, the line type ends `ringSize?: string; engraving?: string }`, and the mapping ends `ringSize: item.ringSize, engraving: item.engraving }`.

### 9. `src/lib/admin-repository.ts`

- Above the `ring-sizes` import: `import { engravingError, engravingText, normalizeEngraving } from "@/lib/engraving";`
- `StorefrontLineInput` ends `ringSize?: string; engraving?: string };`
- In `selectStorefrontProducts`, under `const ringSize = orderedRingSize(product, item);`, add `const engraving = orderedEngraving(product, item);`. The variant array ends `ringSize && ringSizeText(ringSize), engraving && engravingText(engraving)].filter(Boolean).join(" · ");`. The price line does not change.
- After `orderedRingSize`:

```ts
// Engraving is free and offered on rings only. The product page's rules are checked again here, because
// the text comes from the browser and ends up on the order and the invoice.
function orderedEngraving(product: AdminProduct, item: StorefrontLineInput) {
  if (item.engraving === undefined || item.engraving === "") return undefined;
  const text = typeof item.engraving === "string" ? item.engraving : "";
  const problem = product.jewelryType !== "ring" ? "Only rings can be engraved." : engravingError(text);
  if (problem) throw new Error(`The engraving for ${product.name} cannot be made. ${problem} Remove it from your bag and add it again.`);
  return normalizeEngraving(text);
}
```

`quoteStorefrontDiscount` and `createStorefrontOrder` already go through `selectStorefrontProducts`.

### 10. `src/app/storefront.css`

After the `.ring-size-message` rule, with one blank line before and after:

```css
/* Free engraving, under the ring size buttons (src/lib/engraving.ts): a box with one
   checkbox that opens a text field with a character count. The row is 44px tall, so
   the whole label is a comfortable target on phones. */
.engraving-option {
  background: white;
  border: 1px solid var(--cullen-border);
  border-radius: 10px;
  margin: 22px 0;
  padding: 0 14px;
}

.engraving-toggle {
  align-items: center;
  cursor: pointer;
  display: flex;
  font-size: 12px;
  gap: 10px;
  min-height: 44px;
}

.engraving-toggle input {
  accent-color: var(--cullen-forest);
  flex: none;
  height: 16px;
  margin: 0;
  width: 16px;
}

.engraving-field {
  padding-bottom: 12px;
}

.engraving-field input {
  background: white;
  border: 1px solid var(--cullen-border);
  border-radius: 10px;
  color: var(--cullen-charcoal);
  padding: 11px;
  width: 100%;
}

.engraving-field input[aria-invalid="true"] {
  border-color: #b42318;
}

.engraving-meta {
  align-items: baseline;
  display: flex;
  gap: 12px;
  margin-top: 6px;
}

.engraving-message {
  color: #b42318;
  font-size: 12px;
  margin: 0;
}

.engraving-count {
  color: var(--cullen-muted);
  flex: none;
  font-size: 11px;
  margin-left: auto;
}

/* The engraving on a bag line, under its size and metal. */
.cart-engraving {
  display: block;
  margin-top: 3px;
  overflow-wrap: anywhere;
}
```

### 11. `tests/domain.test.mjs`

Under the `ring-sizes` import:

```js
import { ENGRAVING_MAX_LENGTH, engravingError, engravingText, normalizeEngraving } from "../src/lib/engraving.ts";
```

Loosen the six ring size assertions so they no longer end the field list at `ringSize`:

| Before | After |
| --- | --- |
| `/addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize \}\)/` | `/addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize[,} ]/` |
| `/carat: product\.carat, ringSize: product\.ringSize, quantity: 1/` | `/carat: product\.carat, ringSize: product\.ringSize, /` |
| `/carat: item\.carat, ringSize: item\.ringSize \}\)\)/` | `/carat: item\.carat, ringSize: item\.ringSize[,} ]/` |
| `/carat: item\.carat, ringSize: item\.ringSize \}/` | `/carat: item\.carat, ringSize: item\.ringSize[,} ]/` |
| `…product\.setting, ringSize && ringSizeText\(ringSize\)\]/` | `…product\.setting, ringSize && ringSizeText\(ringSize\)[,\]]/` |
| `…carat\?: string; ringSize\?: string \};/` | `…carat\?: string; ringSize\?: string; engraving\?: string \};/` |

Insert these three tests right before the test "a deployed site never signs cookies or admits sign-ins with the demo key and password in the repository". The code around it is the same on every branch, unlike the end of the file. `read` and `repository` are already defined at the top.

```js
test("an engraving takes up to 30 letters, numbers, spaces and simple punctuation, and is written the same way everywhere", () => {
  assert.equal(ENGRAVING_MAX_LENGTH, 30);
  for (const value of ["Forever", "A & B 12/05/2026", "Toujours à toi", "Mom's ring!", "Love + light, always?", "AB-CD.EF", "x".repeat(30)]) assert.equal(engravingError(value), null, value);
  assert.equal(normalizeEngraving("  Mom\u2019s   ring "), "Mom's ring", "curly apostrophes from phone keyboards, extra spaces and the ends are tidied");
  assert.equal(normalizeEngraving("Zoe\u0308"), "Zo\u00eb", "a decomposed accent is composed");
  assert.equal(engravingError("Zoe\u0308"), null);
  assert.equal(engravingError(`   ${"x".repeat(30)}   `), null, "the length is counted after tidying");
  for (const value of ["", "   "]) assert.match(engravingError(value) ?? "", /^Enter your engraving, or untick Add engraving\.$/, JSON.stringify(value));
  assert.match(engravingError("x".repeat(31)) ?? "", /^An engraving can be up to 30 characters\.$/);
  for (const value of ["I ❤ you", "😀", "\"Forever\"", "A · B", "नमस्ते", "永远", "<b>", "50%", "#1", "a=b"]) {
    assert.match(engravingError(value) ?? "", /^An engraving can use letters, numbers, spaces and \. , ' & - ! \? \/ \+ only\.$/, value);
  }
  assert.equal(engravingText("Forever"), "Engraving “Forever”");
});

test("rings offer a free engraving under the ring size buttons, and an empty or unusable engraving never reaches the bag", () => {
  const page = read("src/components/commerce/product-detail.tsx");
  const sizes = page.indexOf("RING_SIZES.map(");
  const box = page.indexOf('{isRing ? <div className="engraving-option">');
  const buttons = page.indexOf('<div className="pdp-buttons">');
  assert.ok(sizes > 0 && sizes < box && box < buttons, "the engraving box sits between the ring size buttons and Add to cart, on rings only");
  assert.match(page, /const \[engrave, setEngrave\] = useState\(false\);/, "the box starts unticked");
  assert.match(page, /<input type="checkbox" checked=\{engrave\}.*?\/>Add engraving \(free\)<\/label>/);
  assert.match(page, /\{engrave \? <div className="engraving-field">/, "the text field shows only while the box is ticked");
  assert.match(page, /maxLength=\{ENGRAVING_MAX_LENGTH\}/);
  assert.match(page, /\{engraving\.length\} \/ \{ENGRAVING_MAX_LENGTH\}/, "a character count");
  assert.match(page, /const engravingProblem = isRing && engrave \? engravingError\(engraving\) : null;/);
  assert.match(page, /if \(engravingProblem\) \{\s*setEngravingTried\(true\);\s*engravingInput\.current\?\.focus\(\);\s*return;\s*\}/, "an empty or unusable engraving must not reach the bag");
  assert.match(page, /addItem\(\{ \.\.\.product, usdPrice: adjusted, metal, carat, ringSize, engraving: isRing && engrave \? normalizeEngraving\(engraving\) : undefined \}\)/, "only a ticked box sends the engraving, tidied the way the server stores it, and it does not change the price");
});

test("the engraving reaches the bag, the discount quote and the order, and checkout checks it again", () => {
  const line = { slug: "aaria-bezel-light", metal: "18K Rose Gold", carat: "1.10ct", ringSize: "12" };
  assert.equal(cartLineKey(line), cartLineKey({ ...line, engraving: undefined }), "a line without an engraving keeps its key");
  assert.notEqual(cartLineKey({ ...line, engraving: "Forever" }), cartLineKey({ ...line, engraving: "Always" }));
  assert.notEqual(cartLineKey({ ...line, engraving: "Forever" }), cartLineKey(line));
  assert.match(read("src/components/commerce/cart-store.tsx"), /ringSize: product\.ringSize, engraving: product\.engraving, quantity: 1/);
  for (const file of ["src/components/commerce/cart-drawer.tsx", "src/app/cart/page.tsx"]) {
    assert.match(read(file), /\{item\.engraving \? <span className="cart-engraving">\{engravingText\(item\.engraving\)\}<\/span> : null\}<\/p>/, `${file} must show the engraving`);
  }
  assert.match(read("src/app/cart/page.tsx"), /ringSize: item\.ringSize, engraving: item\.engraving \}\)\)/, "the discount quote must send the engraving");
  for (const file of ["src/app/api/checkout/route.ts", "src/app/api/discounts/validate/route.ts"]) {
    assert.match(read(file), /ringSize: item\.ringSize, engraving: item\.engraving \}/, `${file} must pass the engraving on`);
  }
  assert.match(repository, /const engraving = orderedEngraving\(product, item\);/);
  assert.match(repository, /ringSize && ringSizeText\(ringSize\), engraving && engravingText\(engraving\)\]\.filter\(Boolean\)/, "the order line records the engraving after the ring size");
  assert.match(repository, /const problem = product\.jewelryType !== "ring" \? "Only rings can be engraved\." : engravingError\(text\);\s*if \(problem\) throw new Error/, "checkout must refuse an engraving on other pieces, and one the product page would refuse");
  assert.match(repository, /return normalizeEngraving\(text\);/);
});
```

## Leave these as they are

They look related and are not part of this task.

- **Fonts, a preview of the engraving, and engraving inside or outside the band.** The reference has none of them.
- **The admin.** No engraving field on `Order`, and no change to the admin order drawer or invoices. They show the variant, which now carries the engraving.
- **The checkout page.** It does not list the bag's lines today, and it posts them unchanged.
- **Prices, the ring size buttons, the size guide and the metal rows.**
- **Old orders.** They keep the variant they were saved with.
- **No new dependency, no migration and no seed change.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `feat/ring-size-options` at `a08c812` (or `main` once it has that work, or a later commit), and a clean tree apart from untracked `codex-prompt*.md` files. Other sessions commit and switch branches in this checkout. If any of the ten files this task edits is already modified, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point (see "Which patch"):
   - `ls src/lib/ring-sizes.ts` finds the file;
   - `ls src/lib/engraving.ts` finds nothing;
   - `grep -c "orderedRingSize(product, item)" src/lib/admin-repository.ts` prints 1;
   - `grep -c metalChoices src/lib/product-options.ts` picks the patch.
3. Create `feat/free-engraving` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. The typecheck can take several minutes, because the repo is in a OneDrive folder. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. On the tree of `a08c812` I get a clean typecheck and 47 tests, 44 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". They are old regex mismatches. Don't fix them. Without the metal change (`a1eb6ca`) it is 42 tests, 39 passing, with the same 3 failing. If your numbers differ, your own baseline is the one that counts.

## Verify

My check scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\engrave\scripts\`, not in the repo's own `scripts/` folder. Below, `scripts\…` means that folder. Recreate a script if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so pass folders as Windows paths (`$(pwd -W)`).

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus three passing tests. I get 50 tests with 47 passing, or 45 with 42 passing without the metal change, with the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it. `scripts\mutate.mjs <absolute repo path>` does exactly this and puts every file back. Don't run it while a build of the same folder is running.

   | Change | Test that fails |
   | --- | --- |
   | `ENGRAVING_MAX_LENGTH = 40` | "an engraving takes up to 30 letters…" |
   | Drop `.replace(/[\u2018\u2019]/g, "'")` | "an engraving takes up to 30 letters…" |
   | `\p{L}` instead of `\p{Script=Latin}` | "an engraving takes up to 30 letters…" |
   | Drop `.normalize("NFC")` | "an engraving takes up to 30 letters…" |
   | Delete the `if (engravingProblem) { … }` block in `addToBag` | "rings offer a free engraving…" |
   | `engraving: engraving \|\| undefined` in `addItem` | "rings offer a free engraving…" |
   | Drop `line.engraving ?? ""` from `cartLineKey` | "the engraving reaches the bag…" |
   | Drop `engraving: item.engraving` from `applyPromo` | "the engraving reaches the bag…" |
   | Drop `engraving: item.engraving` from the checkout route | "the engraving reaches the bag…" |
   | `const problem = engravingError(text);` in `orderedEngraving` | "the engraving reaches the bag…" |
   | Drop `engraving && engravingText(engraving)` from the variant | "the engraving reaches the bag…" |

2. **Server.** The checks below place orders and change stock. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|310[0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Don't stop a server another session started. Pick a free port. I used 3105.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your eleven files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. `scripts\api-checks.mjs` runs all of them, and resets the stock of both fixtures first, so it can be run again: `ORIGIN=http://localhost:<port> AFTER_METAL=1 node api-checks.mjs`. Leave out `AFTER_METAL=1` without the metal change. My run ends with `{"step":"done","passes":29,"failures":0}` on both bases. The admin API calls use the session cookie `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`).

   Fixtures: `aaria-bezel-light` (`prod-003`: ring, Bezel, 1.10ct, $1,899, `metal: ["18ct Rose Gold"]`, no metal prices, so 18K Rose Gold costs $1,958) and `mira-pendant-light` (`prod-024`: necklace, East-West, 1.85ct, $3,474).

   - **Pages.** `/products/aaria-bezel-light` contains `<div class="engraving-option"><label class="engraving-toggle"><input type="checkbox"/>Add engraving (free)</label></div>` once, after the ring size buttons and before "Add to cart". `/products/mira-pendant-light` and `/products/lab-round-1-00ct-d-vs1` contain no "engraving".
   - **Refused at checkout** with 400 and `The engraving for Aaria Bezel Light cannot be made. {reason} Remove it from your bag and add it again.`, and no stock change:
     - 31 characters: "An engraving can be up to 30 characters."
     - "I ❤ you", "Forever 😀", `"Forever"`, "A · B", "<b>Forever</b>", "नमस्ते": "An engraving can use letters, numbers, spaces and . , ' & - ! ? / + only."
     - `"   "`, `12`, `null`: "Enter your engraving, or untick Add engraving."
     - "Forever" on Mira Pendant Light: `The engraving for Mira Pendant Light cannot be made. Only rings can be engraved. Remove it from your bag and add it again.`
     - a ring with "Forever" and no ring size: the ring size message, "Choose a ring size for Aaria Bezel Light. Remove it from your bag and add it again with a size."
   - **A good order**, 201, one request with six lines:

     | Line sent | Order line variant | Qty | Total |
     | --- | --- | --- | --- |
     | size 12, "Forever" | `1.10ct · 18K Rose Gold · Bezel · Ring size 12 (India) · Engraving “Forever”` | 1 | 1958 |
     | size 12, `"  Mom’s   ring "` | `… · Ring size 12 (India) · Engraving “Mom's ring”` | 2 | 3916 |
     | size 12, `""` | `1.10ct · 18K Rose Gold · Bezel · Ring size 12 (India)` | 1 | 1958 |
     | 18ct White Gold 1.50ct, size 14, "Toujours à toi, A & B 12/05/26" (30 characters) | `1.50ct · 18K White Gold · Bezel · Ring size 14 (India) · Engraving “Toujours à toi, A & B 12/05/26”` | 1 | 1899 |
     | size 13, no engraving | `… · Ring size 13 (India)` | 1 | 1958 |
     | the necklace | `1.85ct · 18K White Gold · East-West` | 1 | 3474 |

     The subtotal is 15163, the same as without engravings. Ring stock goes from 20 to 14 and necklace stock from 20 to 19. The invoice's first line is `Aaria Bezel Light · 1.10ct · 18K Rose Gold · Bezel · Ring size 12 (India) · Engraving “Forever”`. `/invoice/<number>` shows "Engraving “Forever”" and "Engraving “Mom&#x27;s ring”" in its HTML, and `GET /api/admin/orders` has the same variant. Without the metal change the metal names are "18ct Rose Gold" and "18ct White Gold".
   - **Discount quote** (`POST /api/discounts/validate`, `GEMOIRE-10`): one ring line with "Forever" gives the same `amount` as without it. 31 characters and an engraved necklace are refused with the checkout messages.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). `scripts\probe.mjs` runs all of them with real mouse and key events: `ORIGIN=http://localhost:<port> AFTER_METAL=1 OUT=<absolute folder> node probe.mjs`. It imports the driver `..\..\sub\cdp3.mjs`. My run ends with `{"step":"done","failures":0}` after 39 passes on both bases. These cost me time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first.
   - Space needs `text: " "` in `Input.dispatchKeyEvent`. Select-all is key "a" with `modifiers: 2` and `windowsVirtualKeyCode: 65`. `Input.insertText` types like a keyboard and respects `maxLength`.
   - `Page.captureScreenshot`'s `clip` is in document coordinates: add `scrollX`/`scrollY` to a `getBoundingClientRect()`.
   - Load the page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.

   On `/products/aaria-bezel-light` at 1536×900:
   - It opens unticked with no field. The box is 46px tall, 22px under the ring sizes, 30px above "Add to cart", and the full width of the info column.
   - A click on the label ticks it and shows the empty field with "0 / 30", without moving focus. The field has the placeholder, `maxLength` 30, the hidden label "Engraving message", and the postcode field's height.
   - "Add to cart" with no size shows only the ring size message. Choose 12, then "Add to cart": "Enter your engraving, or untick Add engraving." with `role="alert"`, focus in the field, `aria-invalid="true"`, the drawer still closed.
   - Type "Forever": the message goes and the count reads "7 / 30". Type " ❤": the character message shows at once, and "Add to cart" adds nothing. Two Backspaces clear it.
   - Select all and type 40 characters: the field holds 30 and reads "30 / 30".
   - "Forever", then "Add to cart": the drawer shows `1.10ct · 18K Rose Gold · Ring size 12 (India)` and under it "Engraving “Forever”", at the page's price. Then "Always" twice and one unticked: the drawer has Forever ×1, Always ×2 and a plain line ×1. Ticking again brings "Always" back.
   - Keyboard: Tab from size 18 reaches the checkbox, which shows a focus ring. Space unticks and ticks it, and Tab reaches the field.
   - "View cart" in the drawer opens `/cart` with the same engravings.
   - Ticked, with "Toujours à toi, A & B ❤ 12/05" (the message showing), at 1536, 1280, 1024, 901, 900, 768, 767, 480, 390, 375, 360 and 320: the box and everything in it stay inside the info column and the viewport. The row stays 44px, the count stays at the right, and the field's font is 16px below 1024.
   - `/products/mira-pendant-light` has no box. No uncaught errors and no `console.error` on any page.

5. **Screenshots to take and look at:** the box closed, open and empty with its error, and with the character error at 1536; the open box with the error at 1024, 768, 375 and 320; the keyboard focus; the drawer with one and with three lines; the bag page. Mine are in `..\reference\shots\`. The box should read as part of the page: the same border and radius as the postcode field, the same red as the ring size message, and the checkbox in the forest green.

Things I did not check, so say so if you cannot either: browsers other than Chrome, a real phone (including whether iOS smart punctuation reaches the field as `’`), a screen reader, the dev server, the deployed site, a full checkout through the checkout form (I posted to `/api/checkout` directly), and the admin order drawer on screen (I read the saved variant through the admin API).

## Commit

One commit with the eleven files, by path, which leaves out whatever else is staged:

```
git add src/lib/engraving.ts
git commit -m "feat: offer free engraving on rings under the ring size buttons" -- src/lib/engraving.ts src/lib/product-options.ts src/components/commerce/cart-store.tsx src/components/commerce/product-detail.tsx src/components/commerce/cart-drawer.tsx src/app/cart/page.tsx src/app/api/checkout/route.ts src/app/api/discounts/validate/route.ts src/lib/admin-repository.ts src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 11 files changed, 207 insertions and 23 deletions, on either base:

| File | Insertions | Deletions |
| --- | --- | --- |
| `storefront.css` | 72 | 0 |
| `tests/domain.test.mjs` | 57 | 6 |
| `engraving.ts` | 30 | 0 |
| `product-detail.tsx` | 17 | 1 |
| `admin-repository.ts` | 14 | 2 |
| `cart-store.tsx` | 5 | 4 |
| `product-options.ts` | 3 | 3 |
| `cart/page.tsx` | 3 | 2 |
| `cart-drawer.tsx` | 2 | 1 |
| `checkout/route.ts` | 2 | 2 |
| `discounts/validate/route.ts` | 2 | 2 |

If the stat shows thousands of lines for a file, its whole line-ending style changed in the index: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- which patch you used, or which edits you made by hand;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the result of each server and browser check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **Engraving is on rings only**, in a box right under the ring size buttons. Earrings, bracelets, necklaces and loose stones do not offer it.
- **It is free.** No price changes anywhere.
- **Up to 30 characters, as on the reference site**: letters (accents are fine), numbers, spaces and . , ' & - ! ? / +. No emoji or symbols such as ♥. If the workshop wants a different limit, or the ♥ symbol, it is a one-line change in `src/lib/engraving.ts`.
- **One line of text**, not the reference's larger box, because an engraving is one line inside the band. No font choice and no preview.
- **The label reads "Add engraving (free)"**, in the same sentence case as the page's other labels. The screenshot had "Add Engraving (Free)". Say if the client wants it written that way.
- **The engraving shows in the bag, on the order and on the invoice** as `… · Ring size 12 (India) · Engraving “Forever”`. The admin sees it in the order's line. There is no separate engraving field in the admin, and it cannot be edited after the order is placed.
- **The server checks every engraving again at checkout**, so an order never carries text the page would refuse.
- **On Vercel the database is temporary** (`src/lib/sqlite-storage.ts`), so orders, and the engravings on them, are lost when the instance restarts, like every other order there.
