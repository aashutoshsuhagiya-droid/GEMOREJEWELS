# Codex prompt: "You may also like" as a sliding row of five product cards

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> 7. You May Also Like
> Display 5 product cards in a single horizontal row. Add carousel slider arrows on the left and right so customers can slide to view more products.
> reference: https://earthlyjewels.co/

Two screenshots came with it. They are not in the repo.

- The live product page (`/products/kavya-emerald-halo?metal=Platinum`): under "You may also like" there are three cards in a row and a fourth alone on a second row. The section is boxed in red.
- The reference site: the heading "You may also like", then one row of five product cards with a sixth cut off at the edge, and a pair of round arrow buttons.

The reference puts both arrows at the top right, beside the heading. The client's words say "on the left and right". I asked the site owner, who chose **one arrow at the left end of the row and one at the right end**. That is decided.

## What the site does today

- `src/app/products/[slug]/page.tsx` is a server component written as long single lines. It builds `related`: the active products whose first collection is the product's first collection, cut to four with `.slice(0, 4)`. It renders them as `<div className="product-grid">` with the site's `ProductCard`.
- `.product-grid` is three columns, and two at 1180px and narrower. So the four cards wrap: three and one on a wide screen, two and two below that.
- Nine of the 49 products in the local database are in no collection. For those, the comparison is `undefined === undefined`, so they are offered each other, whatever they are.
- `src/components/marketing/video-gallery.tsx` is the only carousel on the site. Its arrows (`.video-arrow`: a 44px white circle with "‹" and "›") are the look to match. Its code is tied to the video tiles and hides the arrows at 900px and narrower, so it is not reused.

## What to build

These points are decided. I built this change in copies of the repo at `a08c812` and at `3647ba4` (`feat/product-description`: ring sizes, engraving and the Product Description section on top of the metal purity change), ran production builds and drove them in headless Chrome. The numbers in this brief are from the `3647ba4` build.

1. **One row that slides.** The cards sit in a single row that never wraps. The row scrolls sideways and stops with a card at its left edge.
2. **Five cards across on a wide screen.** Five at 1181px and wider, four from 1024 to 1180, three from 600 to 1023, two from 360 to 599, one at 359 and narrower. The last two match the collection grid, so a phone card is exactly as wide as on a collection page.
3. **An arrow at each end of the row, at every width.** Round white buttons like the video gallery's, centred on the row's left and right edges, level with the middle of the product images. 44px, and 36px below 768px with a 44px touch area.
4. **An arrow moves the row by the cards in view** (five on a wide screen), not by one card. The left arrow is disabled at the start and the right one at the end. If every card fits, there are no arrows.
5. **Up to twelve pieces, not four.** First the active pieces that share a collection with the product, then pieces of the same jewellery type, then the rest. Inside each group the order is the repository's (most recently saved first). Never drafts, archived pieces or the product itself.
6. **The cards are the site's own `ProductCard`**, with one layout change inside this row: the name takes the full width and the rating moves beside the price.
7. **The row also scrolls by swipe, by a sideways wheel or trackpad, and by Tab.** With reduced motion the arrows jump instead of gliding.
8. **The eyebrow "A natural pairing" and the heading "You may also like" stay.** If there is nothing to offer, the whole section is left out.

Why it is built this way:

- **Native scrolling with CSS scroll snap, no carousel library.** Swipe, trackpad and keyboard work without code, and the server HTML already has every card.
- **Twelve.** The client wants customers to "slide to view more". Twelve is two and a bit screens of five. Each collection has 11 to 13 active products.
- **The fill rule.** With only "same collection", a product in a small or new collection would show one or two cards and no arrows. A product in no collection no longer counts every other uncollected product as its own collection.
- **A screenful per click.** Twelve cards take two clicks to see, not seven.
- **Arrows on phones too.** The client asked for arrows. A phone layout that shows part of the next card instead needs cards narrower than the collection grid's, and then the metal swatches wrap and the "Bestseller" tag runs into the heart button.
- **The name on its own line.** At five across a card is 229px. With the rating beside it, a three-word name broke onto two lines and the prices under it no longer lined up. At 901px with four across, names took three lines, which is why four stops at 1024.

### How it looks

Measured on `/products/kavya-emerald-halo`. It offers twelve pieces: ten from the Kavya collection, then `aaria-east-west-oval` and `mira-three-stone`.

| Viewport | Cards in view | Card width | Gap | Arrow |
| --- | --- | --- | --- | --- |
| 1536 | 5 | 228.8px | 16px | 44px |
| 1280 | 5 | 227.2px | 16px | 44px |
| 1181 | 5 | 207.4px | 16px | 44px |
| 1180 | 4 | 263px | 16px | 44px |
| 1024 | 4 | 224px | 16px | 44px |
| 1023 | 3 | 303.7px | 16px | 44px |
| 901 | 3 | 263px | 16px | 44px |
| 900 | 3 | 262.7px | 16px | 44px |
| 768 | 3 | 218.7px | 16px | 44px |
| 767 | 3 | 231.7px | 16px | 36px |
| 600 | 3 | 176px | 16px | 36px |
| 599 | 2 | 271.5px | 16px | 36px |
| 480 | 2 | 214px | 12px | 36px |
| 390 | 2 | 169px | 12px | 36px |
| 375 | 2 | 161.5px | 12px | 36px |
| 360 | 2 | 154px | 12px | 36px |
| 359 | 1 | 319px | 12px | 36px |
| 320 | 1 | 280px | 12px | 36px |

- **At 1536** the row is 1208px wide, from x 164 to 1372. The left arrow's centre is at x 164 and the right one's at x 1372. Both are level with the middle of the first image. All twelve cards are 416px tall, every name is on one line, and the swatches are on one row.
- **Arrows stay on the screen.** At 768 and wider the page has 40px or more at each side, and half of a 44px arrow is 22px. Below 768 the page has 20px, so the arrow is 36px and ends 2px from the screen edge.
- **Clicks at 1536.** Right arrow: cards 6 to 10. Right again: cards 8 to 12, and the right arrow is disabled. Left: cards 3 to 7. Left again: cards 1 to 5, and the left arrow is disabled.
- **A disabled arrow** stays in place at 35% opacity.
- **Under the mouse** an enabled arrow grows to 1.06 and its border turns forest green.

## Traps

I hit each of these. The code below already handles them.

1. **`cqi` inside a custom property is worked out where the property is used.** `--card` is set on `.related-carousel` and holds `100cqi`. It gives the row's width only when it is read by something inside the carousel (the cards and the arrows). Do not read `--card` on `.related-carousel` itself.
2. **`overflow-x: auto` also cuts off what sticks out above and below.** A card link's focus ring sits about 3px outside the image. The row has 4px of block padding and a -4px block margin, so the ring shows and nothing moves.
3. **A `hidden` attribute would lose to `.related-arrow { display: grid }`.** When there is nothing to slide to, the arrows are not rendered at all.
4. **The component measures again only when the row's own width changes** (a `ResizeObserver` on the row). Going from 1536 to 1535 does not change it, because the page is at its maximum width at both. A check that resizes to make it measure has to cross a width that changes the row, such as 1300.
5. **Four across at 901px is a 193px card**, and names broke onto three lines. Four across runs from 1024 to 1180.
6. **A 44px arrow at 600 to 767px ends 2px outside the screen.** The smaller arrow starts at 767, not at the two-across breakpoint.
7. **Moving from one product page to another remounts the page**, so the new row starts at its first card with the left arrow disabled. I checked this in the browser. No `key` is needed on the carousel.
8. **`Input.synthesizeScrollGesture` with a touch source moved nothing in headless Chrome.** A swipe has to be sent as `Input.dispatchTouchEvent` `touchStart`, a few `touchMove`s and `touchEnd`.
9. **React separates text nodes with `<!-- -->` in server HTML.** Strip it before matching page HTML.
10. **Git Bash heredocs drop one backslash of every pair.** A test file written through `cat <<'EOF'` lost its regex escapes. Write files with your file tool.
11. **Other sessions commit in this checkout.** `HEAD` moved from `a08c812` to `3647ba4` while I worked. Check the branch and `HEAD` again right before you branch and right before you commit.

## The change

Three files edited, two new.

| File | Change |
| --- | --- |
| `src/lib/related-products.ts` | New. The rule that picks the pieces. |
| `src/components/commerce/related-carousel.tsx` | New. The row and its two arrows. |
| `src/app/products/[slug]/page.tsx` | Uses both. No section when there is nothing to offer. |
| `src/app/storefront.css` | One new block. |
| `tests/domain.test.mjs` | Two new tests. |

### How to apply it

The change is on this machine in three forms:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\related\scripts\apply.mjs
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\related\reference\related-carousel.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\related\reference\files\
```

1. **First choice: `node <scripts>\apply.mjs .`** from the repo root. It creates the two new files and makes the edits below by exact text. It keeps each file's own line endings and checks everything before it writes anything. If an old text is not found exactly once, or a new file already exists, it prints which one and writes nothing. It reads the new code from the `blocks` folder beside it. I ran it on `main` (`6b02667`), `a08c812` and `3647ba4`.
2. **If the script is gone or stops:** use the patch. `git apply --check` passes on `main`, `9d0489d`, `61f2588`, `a08c812` and `3647ba4`. On this machine `git apply` writes every file it touches with CRLF. Check `git ls-files --eol` before and after, and restore LF where a file had it with `sed -i 's/\r$//' <file>`. The commit is the same either way, because the index stores LF.
3. **If both fail:** make every edit by hand from the sections below. They are the same change.

`files\` holds the five finished files from the `3647ba4` build, for reading only. Do not copy them over the repo's files: other work may have changed them since.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The eight points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/related-products.ts` (new)

```ts
import type { AdminProduct } from "@/shared/admin-types";

// How many pieces "You may also like" offers on a product page. Five show at a time on a
// wide screen and the arrows slide through the rest (src/components/commerce/related-carousel.tsx).
export const RELATED_PRODUCT_LIMIT = 12;

type Candidate = Pick<AdminProduct, "id" | "collectionIds" | "jewelryType" | "status">;

// Active pieces other than the product itself: first those that share one of its collections,
// then those of the same jewellery type (ring, necklace…), then the rest. Inside each group the
// order of `products` is kept, which is the repository's most-recently-saved-first.
export function relatedProducts<T extends Candidate>(product: Candidate, products: readonly T[], limit = RELATED_PRODUCT_LIMIT): T[] {
  const rank = (item: Candidate) =>
    item.collectionIds.some(id => product.collectionIds.includes(id)) ? 0 : item.jewelryType === product.jewelryType ? 1 : 2;
  return products
    .filter(item => item.id !== product.id && item.status === "active")
    .map((item, index) => ({ item, index, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(entry => entry.item);
}
```

The import is type-only, so `node --test` can load this file directly, like `src/lib/jewelry-type.ts`.

### 2. `src/components/commerce/related-carousel.tsx` (new)

```tsx
"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Product } from "@/data/products";
import { ProductCard } from "./product-card";

// "You may also like" on the product page: one row of product cards that slides sideways.
// Five cards show at a time on a wide screen, fewer on narrower ones (.related-carousel in
// storefront.css). The arrows move the row by the cards in view; on a phone it is swiped.
export function RelatedCarousel({ products }: { products: Product[] }) {
  const trackId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  // Before the row is measured, assume it is longer than the screen, so the arrows are
  // in the server HTML and do not appear a moment after the page loads.
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(products.length > 1);

  const sync = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setCanPrev(track.scrollLeft > 1);
    setCanNext(track.scrollLeft < track.scrollWidth - track.clientWidth - 1);
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(track);
    return () => observer.disconnect();
  }, [sync]);

  const slide = (direction: 1 | -1) => {
    const track = trackRef.current;
    const [first, second] = Array.from(track?.children ?? []) as HTMLElement[];
    if (!track || !first || !second) return;
    const step = second.offsetLeft - first.offsetLeft; // one card and the gap after it
    const inView = Math.max(1, Math.floor((track.clientWidth + step - first.offsetWidth) / step + 0.01));
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * inView * step, behavior: smooth ? "smooth" : "auto" });
  };

  return <div className="related-carousel">
    <div className="related-track" id={trackId} ref={trackRef} onScroll={sync}>
      {products.map(product => <ProductCard product={product} key={product.slug}/>)}
    </div>
    {canPrev || canNext ? <>
      <button type="button" className="related-arrow related-arrow-prev" aria-label="Previous products" aria-controls={trackId} disabled={!canPrev} onClick={() => slide(-1)}><span aria-hidden="true">‹</span></button>
      <button type="button" className="related-arrow related-arrow-next" aria-label="Next products" aria-controls={trackId} disabled={!canNext} onClick={() => slide(1)}><span aria-hidden="true">›</span></button>
    </> : null}
  </div>;
}
```

### 3. `src/app/products/[slug]/page.tsx`

Three exact replacements. The rest of each long line stays as it is.

Replace the import

```tsx
import { ProductCard } from "@/components/commerce/product-card";
```

with

```tsx
import { RelatedCarousel } from "@/components/commerce/related-carousel";
import { relatedProducts } from "@/lib/related-products";
```

Replace

```tsx
const related = adminRepository.listProducts().filter(item => item.id !== adminProduct.id && item.collectionIds[0] === adminProduct.collectionIds[0] && item.status === "active").slice(0, 4).map(toStorefrontProduct);
```

with

```tsx
const related = relatedProducts(adminProduct, adminRepository.listProducts()).map(toStorefrontProduct);
```

Replace

```tsx
<section className="section section-oatmeal"><div className="shell"><div className="section-heading"><p className="eyebrow">A natural pairing</p><h2>You may also like</h2></div><div className="product-grid">{related.map(item => <ProductCard product={item} key={item.slug}/>)}</div></div></section>
```

with

```tsx
{related.length ? <section className="section section-oatmeal"><div className="shell"><div className="section-heading"><p className="eyebrow">A natural pairing</p><h2>You may also like</h2></div><RelatedCarousel products={related}/></div></section> : null}
```

### 4. `src/app/storefront.css`

The file is CRLF in the working tree. Keep it CRLF and touch nothing else. Insert this block right above the line `/* ===== NEWSLETTER ===== */`, which is under the `.video-arrow` rules. That spot is the same on every branch.

```css
/* ===== YOU MAY ALSO LIKE =====
   One row of product cards at the bottom of the product page that slides sideways
   (src/components/commerce/related-carousel.tsx). --per-view cards fit across the
   row: five on a wide screen, then four, three, two and one, so a phone card is as
   wide as in the collection grid. Arrows sit on the row's left and right edges at
   every width, level with the middle of the images: an image is 3:4, so its middle
   is two thirds of a card's width down. The row can also be swiped or scrolled
   sideways. --card uses container units, so it is only read inside the carousel. */
.related-carousel {
  --arrow: 44px;
  --gap: 16px;
  --per-view: 5;
  --card: calc((100cqi - (var(--per-view) - 1) * var(--gap)) / var(--per-view));
  container-type: inline-size;
  position: relative;
}

/* The block padding keeps a card's focus ring inside the scroll box, which would
   otherwise cut it off; the negative margin keeps the cards where they were. */
.related-track {
  display: flex;
  gap: var(--gap);
  margin-block: -4px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  padding-block: 4px;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.related-track::-webkit-scrollbar {
  display: none;
}

.related-track > .product-card {
  flex: 0 0 var(--card);
  scroll-snap-align: start;
}

/* Five across, a card is narrower than in a collection grid, so the name gets the
   whole width and the rating moves beside the price, as on the compact card. */
.related-track .product-info h3 {
  flex-basis: 100%;
}

.related-track .price-pair {
  flex: 1 1 auto;
}

.related-track .card-rating {
  order: 1;
}

.related-track .product-info .metal-swatches {
  order: 2;
}

.related-arrow {
  background: var(--cullen-white);
  border: 1px solid var(--cullen-border);
  border-radius: 50%;
  box-shadow: 0 4px 14px rgba(28, 25, 23, .1);
  color: var(--cullen-forest);
  display: grid;
  font-size: 24px;
  height: var(--arrow);
  line-height: 1;
  padding: 0;
  place-items: center;
  position: absolute;
  top: calc(var(--card) * 2 / 3);
  transition: border-color .3s ease, opacity .3s ease, scale .3s ease;
  translate: -50% -50%;
  width: var(--arrow);
  z-index: 2;
}

/* A 44px touch target round the smaller phone arrow. */
.related-arrow::after {
  border-radius: 50%;
  content: "";
  inset: calc((var(--arrow) - 44px) / 2);
  position: absolute;
}

.related-arrow span {
  margin-top: -4px;
}

.related-arrow-prev {
  left: 0;
}

.related-arrow-next {
  left: 100%;
}

.related-arrow:hover:not(:disabled) {
  border-color: var(--cullen-forest);
  scale: 1.06;
}

.related-arrow:disabled {
  cursor: default;
  opacity: .35;
}

@media (max-width: 1180px) {
  .related-carousel {
    --per-view: 4;
  }
}

@media (max-width: 1023px) {
  .related-carousel {
    --per-view: 3;
  }
}

/* Below 768px the page has 20px at each side, so a 44px arrow centred on the
   edge of the row would pass the edge of the screen. */
@media (max-width: 767px) {
  .related-carousel {
    --arrow: 36px;
  }

  .related-arrow {
    font-size: 20px;
  }

  .related-arrow span {
    margin-top: -3px;
  }
}

@media (max-width: 599px) {
  .related-carousel {
    --per-view: 2;
  }
}

@media (max-width: 480px) {
  .related-carousel {
    --gap: 12px;
  }
}

@media (max-width: 359px) {
  .related-carousel {
    --per-view: 1;
  }
}
```

The individual `translate` and `scale` properties are used so that the hover does not have to repeat the centring. `.product-grid` stays in the stylesheet: collection pages use it.

### 5. `tests/domain.test.mjs`

Insert these two tests right before the test "saved SEO redirects resolve on real storefront paths". The code around that spot is the same on every branch, and no other brief inserts there. `read` and `storefrontCss` are already defined at the top. The first test imports the module inside the test, so the import block at the top of the file does not change.

```js
test("you may also like offers up to twelve active pieces, from the product's own collection first, then of the same type", async () => {
  const { RELATED_PRODUCT_LIMIT, relatedProducts } = await import("../src/lib/related-products.ts");
  assert.equal(RELATED_PRODUCT_LIMIT, 12, "five show at a time and the arrows slide through the rest");
  const piece = (id, collectionIds, jewelryType = "ring", status = "active") => ({ id, collectionIds, jewelryType, status });
  const product = piece("this-ring", ["aaria"]);
  const products = [
    piece("necklace", [], "necklace"),
    piece("kavya-ring", ["kavya"]),
    piece("this-ring", ["aaria"]),
    piece("aaria-draft", ["aaria"], "ring", "draft"),
    piece("aaria-earring", ["aaria"], "earring"),
    piece("loose-ring", []),
    piece("aaria-ring", ["aaria"]),
    piece("aaria-archived", ["aaria"], "ring", "archived"),
  ];
  assert.deepEqual(relatedProducts(product, products).map(item => item.id), ["aaria-earring", "aaria-ring", "kavya-ring", "loose-ring", "necklace"], "own collection, then the same type, then the rest, each in saved order, never drafts, archived pieces or the product itself");
  assert.deepEqual(relatedProducts(product, products, 3).map(item => item.id), ["aaria-earring", "aaria-ring", "kavya-ring"]);
  assert.deepEqual(relatedProducts(piece("stone", [], "loose-stone"), [piece("ring", []), piece("other-stone", ["mira"], "loose-stone")]).map(item => item.id), ["other-stone", "ring"], "two pieces in no collection do not share a collection");
  assert.equal(relatedProducts(product, Array.from({ length: 20 }, (_, index) => piece(`ring-${index}`, ["aaria"]))).length, 12);
});

test("you may also like is one sliding row, five cards across on a wide screen, with an arrow on each side", () => {
  const page = read("src/app/products/[slug]/page.tsx");
  const carousel = read("src/components/commerce/related-carousel.tsx");
  assert.match(page, /const related = relatedProducts\(adminProduct, adminRepository\.listProducts\(\)\)\.map\(toStorefrontProduct\);/);
  assert.match(page, /\{related\.length \? <section className="section section-oatmeal">[^\n]*<h2>You may also like<\/h2><\/div><RelatedCarousel products=\{related\}\/><\/div><\/section> : null\}/);
  assert.doesNotMatch(page, /product-grid|\.slice\(0, 4\)/, "the pieces are no longer a wrapping grid of four");
  assert.match(carousel, /\{products\.map\(product => <ProductCard product=\{product\} key=\{product\.slug\}\/>\)\}/, "the cards are the site's own product cards");
  assert.match(carousel, /className="related-arrow related-arrow-prev" aria-label="Previous products" aria-controls=\{trackId\} disabled=\{!canPrev\} onClick=\{\(\) => slide\(-1\)\}/);
  assert.match(carousel, /className="related-arrow related-arrow-next" aria-label="Next products" aria-controls=\{trackId\} disabled=\{!canNext\} onClick=\{\(\) => slide\(1\)\}/);
  assert.match(carousel, /track\.scrollBy\(\{ left: direction \* inView \* step/, "an arrow moves the row by the cards in view");
  // The rules of one selector, outside any @media block or inside the blocks for one query.
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (selector, media = "") => {
    const scope = media
      ? css.split(`@media (${media}) {`).slice(1).map(part => part.slice(0, part.search(/\n\}\n/))).join("\n")
      : css.replace(/@media[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g, "");
    const escaped = selector.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&");
    const found = scope.match(new RegExp(`(?:^|\\n)\\s*${escaped} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}${media ? ` in @media (${media})` : ""}`);
    return found[1];
  };
  assert.match(rule(".related-carousel"), /--per-view: 5;/, "five cards across on a wide screen");
  assert.match(rule(".related-carousel", "max-width: 1180px"), /--per-view: 4;/);
  assert.match(rule(".related-carousel", "max-width: 1023px"), /--per-view: 3;/);
  assert.match(rule(".related-carousel", "max-width: 599px"), /--per-view: 2;/, "a phone card is as wide as in the two-up collection grid");
  assert.match(rule(".related-carousel", "max-width: 359px"), /--per-view: 1;/);
  assert.match(rule(".related-carousel", "max-width: 767px"), /--arrow: 36px;/, "a 44px arrow would pass the screen edge where the page has 20px at each side");
  const track = rule(".related-track");
  for (const declaration of ["display: flex;", "overflow-x: auto;", "scroll-snap-type: x mandatory;", "scrollbar-width: none;"]) assert.ok(track.includes(declaration), `.related-track needs ${declaration}`);
  assert.doesNotMatch(track, /flex-wrap: wrap|display: grid/, "one row, never a second line");
  assert.match(rule(".related-track > .product-card"), /flex: 0 0 var\(--card\);\s*scroll-snap-align: start;/);
  assert.match(rule(".related-arrow-prev"), /left: 0;/);
  assert.match(rule(".related-arrow-next"), /left: 100%;/);
  assert.match(rule(".related-track .product-info h3"), /flex-basis: 100%;/, "five across, the name needs the whole width of the card");
  assert.match(rule(".related-arrow"), /top: calc\(var\(--card\) \* 2 \/ 3\);[\s\S]*translate: -50% -50%;/, "each arrow is centred on an edge of the row, level with the middle of the images");
  assert.doesNotMatch(css, /\.related-arrow[^{}]*\{[^}]*display: none/, "the arrows show at every width, phones included");
});
```

## Leave these as they are

They look related and are not part of this task.

- **`ProductCard` itself** (`src/components/commerce/product-card.tsx`) and its rules. The only card changes are the four `.related-track …` rules in the new block.
- **The video gallery** and its `.video-arrow` rules.
- **`.product-grid`** and the collection pages.
- **The eyebrow and the heading text**, and the "Reviews for this piece" section under it.
- **No autoplay, no dots, no endless loop, no new dependency.** The client asked for none of them.
- **Product images.** `ProductCard` loads its images lazily, as it does today. Several seed products share one photo, so two neighbouring cards can show the same picture. That is the seed data.
- **The rating text.** A product with no reviews shows five gold stars and "0 (0)". That is the card on every page. Mention it in your report.
- **Stored data and the seed.** No new field, no migration, no seed version bump.
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `3647ba4` (`feat/product-description`), or `main` (`6b02667`), or a later commit, and a clean tree apart from untracked briefs. Other sessions commit in this checkout. If any of the three edited files is already modified, or either new file already exists, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point:
   - `grep -c 'slice(0, 4)' "src/app/products/[slug]/page.tsx"` prints 1;
   - `grep -c 'related-carousel' src/app/storefront.css` prints 0;
   - `ls src/lib/related-products.ts src/components/commerce/related-carousel.tsx` finds neither.
3. Create `feat/related-carousel` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Because the repo is in a OneDrive folder, the typecheck can take several minutes. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. My domain-test baselines: `3647ba4` 52 tests, 49 passing; `a08c812` 47 and 44; `6b02667` 38 and 35. Every base has the same 3 failures: "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Those are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus two passing tests: 54 with 51 passing on `3647ba4`, 49 and 46 on `a08c812`, 40 and 37 on `6b02667`, with the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see that the named test is the only new failure, and undo it. "Rule" is the test "you may also like offers up to twelve active pieces…". "Row" is "you may also like is one sliding row…".

   | Change | Test that fails |
   | --- | --- |
   | `RELATED_PRODUCT_LIMIT = 4` | Rule |
   | Drop `&& item.status === "active"` | Rule |
   | Drop `item.id !== product.id &&` | Rule |
   | Drop the collection branch of `rank` | Rule |
   | `item.collectionIds[0] === product.collectionIds[0]` as the collection test | Rule |
   | `b.index - a.index` in the sort | Rule |
   | `<div className="product-grid"/>` instead of `<RelatedCarousel products={related}/>` | Row |
   | `.slice(0, 4)` before `.map(toStorefrontProduct)` in the page | Row |
   | The section without the `related.length ?` test | Row |
   | The left arrow without `related-arrow-prev` | Row |
   | The right arrow without `disabled={!canNext}` | Row |
   | `direction * step` in `scrollBy` | Row |
   | `--per-view: 4;` in the base rule | Row |
   | `--per-view: 3;` in the 599px block | Row |
   | `--per-view: 2;` in the 359px block | Row |
   | `flex-wrap: wrap;` in `.related-track` | Row |
   | `.related-track` without `overflow-x: auto;` | Row |
   | The card rule without `scroll-snap-align: start;` | Row |
   | `flex-basis: auto;` on `.related-track .product-info h3` | Row |
   | `left: 0;` on `.related-arrow-next` | Row |
   | `top: 50%;` on `.related-arrow` | Row |
   | `translate: 0 -50%;` on `.related-arrow` | Row |
   | `--arrow: 44px;` in the 767px block | Row |
   | `display: none;` instead of `opacity: .35;` on `.related-arrow:disabled` | Row |

2. **Server.** Build and serve an isolated copy, which is what I did. The checks only read.
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s. Don't stop a server another session started. Pick a free port; I used 3109.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your five files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. Read the product list from the copy's database with the repository's own query, `SELECT json FROM entity_store WHERE kind='products' ORDER BY updated_at DESC`, and work out the expected pieces with the rule written out again in the check, not imported from `src`.
   - Every active product page (45 in the local database) answers 200, and the cards under "You may also like" are exactly the twelve slugs the rule gives, in order.
   - `/products/kavya-emerald-halo`: ten `kavya-…` slugs, then `aaria-east-west-oval` and `mira-three-stone`.
   - The section has `class="related-carousel"`, `class="related-track"`, twelve `product-card`s and no `product-grid`.
   - Both arrows are in the server HTML. The left one has `aria-label="Previous products"` and `disabled=""`. The right one has `aria-label="Next products"` and is not disabled. Both have `aria-controls` equal to the row's `id`.
   - `<p class="eyebrow">A natural pairing</p><h2>You may also like</h2>` is unchanged.
   - `/products/lab-asscher-1-25ct-e-vvs1`, a loose stone in no collection: the four other loose stones first, then eight rings.
   - None of the four draft products is offered anywhere, and `/products/aaria-classic-solitaire` (a draft) is still 404.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse, wheel, touch and key events. These cost me time before:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll the row to the middle of the viewport with `behavior: "instant"` before you measure or click. The sticky header covers the top 136px.
   - After a click, wait until the row's `scrollLeft` has stopped changing before you read it. The glide takes a few hundred milliseconds.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first. Enter needs `text: "\r"` in `Input.dispatchKeyEvent`, or it activates nothing.
   - Load the page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.
   - `html` and `body` have `overflow-x: clip`, so compare the arrows' rects with the viewport, not `scrollWidth`.

   On `/products/kavya-emerald-halo` at 1536×900:
   - Twelve cards on one row, cards 1 to 5 in view, every card 228.8px wide and the same height, 16px apart. Names on one line, swatches on one row.
   - No `.product-grid` in the section, and no link to the product itself.
   - Each arrow is 44px. The left one's centre is on the row's left edge and the right one's on its right edge, within 1px. Both are level with the middle of the first card's image, within 1px.
   - On load the left arrow is disabled and the right one is not.
   - Right arrow: `scrollLeft` is five cards and gaps (1224px), cards 6 to 10 are in view, both arrows are enabled, and those five cards' images have loaded.
   - Right arrow again: `scrollLeft` is at its maximum (1714px), cards 8 to 12 are in view, and the right arrow is disabled.
   - Left arrow: cards 3 to 7. Left arrow again: `scrollLeft` 0 and the left arrow disabled.
   - The URL is the same after all four clicks.
   - A sideways wheel over the row (`mouseWheel` with `deltaX: 330`) scrolls it, and it stops with `scrollLeft` at a whole number of cards.
   - Focus the right arrow and press Enter: the row slides five cards.
   - Focus the last link or button in card 5 and press Tab: focus is in card 6 and card 6 is fully in view.
   - That focused link's outline is not `none`, and there is room for it between the link and the row's top edge.
   - Mouse over the right arrow: its computed `scale` is `1.06`.
   - With `prefers-reduced-motion: reduce` emulated, 60ms after a click on the right arrow `scrollLeft` is already five cards.
   - Add `<style>.related-track > :nth-child(n+4) { display: none }</style>` and resize to 1300: there are no `.related-arrow` elements. Remove the style and resize to 1536: there are two again.
   - At each width in the table under "How it looks": the cards in view and the arrow size match the table, there is one row, every card is the same height, the swatches are on one row, the arrows are centred on the row's edges and inside the viewport, and one click on the right arrow moves the row by exactly the cards in view. Below 768 the element 3px above the arrow's top edge is still the arrow, which is its 44px touch area.
   - At 375×800 with touch emulation: a finger down on the second card, dragged 200px left and lifted, moves the row and leaves `scrollLeft` at a whole number of cards (one or two, depending on the fling), the left arrow enabled, and the page URL unchanged.
   - Back at 1536: click the right arrow, then the name of card 7. The browser lands on that product. Its own row has `scrollLeft` 0, the left arrow disabled, twelve cards, and no link to itself.
   - No uncaught errors and no `console.error`. Install the listener with `Page.addScriptToEvaluateOnNewDocument` before the load, or you miss errors during hydration.

5. **Screenshots to take and look at:**
   - the section at 1536 on load, after one click on the right arrow, and at the end;
   - the section at 1280, 1024, 768, 375 and 320;
   - 375 after the swipe.

   The row should read as one line of cards with a round arrow over each end, the left one faded on load. Prices and swatches should line up from card to card.

My scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\related\scripts\`:
- `api-checks.mjs`: step 3.
- `probe.mjs`: step 4 and the screenshots. It imports the driver `..\..\sub\cdp3.mjs`.
- `look.mjs`: screenshots and card numbers at any list of widths. With `CSS=<file>` it swaps the built `.related` rules for that file in the page, to try CSS without a rebuild.
- `mutate.mjs`: the table in step 1.
- `apply.mjs` and `blocks\`: the edits.

```
ORIGIN=http://localhost:<port> node api-checks.mjs <absolute path of the served copy>
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node probe.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `..\reference\`: `api.log` ends with 8 passes and 0 failures, `probe.log` with 39 and 0, `mutate.log` with 24/24. The screenshots are in `shots\`. Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script. Don't run `mutate.mjs` while a build of the same folder is running: it edits files and puts them back.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome. The CSS uses container query units (`cqi`) and the separate `translate` and `scale` properties, which need Safari 16 or Firefox 110 and later;
- a real phone;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- a product with fewer related pieces than fit on the screen, with real data. Every product in the local database gets twelve. I checked the no-arrows case by hiding cards in the browser.

## Commit

One commit with the five files, by path, which leaves out whatever else is staged. The two new files have to be added first:

```
git add src/lib/related-products.ts src/components/commerce/related-carousel.tsx
git commit -m "feat: show You may also like as a sliding row of five product cards with arrows" -- src/lib/related-products.ts src/components/commerce/related-carousel.tsx "src/app/products/[slug]/page.tsx" src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 5 files changed, 289 insertions and 2 deletions: `storefront.css` 153 and 0, `tests/domain.test.mjs` 59 and 0, `related-carousel.tsx` 53 and 0, `related-products.ts` 21 and 0, `page.tsx` 3 and 2. If the stat shows thousands of lines for `storefront.css`, your editor rewrote its CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the measured result of each check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **"You may also like" is now one row that slides.** Five cards show on a desktop screen, four on a small laptop or a tablet held sideways, three on a tablet, two on a phone.
- **There is an arrow at the left end and one at the right end of the row**, on phones too. The reference site has both arrows at the top right beside the heading. This follows the client's note instead. Say so if the top-right position is wanted.
- **An arrow moves the row by one screenful** (five cards on a desktop), not by one card. The row can also be swiped.
- **The row offers up to twelve products instead of four:** first from the product's own collection, then of the same type (rings with rings), then others. The number and the order are my choice, since the note did not give one. Both are one line each in `src/lib/related-products.ts`.
- **The left arrow is faded when the row is at its start, and the right one at its end.** If a product has so few related pieces that they all fit, there are no arrows.
- **In this row the product name has its own line** and the rating sits beside the price, so that names fit at five across and prices line up.
- **There is no autoplay, and there are no dots under the row.** Neither was asked for.
- **Not changed:** several demo products share one photo, so neighbouring cards can look the same. A product with no reviews shows five gold stars and "0 (0)" on its card, here and on collection pages.
