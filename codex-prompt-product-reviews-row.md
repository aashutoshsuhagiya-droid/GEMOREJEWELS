# Codex prompt: product page reviews in a single row

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> Reviews
> Need to show proper reviews in single row

A screenshot came with it. It is not in the repo. It shows the bottom of `/products/kavya-emerald-halo` on the live site: the heading "Reviews for this piece", the line "5 out of 5 from 1 considered reviews.", and one narrow review card at the left with the rest of the section empty. The whole section is boxed in red.

## What the site does today

- `src/app/products/[slug]/page.tsx` ends with `<section id="reviews">`. It takes the first three published reviews of the product and puts each in `<article className="review-card">` inside `<div className="review-carousel">`.
- **`.review-carousel` has no CSS rule anywhere.** It is a plain block, so the cards stack one under another.
- `.review-card` is the homepage carousel's card (`storefront.css`, "SOCIAL PROOF / REVIEWS"). Its width is `calc((100% - (var(--cards-per-view, 3) - 1) * 16px) / var(--cards-per-view, 3)) !important`, so on the product page every card is a third of the page wide, at the left. Inside a card the stars are a plain string of ★, and the quote, the name and the city are unstyled text.
- **No product has more than one review.** The seed makes 16 reviews, one for each of the first 16 products (two of those are drafts). The other active products have none and show "0 out of 5 from 0 considered reviews." above "Thoughtful client reviews will appear here soon.".
- The admin (Admin → Reviews) can hide a review and write a store reply. It cannot add a review, and the storefront has no review form.
- `product.rating` and `product.reviewCount` are worked out from the product's published reviews (`synchronizeProductReviewSummary` in `src/lib/admin-repository.ts`). The rating line at the top of the product page and Google's structured data (`aggregateRating` in `src/lib/seo.ts`) use them.
- The homepage has its own review carousel, "Stories of Gemoire" (`src/components/marketing/testimonials.tsx`). It moves a track with a CSS transform and has its own arrows (`.review-arrow`).
- Just above the reviews, "You may also like" is a sliding row of product cards with an arrow on each side (`src/components/commerce/related-carousel.tsx`, commit `df982ce`). The reviews row below it should behave the same way.

## What to build

These points are decided. The client was asked about points 2 and 3 and chose them. I built the change in a copy of the repo at `fb957fd` (`main`), ran a production build and drove it in headless Chrome. Every number in this brief comes from that build.

1. **One row that slides sideways.** Three cards show at a time above 1023px, two from 601px to 1023px and one at 600px and below. These are the homepage carousel's breakpoints. The cards never wrap to a second row.
2. **Every published review of the piece is in the row, newest first.** Today it is the first three in storage order.
3. **A piece with fewer than three reviews gets the row filled to three** with published reviews of other pieces. Those come from active pieces only. Pieces that share a collection with this piece come first, and inside each group the newest review comes first. A piece with three or more reviews of its own gets no others.
4. **Every card says which piece its review is of.** A review of the piece itself has a tag that reads "This piece". A review of another piece has that piece's name in the tag, and the tag is a link to that piece.
5. **The heading says what the row holds.** The eyebrow is "Client reviews" and the heading is "What our clients say". The line under it is one of:
   - "5 out of 5 from 1 review of this piece, followed by reviews of other Gemoire pieces."
   - "3.8 out of 5 from 5 reviews of this piece." (no other pieces in the row)
   - "This piece has no reviews yet. These are reviews of other Gemoire pieces."
   - "Thoughtful client reviews will appear here soon." (the store has no published review at all; no row is shown)
6. **The card looks like the homepage's review card.** From the top: the piece tag, five stars (gold for the rating, grey for the rest), a round badge with the client's initials beside the name and "Melbourne · Verified Purchase", the gold quote mark, the whole review, and the store reply in its oatmeal box when there is one. There is no platform badge and no "Read review" link.
7. **Arrows like those on "You may also like".** A round arrow sits on each end of the row, level with the middle of the cards. They show only while the row is longer than the screen. Previous is disabled at the start and Next at the end. A press moves the row by the cards in view. The row can also be swiped, scrolled sideways and, while it is longer than the screen, scrolled with the arrow keys.
8. **The rating stays the piece's own.** The rating line at the top of the page, `product.rating`, `product.reviewCount` and Google's structured data still count only the piece's own reviews.

Why it is built this way:

- **The fill is labelled.** The client wants the row full, and every product has at most one review. Naming the piece on each card and in the line under the heading keeps the row truthful, and the old heading "Reviews for this piece" would not be.
- **Same collection first.** A shopper looking at a Kavya ring is shown reviews of other Kavya rings before reviews of an Aaria ring.
- **A native scroll row with scroll-snap,** not the homepage's transform track. The server HTML already has every card in one row, swiping needs no JavaScript, and nothing depends on the screen width being known before the page hydrates.
- **It does not move on its own.** The homepage carousel advances every six seconds. A shopper reading a review on a product page should not have it slide away.
- **The whole review is shown.** The homepage cuts a quote at four lines and links to the review elsewhere. The product page is the only place a product review can be read.

### How it looks

Measured on `/products/kavya-emerald-halo`, which has one review of its own:

- **Cards, in order:** "This piece" (Priya Morgan, with a store reply), "Kavya Halo Bloom" (Noah Rao), "Kavya Round Halo" (Isla Bennett, with a store reply).
- **At 1536px** the row is 1208px wide, the full content width. The three cards are 392px wide, 16px apart and all 350.5px tall. The row starts 32px under the heading block. The tag is 28.5px tall and the stars are 12px under it. There are no arrows.
- **Card width** is (row width − the gaps) ÷ the cards in view, at every width:

  | Viewport | Cards in view | Card width | Arrows on this page |
  | --- | --- | --- | --- |
  | 1536 | 3 | 392px | none |
  | 1280 | 3 | 389.3px | none |
  | 1024 | 3 | 304px | none |
  | 1023 | 2 | 463.5px | 44px |
  | 768 | 2 | 336px | 44px |
  | 767 | 2 | 355.5px | 36px |
  | 601 | 2 | 272.5px | 36px |
  | 600 | 1 | 560px | 36px |
  | 375 | 1 | 335px | 36px |
  | 320 | 1 | 280px | 36px |

- **Arrows** are centred on the row's left and right edges, so half of each sits over the card's 24px padding and none of it covers text. They stay on the screen at every width. The 36px arrow has a 44px touch target.
- **At 1023px** one press of Next slides to the third card and disables Next. At 375px each press moves one card.
- **A piece with five reviews** (`/products/aaria-east-west-oval` with my test reviews) shows both arrows at 1536px. One press of Next shows cards three to five and disables Next. A 519-character review makes its card about 544px tall (read from the screenshot), and the other cards in the row are as tall.
- **A 49-letter piece name** wraps to a second line inside its tag. The 16-letter names on the test pages fit on one line at every width down to 320px, and the 20-letter "Aaria East-West Oval" does at 1536px and 375px.

## Traps

I hit each of these. The code below already handles them.

1. **`.review-card` sets its own width with `!important`.** It reads `--cards-per-view` and assumes a 16px gap. Set that variable on the row and keep the row's gap at 16px. A second width rule would fight the first.
2. **`.review-card` has `min-height: 310px` and lifts on hover.** In the row a card is as tall as its text, and it is not a link, so both are switched off. The lift would also be cut off by the scroll box.
3. **`overflow-x: auto` also clips up and down.** The card's shadow would be cut. The track has 4px of block padding and a −4px block margin, which leaves the cards where they were.
4. **The tag cannot sit beside the stars.** That is the homepage layout, and I built it first. At 1024px a card is 304px wide and "KAVYA HALO BLOOM" was cut to "KAVYA HALO BLOO…". The tag has its own line, the stars are under it, and a long name wraps inside the tag.
5. **`.review-quote > span:last-child` clamps the quote to four lines.** The row switches the clamp off.
6. **Arrows that are not needed must not flash.** Three cards fit a wide screen, so the arrows start in the server HTML only when there are more than three cards. With `cards.length > 1` they would show for a moment on every desktop load and then go.
7. **A 44px touch target needs one more pixel.** `inset` on the arrow's `::after` is measured from inside the 1px border. With `calc((var(--arrow) - 44px) / 2)` the target measured 42px. The arrows of "You may also like" have that 42px target; leave them.
8. **`"★".repeat(review.rating)` throws on a negative rating**, and the admin API does not check ratings. The helper rounds the rating and keeps it between 0 and 5.
9. **`storefront.css` and `tests/domain.test.mjs` are CRLF in the working tree.** `.` in a JavaScript regex does not match `\r`. The new tests use `\s*` and `[^}]*`.
10. **React separates text nodes with `<!-- -->` in server HTML.** The line under the heading is built as one string so that it has none. Strip `<!-- -->` before matching any other page HTML.

## The change

Two new files and three edited ones.

| File | Change |
| --- | --- |
| `src/lib/product-reviews.ts` | New. Picks the row's reviews: the piece's own, then the fill. |
| `src/components/commerce/product-reviews.tsx` | New. The section: heading, row, cards and arrows. |
| `src/app/products/[slug]/page.tsx` | Asks for the row and renders the section. |
| `src/app/storefront.css` | Styles for the row, the tag and the arrows. |
| `tests/domain.test.mjs` | Two new tests. |

### How to apply it

The change is on this machine in three forms:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\reviews\scripts\apply.mjs
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\reviews\reference\product-reviews.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\reviews\reference\files\
```

1. **First choice: `node <scripts>\apply.mjs .`** from the repo root. It creates the two new files and makes the edits below by exact text. It keeps each edited file's own line endings and checks everything before it writes anything. If a new file already exists, or any old text is not found exactly once, it prints which one and writes nothing. It reads the new files and the two long blocks from `scripts\new\` and `scripts\blocks\`. I ran it on `fb957fd` and on `c15373f`, the commit before "You may also like" became a carousel.
2. **If the script is gone or stops:** `git apply <patch>`. It applies cleanly to `fb957fd`. On this machine `git apply` writes every file it touches with CRLF. In the working tree `storefront.css` and `tests/domain.test.mjs` are CRLF and `page.tsx` is LF (`git ls-files --eol`), so restore LF on `page.tsx` and on the two new files with `sed -i 's/\r$//' <file>`. The commit is the same either way, because the index stores LF.
3. **If both fail:** make every edit by hand from the sections below. They are the same change.

`files\` holds the five finished files from the `fb957fd` build, for reading only. Do not copy the three edited ones over the repo's files: other work may have changed them since.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The eight points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/product-reviews.ts` (new)

```ts
import type { AdminProduct, Review } from "@/shared/admin-types";

// The reviews row at the bottom of a product page (src/components/commerce/product-reviews.tsx).
// It shows every published review of the piece, newest first. A piece with fewer reviews than
// REVIEW_ROW_MIN gets the row filled with published reviews of other pieces, and each of those
// cards names its piece and links to it.

// One full row on a wide screen.
export const REVIEW_ROW_MIN = 3;

export type ReviewRowCard = {
  id: string;
  name: string;
  city: string;
  // Whole stars, 0 to 5.
  rating: number;
  quote: string;
  reply?: string;
  // Only on a review of another piece.
  piece?: { name: string; href: string };
};

type Piece = Pick<AdminProduct, "id" | "slug" | "name" | "collectionIds" | "status">;

// The piece's own reviews first. The fill comes from active pieces only, those that share a
// collection with this piece first, and newest first inside each group.
export function reviewRow(product: Piece, reviews: readonly Review[], products: readonly Piece[], min = REVIEW_ROW_MIN): ReviewRowCard[] {
  const newestFirst = (a: Review, b: Review) => (a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? 1 : -1);
  const published = reviews.filter(review => review.status === "published");
  const own = published.filter(review => review.productId === product.id).sort(newestFirst);

  const pieces = new Map(products.filter(item => item.id !== product.id && item.status === "active").map(item => [item.id, item]));
  const sharesCollection = (review: Review) => pieces.get(review.productId)!.collectionIds.some(id => product.collectionIds.includes(id));
  const others = published
    .filter(review => pieces.has(review.productId))
    .sort((a, b) => Number(sharesCollection(b)) - Number(sharesCollection(a)) || newestFirst(a, b))
    .slice(0, Math.max(0, min - own.length));

  const card = (review: Review, piece?: Piece): ReviewRowCard => ({
    id: review.id,
    name: review.customerName,
    city: review.city ?? "",
    rating: Math.min(5, Math.max(0, Math.round(Number(review.rating) || 0))),
    quote: review.quote,
    reply: review.reply?.trim() || undefined,
    piece: piece ? { name: piece.name, href: `/products/${encodeURIComponent(piece.slug)}` } : undefined,
  });
  return [...own.map(review => card(review)), ...others.map(review => card(review, pieces.get(review.productId)))];
}
```

### 2. `src/components/commerce/product-reviews.tsx` (new)

It follows `related-carousel.tsx`: the same `sync`, the same `slide`, the same arrow markup. Keep the two components separate. Do not merge them into a shared carousel in this task.

```tsx
"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReviewRowCard } from "@/lib/product-reviews";

// The most cards in view at once (--cards-per-view on .review-row in storefront.css).
const MOST_IN_VIEW = 3;

function initialsOf(name: string) {
  return name.split(" ").filter(Boolean).map(part => part[0]?.toUpperCase() ?? "").slice(0, 2).join("");
}

// The reviews section at the bottom of the product page: one row of review cards that slides
// sideways. Three cards show at a time on a wide screen, two on a tablet and one on a phone.
// The arrows move the row by the cards in view, and it can be swiped or scrolled sideways.
// `cards` comes from reviewRow (src/lib/product-reviews.ts): the piece's own reviews first,
// then reviews of other pieces, which carry `piece`.
export function ProductReviews({ cards, rating }: { cards: ReviewRowCard[]; rating: number }) {
  const trackId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  // Before the row is measured, assume a row longer than a wide screen overflows, so its arrows
  // are in the server HTML and do not appear a moment after the page loads.
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(cards.length > MOST_IN_VIEW);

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

  const own = cards.filter(card => !card.piece).length;
  const lede = own
    ? `${rating} out of 5 from ${own} ${own === 1 ? "review" : "reviews"} of this piece${own < cards.length ? ", followed by reviews of other Gemoire pieces" : ""}.`
    : cards.length ? "This piece has no reviews yet. These are reviews of other Gemoire pieces." : "Thoughtful client reviews will appear here soon.";

  return <section id="reviews" className="section">
    <div className="shell">
      <div className="section-heading"><p className="eyebrow">Client reviews</p><h2>What our clients say</h2><p className="lede">{lede}</p></div>
      {cards.length ? <div className="review-row">
        {/* While the row is longer than the screen it takes focus, so the arrow keys can scroll it. */}
        <div className="review-row-track" id={trackId} ref={trackRef} onScroll={sync} role="group" aria-label="Client reviews" tabIndex={canPrev || canNext ? 0 : undefined}>
          {cards.map(card => <article className="review-card" key={card.id}>
            <div className="review-card-top">
              {card.piece
                ? <Link className="review-platform review-piece" href={card.piece.href}><span className="platform-dot" aria-hidden="true"/><span className="sr-only">Review of </span><span className="review-piece-name">{card.piece.name}</span></Link>
                : <span className="review-platform review-piece"><span className="platform-dot" aria-hidden="true"/><span className="review-piece-name">This piece</span></span>}
              <span className="stars" role="img" aria-label={`${card.rating} out of 5 stars`}>
                {Array.from({ length: 5 }, (_, index) => <span key={index} className={index < card.rating ? "star star--full" : "star"} aria-hidden="true">★</span>)}
              </span>
            </div>
            <div className="review-name-row">
              <span className="review-avatar" aria-hidden="true">{initialsOf(card.name)}</span>
              <span className="review-name-text">
                <cite className="review-name">{card.name}</cite>
                <span className="review-verified">{card.city ? `${card.city} · Verified Purchase` : "Verified Purchase"}</span>
              </span>
            </div>
            <blockquote className="review-quote">
              <span className="review-quote-mark" aria-hidden="true">“</span>
              <span>{card.quote}</span>
            </blockquote>
            {card.reply ? <p className="store-reply"><strong>Store reply</strong><br/>{card.reply}</p> : null}
          </article>)}
        </div>
        {canPrev || canNext ? <>
          <button type="button" className="review-row-arrow review-row-arrow-prev" aria-label="Previous reviews" aria-controls={trackId} disabled={!canPrev} onClick={() => slide(-1)}><span aria-hidden="true">‹</span></button>
          <button type="button" className="review-row-arrow review-row-arrow-next" aria-label="Next reviews" aria-controls={trackId} disabled={!canNext} onClick={() => slide(1)}><span aria-hidden="true">›</span></button>
        </> : null}
      </div> : null}
    </div>
  </section>;
}
```

### 3. `src/app/products/[slug]/page.tsx`

This file is written as long single-line code. Make three exact replacements and leave the rest of each line as it is.

Under `import { ProductDetail } from "@/components/commerce/product-detail";` add:

```tsx
import { ProductReviews } from "@/components/commerce/product-reviews";
import { reviewRow } from "@/lib/product-reviews";
```

Replace:

```tsx
const reviews = adminRepository.list("reviews").filter(review => review.productId === adminProduct.id && review.status === "published").slice(0, 3);
```

with:

```tsx
const reviews = reviewRow(adminProduct, adminRepository.list("reviews"), adminRepository.listProducts());
```

Replace the whole reviews section, from `<section id="reviews" className="section">` to its `</section>`, which is everything between `</section> : null}` (the end of "You may also like") and the final `</>; }`:

```tsx
<section id="reviews" className="section"><div className="shell"><div className="section-heading"><p className="eyebrow">From our clients</p><h2>Reviews for this piece</h2><p className="lede">{product.rating} out of 5 from {product.reviewCount} considered reviews.</p></div><div className="review-carousel">{reviews.length ? reviews.map(review => <article className="review-card" key={review.id}><span className="stars">{"★".repeat(review.rating)}</span><blockquote>“{review.quote}”</blockquote><cite>{review.customerName} · {review.city} · Verified Purchase</cite>{review.reply?.trim() ? <p className="store-reply"><strong>Store reply</strong><br/>{review.reply}</p> : null}</article>) : <p className="lede">Thoughtful client reviews will appear here soon.</p>}</div></div></section>
```

with:

```tsx
<ProductReviews cards={reviews} rating={product.rating}/>
```

The page then calls `adminRepository.listProducts()` twice, once for "You may also like" and once here. That is 49 rows read twice. If you would rather read them once into a variable and use it in both places, do so and say so.

### 4. `src/app/storefront.css`

The file is CRLF. Keep it CRLF and touch nothing else. Add this block right after the homepage carousel's last rule, which is:

```css
@media (max-width: 600px) {
  .review-arrow {
    display: none;
  }
}
```

The block:

```css
/* ===== PRODUCT PAGE REVIEWS =====
   One row of review cards at the bottom of the product page that slides sideways
   (src/components/commerce/product-reviews.tsx). The cards are the homepage's
   .review-card, whose width comes from --cards-per-view: three across on a wide
   screen, two on a tablet, one on a phone. The 16px gap is the one that width
   is worked out with. Arrows sit on the row's left and right edges, level with the
   middle of the cards, and show only while the row is longer than the screen. The
   row can also be swiped or scrolled sideways. */
.review-row {
  --arrow: 44px;
  --cards-per-view: 3;
  position: relative;
}

/* The block padding keeps the cards' shadow inside the scroll box, which would
   otherwise cut it off; the negative margin keeps the cards where they were. */
.review-row-track {
  display: flex;
  gap: 16px;
  margin-block: -4px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  padding-block: 4px;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.review-row-track::-webkit-scrollbar {
  display: none;
}

/* A card here is as tall as its text, and the tallest one sets the row. It is not
   a link, so it does not lift under the mouse as the homepage's does. */
.review-row .review-card {
  min-height: 0;
  scroll-snap-align: start;
}

.review-row .review-card:hover {
  box-shadow: 0 1px 3px rgba(28, 25, 23, .04);
  transform: none;
}

/* The tag that says which piece a review is of has a line of its own, above the
   stars. Beside the stars an ordinary name was cut short on a 1024px screen.
   A name longer than the card wraps inside the tag. */
.review-row .review-card-top {
  align-items: flex-start;
  flex-direction: column;
  gap: 12px;
}

.review-piece {
  line-height: 1.5;
  max-width: 100%;
}

.review-piece .platform-dot {
  flex: 0 0 auto;
}

.review-piece-name {
  overflow-wrap: anywhere;
}

a.review-piece {
  text-decoration: none;
  transition: border-color .3s ease;
}

a.review-piece:hover {
  border-color: var(--cullen-forest);
}

.review-row .stars {
  margin-left: 0;
}

/* The whole review is shown. The homepage card cuts it at four lines. */
.review-row .review-quote > span:last-child {
  display: block;
  overflow: visible;
  overflow-wrap: anywhere;
}

.review-row-arrow {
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
  top: 50%;
  transition: border-color .3s ease, opacity .3s ease, scale .3s ease;
  translate: -50% -50%;
  width: var(--arrow);
  z-index: 2;
}

/* A 44px touch target round the smaller phone arrow. inset is measured from
   inside the 1px border, hence the extra 1px. */
.review-row-arrow::after {
  border-radius: 50%;
  content: "";
  inset: calc((var(--arrow) - 44px) / 2 - 1px);
  position: absolute;
}

.review-row-arrow span {
  margin-top: -4px;
}

.review-row-arrow-prev {
  left: 0;
}

.review-row-arrow-next {
  left: 100%;
}

.review-row-arrow:hover:not(:disabled) {
  border-color: var(--cullen-forest);
  scale: 1.06;
}

.review-row-arrow:disabled {
  cursor: default;
  opacity: .35;
}

@media (max-width: 1023px) {
  .review-row {
    --cards-per-view: 2;
  }
}

/* Below 768px the page has 20px at each side, so a 44px arrow centred on the
   edge of the row would pass the edge of the screen. */
@media (max-width: 767px) {
  .review-row {
    --arrow: 36px;
  }

  .review-row-arrow {
    font-size: 20px;
  }

  .review-row-arrow span {
    margin-top: -3px;
  }
}

@media (max-width: 600px) {
  .review-row {
    --cards-per-view: 1;
  }
}
```

`.review-card`, `.review-card-top`, `.review-platform`, `.platform-dot`, `.stars`, `.star`, `.review-name-row`, `.review-avatar`, `.review-name`, `.review-verified`, `.review-quote`, `.review-quote-mark` and `.store-reply` already exist and are used as they are.

### 5. `tests/domain.test.mjs`

Insert these two tests right after the test "demo seed fulfils the catalogue and operational data contract", before "shared types define the single admin and storefront model". Other briefs add their tests after other tests, so this spot is free. `read` and `storefrontCss` are already defined at the top. The first test imports the helper inside the test, so the import block at the top of the file does not change.

```js
test("a product page lists the piece's own reviews first and fills the row with reviews of other active pieces", async () => {
  const { REVIEW_ROW_MIN, reviewRow } = await import("../src/lib/product-reviews.ts");
  assert.equal(REVIEW_ROW_MIN, 3, "one full row on a wide screen");
  const piece = (id, collectionIds, status = "active") => ({ id, slug: `${id}-slug`, name: `${id} name`, collectionIds, status });
  const review = (id, productId, createdAt, extra = {}) => ({ id, productId, customerName: `${id} client`, city: "Sydney", rating: 5, quote: `${id} quote`, status: "published", createdAt, ...extra });
  const product = piece("ring", ["aaria"]);
  const products = [product, piece("sister", ["aaria", "ready"]), piece("cousin", ["kavya"]), piece("draft", ["aaria"], "draft")];
  const reviews = [
    review("old-own", "ring", "2026-01-01"),
    review("cousin-new", "cousin", "2026-06-01"),
    review("hidden-own", "ring", "2026-05-01", { status: "hidden" }),
    review("sister-old", "sister", "2026-02-01"),
    review("draft-piece", "draft", "2026-07-01"),
    review("gone-piece", "deleted", "2026-07-02"),
    review("new-own", "ring", "2026-03-01", { reply: "  Thank you.  ", rating: 4.4, city: undefined }),
    review("sister-new", "sister", "2026-04-01"),
  ];
  const ids = cards => cards.map(card => card.id);

  const row = reviewRow(product, reviews, products);
  assert.deepEqual(ids(row), ["new-own", "old-own", "sister-new"], "own reviews newest first, then one more to fill the row");
  assert.deepEqual(row[0], { id: "new-own", name: "new-own client", city: "", rating: 4, quote: "new-own quote", reply: "Thank you.", piece: undefined });
  assert.deepEqual(row[2].piece, { name: "sister name", href: "/products/sister-slug" }, "a review of another piece names that piece and links to it");
  assert.deepEqual(ids(reviewRow(product, reviews.filter(item => item.id !== "old-own"), products)), ["new-own", "sister-new", "sister-old"], "a piece from the same collection comes before a newer review of any other piece");
  assert.deepEqual(ids(reviewRow(piece("bare", ["mira"]), reviews, products)), ["cousin-new", "sister-new", "new-own"], "a piece with no reviews shows the newest reviews of other pieces");
  assert.deepEqual(ids(reviewRow(product, reviews, products, 5)), ["new-own", "old-own", "sister-new", "sister-old", "cousin-new"], "hidden reviews and reviews of draft or deleted pieces never fill the row");

  const many = [...reviews, review("own-3", "ring", "2026-08-01"), review("own-4", "ring", "2026-09-01")];
  assert.deepEqual(ids(reviewRow(product, many, products)), ["own-4", "own-3", "new-own", "old-own"], "every review of the piece is shown, and a full row is not filled");
  assert.deepEqual(reviewRow(product, [review("high", "ring", "2026-01-03", { rating: 9 }), review("low", "ring", "2026-01-02", { rating: -2 }), review("none", "ring", "2026-01-01", { rating: "five" })], products).map(card => card.rating), [5, 0, 0], "stars stay between 0 and 5");
  assert.deepEqual(reviewRow(product, reviews.map(item => ({ ...item, status: "hidden" })), products), []);
});

test("product page reviews are one sliding row of cards, three across on a wide screen, with an arrow on each side", () => {
  const page = read("src/app/products/[slug]/page.tsx");
  const section = read("src/components/commerce/product-reviews.tsx");
  assert.match(page, /const reviews = reviewRow\(adminProduct, adminRepository\.list\("reviews"\), adminRepository\.listProducts\(\)\);/, "the page asks for the whole row, not the first three reviews");
  assert.match(page, /<ProductReviews cards=\{reviews\} rating=\{product\.rating\}\/>/);
  assert.doesNotMatch(page, /review-carousel|Reviews for this piece|considered reviews/, "the old stacked cards and their heading are gone");
  assert.match(section, /<section id="reviews" className="section">/, "the rating line at the top of the page links to #reviews");
  assert.match(section, /<div className="review-row-track" id=\{trackId\} ref=\{trackRef\} onScroll=\{sync\} role="group" aria-label="Client reviews" tabIndex=\{canPrev \|\| canNext \? 0 : undefined\}>/, "a row longer than the screen can be scrolled from the keyboard");
  assert.match(section, /\? <Link className="review-platform review-piece" href=\{card\.piece\.href\}>/, "a review of another piece links to that piece");
  assert.match(section, /<span className="review-piece-name">This piece<\/span>/, "a review of the piece itself says so");
  assert.match(section, /own === 1 \? "review" : "reviews"/, "one review is not called 1 reviews");
  assert.match(section, /className="review-row-arrow review-row-arrow-prev" aria-label="Previous reviews" aria-controls=\{trackId\} disabled=\{!canPrev\}/);
  assert.match(section, /className="review-row-arrow review-row-arrow-next" aria-label="Next reviews" aria-controls=\{trackId\} disabled=\{!canNext\}/);

  const css = storefrontCss.replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = selector => css.match(new RegExp(`(?:^|\\n)${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule("\\.review-row"), /--cards-per-view:\s*3;/, "three cards across on a wide screen");
  assert.match(css, /@media \(max-width: 1023px\) \{\s*\.review-row \{\s*--cards-per-view:\s*2;/, "two across on a tablet");
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.review-row \{\s*--cards-per-view:\s*1;/, "one across on a phone");
  const track = rule("\\.review-row-track");
  assert.match(track, /display:\s*flex;/, "the cards sit side by side in one row");
  assert.match(track, /gap:\s*16px;/, "the gap .review-card works its width out with");
  assert.match(track, /overflow-x:\s*auto;/, "the row slides sideways instead of wrapping");
  assert.match(track, /scroll-snap-type:\s*x mandatory;/);
  assert.match(rule("\\.review-row \\.review-card"), /scroll-snap-align:\s*start;/);
  assert.doesNotMatch(rule("\\.review-row \\.review-quote > span:last-child"), /line-clamp/, "the whole review is shown on its product page");
  assert.match(rule("\\.review-row \\.review-card-top"), /flex-direction:\s*column;/, "the piece tag has a line of its own, above the stars");
  assert.doesNotMatch(rule("\\.review-piece") + rule("\\.review-piece-name"), /ellipsis|nowrap|overflow:\s*hidden/, "a piece name wraps inside its tag and is never cut");
});
```

## Leave these as they are

They look related and are not part of this task.

- **Stored data and the seed.** No new field, no migration, no seed change and no seed version bump. The test reviews under "Verify" go into a copy of the database only.
- **The homepage carousel** (`testimonials.tsx`, `.review-viewport`, `.review-track`, `.review-arrow`) and every existing `.review-*` rule. The new rules only add to them under `.review-row`.
- **"You may also like"** (`related-carousel.tsx`, `related-products.ts`, `.related-*`), including its 42px arrow touch target.
- **The rating line at the top of the product page** (`product-detail.tsx`, `.pdp-rating`). It prints five gold stars whatever the rating is, and "1 reviews". Mention it in your report.
- **`src/lib/seo.ts` and the structured data.** No `review` items are added to it.
- **The admin Reviews screen** and its messages.
- **"Verified Purchase".** Today's page prints it on every review and the row does the same. Nothing links a review to an order. Mention it in your report.
- **No new dependency.**
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `fb957fd` or a later commit of `main`, and a clean tree apart from untracked briefs. When I finished, the checkout was on `feat/related-carousel`, which pointed at the same commit as `main`. Other sessions commit in this checkout. If `page.tsx`, `storefront.css` or `tests/domain.test.mjs` is already modified, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point:
   - `grep -c 'className="review-carousel"' "src/app/products/[slug]/page.tsx"` prints 1;
   - `grep -c 'RelatedCarousel products' "src/app/products/[slug]/page.tsx"` prints 1;
   - `grep -rc 'review-row' src/app/storefront.css` prints 0;
   - neither `src/lib/product-reviews.ts` nor `src/components/commerce/product-reviews.tsx` exists.
3. Create `feat/product-reviews-row` from `main`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Because the repo is in a OneDrive folder, the typecheck can take several minutes. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. On `fb957fd` the typecheck is clean and the domain suite has 54 tests with 51 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Those are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus two passing tests: 56 with 53 passing on `fb957fd`, with the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see the named test fail, and undo it. "Row" is the test "a product page lists the piece's own reviews first…" and "Look" is "product page reviews are one sliding row of cards…".

   | File | Change | Test that fails |
   | --- | --- | --- |
   | `product-reviews.ts` | `REVIEW_ROW_MIN = 4` | Row |
   | `product-reviews.ts` | drop `.sort(newestFirst)` from `own` | Row |
   | `product-reviews.ts` | drop `&& item.status === "active"` | Row |
   | `product-reviews.ts` | sort `others` by `newestFirst(a, b)` only | Row |
   | `product-reviews.ts` | `reviews.filter(() => true)` for `published` | Row |
   | `product-reviews.ts` | `rating: review.rating` | Row |
   | `product-reviews.ts` | `reply: review.reply` | Row |
   | `product-reviews.ts` | `.slice(0, min)` for `others` | Row |
   | `page.tsx` | add `.slice(0, 3)` after `reviewRow(…)` | Look |
   | `product-reviews.tsx` | `<section className="section">` without the id | Look |
   | `product-reviews.tsx` | `"reviews"` in place of `own === 1 ? "review" : "reviews"` | Look |
   | `product-reviews.tsx` | "Verified" in place of "This piece" | Look |
   | `product-reviews.tsx` | drop the `tabIndex` from the track | Look |
   | `product-reviews.tsx` | the piece `<Link …>` becomes a `<span>` | Look |
   | `storefront.css` | `.review-row-track` with `display: block` | Look |
   | `storefront.css` | `.review-row-track` with `overflow-x: visible` | Look |
   | `storefront.css` | `.review-row-track` with `gap: 18px` | Look |
   | `storefront.css` | `.review-row` with `--cards-per-view: 4` | Look |
   | `storefront.css` | `--cards-per-view: 2` in the 600px rule | Look |
   | `storefront.css` | drop `scroll-snap-align: start` | Look |
   | `storefront.css` | `-webkit-line-clamp: 4` back on the row's quote | Look |
   | `storefront.css` | drop `flex-direction: column` from `.review-row .review-card-top` | Look |
   | `storefront.css` | `text-overflow: ellipsis; white-space: nowrap` on `.review-piece-name` | Look |

2. **Server.** The checks below save reviews and rename a product. **Run them only against a copy of the database, never against `data/gemoire-admin.db`.** Build and serve an isolated copy, which is what I did:
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s (3112 was taken when I finished). Don't stop a server another session started. Pick a free port; I used 3108.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your five changed files over it.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`. The demo admin session key still works on a local `next start`; only Vercel refuses it.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server checks**, with `fetch` from Node. The admin API needs an admin session cookie: `gemoire_admin_session=<payload>.<signature>`, where the payload is base64url JSON `{ "email": "admin@gemoirejewels.test", "name": "Audit", "role": "Admin" }` and the signature is base64url HMAC-SHA256 of `admin.<payload>` with the key `gemoire-local-demo-session-secret` (`src/lib/admin-auth.ts`). `POST /api/admin/reviews` with `{ "value": <review> }` saves a review, and the same on `products` saves a product.

   Test data, for the copy only. Do not put it in the real database or in the seed.
   - Five reviews of `prod-002` (`aaria-east-west-oval`), all dated January 2026 so that none of them is picked as a fill on another page: a 3-star one with a 519-character quote, a long client name and a long reply; a 5-star "Perfect." with an empty city; a 4-star one whose quote starts with an 84-letter word without a space; a 2-star one; and a 1-star one with `status: "hidden"`.
   - `prod-011` (`kavya-pear-halo`) renamed to "Kavya Pear Halo Signature Diamond Engagement Ring".

   Then:
   - `/products/kavya-emerald-halo`: eyebrow "Client reviews", heading "What our clients say", and the line "5 out of 5 from 1 review of this piece, followed by reviews of other Gemoire pieces.". Three cards: "This piece" (Priya Morgan, "Melbourne · Verified Purchase", `aria-label="5 out of 5 stars"`, the store reply "Thank you for trusting us with such a meaningful piece."), then a link to `/products/kavya-halo-bloom` (Noah Rao), then a link to `/products/kavya-round-halo` (Isla Bennett).
   - A fill card's tag is exactly `<a class="review-platform review-piece" href="/products/kavya-halo-bloom"><span class="platform-dot" aria-hidden="true"></span><span class="sr-only">Review of </span><span class="review-piece-name">Kavya Halo Bloom</span></a>`.
   - With three cards the server HTML has no `.review-row-arrow` and no `tabindex` on `.review-row-track`. The track has `role="group"` and `aria-label="Client reviews"`.
   - `review-carousel`, "Reviews for this piece" and "considered reviews" are nowhere on the page. The rating line at the top still has `<a href="#reviews">1 reviews</a>`.
   - `/products/aaria-east-west-oval`: five cards, all "This piece", in the order Elliot Bennett, Harriet Okonkwo-Lindqvist, Dev, Tomasz Wiśniewski, Lena Marsh, with 5, 3, 5, 4 and 2 gold stars. The line is "3.8 out of 5 from 5 reviews of this piece.". The long quote is whole. "Dev" has "Verified Purchase" with no city. The hidden review is nowhere in the page. Both arrows are in the server HTML with Previous `disabled`, and the track has `tabindex="0"`. The Product node in the `application/ld+json` script has `aggregateRating` 3.8 from 5 reviews.
   - `/products/mira-three-stone` (no reviews, and none in its collection): "This piece has no reviews yet. These are reviews of other Gemoire pieces.", then links to `aaria-east-west-oval`, `aaria-bezel-light` and `aaria-pear-poise`, the three newest reviews of active pieces. `/products/gold-initials-charm`, which is in no collection, has the same three. `/products/aaria-cathedral-oval` (no reviews, but its collection has some) has those three too, because they are the newest in Aaria.
   - "The whole experience felt unhurried", the newest review in the store, is on none of these pages. Its piece, Aaria Classic Solitaire, is a draft.
   - `/products/kavya-halo-bloom`: "This piece", then Kavya Round Halo, then the renamed piece with its full name.
   - `/`: "Stories of Gemoire" is there with at least 16 `.review-card` articles and no `review-row`.
   - Hide every review through the API and load `/products/kavya-emerald-halo`: the heading, the line "Thoughtful client reviews will appear here soon." and no `.review-row`. Put every review back and check that the page is as it was.

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse, key and touch events. These cost me time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before you measure or click.
   - The sticky header can sit over the thing you click. I hid `.site-header` with `visibility: hidden`.
   - Load each page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.
   - `html` and `body` have `overflow-x: clip`, so compare element rects with the card, the row and the viewport, not only `scrollWidth`.
   - A slide can stand still for a moment before it starts. Read `scrollLeft` until it has been the same three times in a row.
   - `Input.synthesizeScrollGesture` does not move a scroll-snap row in headless Chrome. Send `Input.dispatchTouchEvent` `touchStart`, a run of `touchMove` and `touchEnd`.
   - A screenshot with a clip beyond the viewport can leave the page scrolled somewhere else, and taken right after a slide it can show the row part-way. Wait 1.5 seconds after a slide and scroll back to the section after each screenshot.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first. Enter needs `text: "\r"` in `Input.dispatchKeyEvent`.

   At each of 1536, 1280, 1024, 1023, 901, 900, 768, 767, 601, 600, 480, 390, 375, 360 and 320, on `/products/kavya-emerald-halo` (three cards) and `/products/aaria-east-west-oval` (five cards):
   - every card starts at the same height, so there is one row;
   - the cards are 3, 2 or 1 across (the table under "How it looks"), 16px apart and equally tall;
   - the row spans the page's content width and does not scroll up and down;
   - no part of a card passes the card; the tag is 12px above the stars, both 25px in from the card's left edge; no piece name is cut; the whole review is shown;
   - the arrows are there exactly when there are more cards than fit, and only then does the track have `tabindex="0"`;
   - when they are there: 44px wide (36px at 767 and below), round, centred on the row's edges and on the middle of the cards, on the screen, with a 44px `::after`, Previous disabled and Next not.

   Then:
   - At 1536 on the three-card page, add `<style>.review-row-track{display:block}</style>`: the cards stack, so the one-row check can fail. Remove it.
   - "You may also like" above is still one row of product cards.
   - A card under the mouse keeps `transform: none` and its shadow.
   - Three cards at 1023: Next slides one card to the end and is then disabled; Previous slides back to 0.
   - Three cards at 375: each press of Next moves one card; a finger dragged 250px to the left moves the row and it stops with a card at its left edge.
   - At 1023, focus the track and press Right: the row scrolls. Focus Next and press Enter: the row slides.
   - With `prefers-reduced-motion: reduce`, a press of Next puts the row in its place within 60ms.
   - Five cards at 1536: Next shows cards three to five and is then disabled; Previous returns to 0. At 375: four presses reach the last card.
   - Five cards: the long client name is cut with an ellipsis inside its card, and the store reply ends 25px above the bottom of its card.
   - `/products/mira-three-stone`: a click on the first card's tag opens `/products/aaria-east-west-oval`.
   - `/products/kavya-halo-bloom` at 1536, 1024, 768, 375 and 320: the 49-letter name wraps inside its tag and is whole.
   - A focused arrow keeps `border-radius: 50%` and shows a focus ring.
   - No uncaught errors and no `console.error` on any of the four pages. Install the listener with `Page.addScriptToEvaluateOnNewDocument` before the load, or you miss errors during hydration.

5. **Screenshots to take and look at:**
   - the reviews section of `/products/kavya-emerald-halo` at 1536, 1024, 768, 375 and 320, and at 375 after one press of Next;
   - the section of `/products/aaria-east-west-oval` at 1536, 1024, 768, 375 and 320, and at 1536 after one press of Next;
   - the section of `/products/mira-three-stone` at 1536 and 375;
   - the section of `/products/kavya-halo-bloom` at 1536, 1024, 375 and 320, and at 1023 with Next focused.

   The cards should look like the homepage's "Stories of Gemoire" cards, sit in one row, and name their piece in full.

My scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\reviews\scripts\`:
- `apply.mjs`: the edits.
- `api-checks.mjs`: step 3. It saves the test data first, so it can be run again.
- `probe.mjs`: step 4 and the screenshots. Run it after `api-checks.mjs`. It imports the driver `..\..\sub\cdp3.mjs`.
- `mutate.mjs`: the table in step 1.
- `reset-copy.mjs` and `make-patch.mjs`: how I put a copy back to a commit and made the patch.

```
node apply.mjs <absolute path of the repo or a copy>
ORIGIN=http://localhost:<port> node api-checks.mjs
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node probe.mjs
node mutate.mjs <absolute path of a copy that has the change>
```

They print one JSON line per step. My output is in `..\reference\`: `api.log` ends with 27 passes and 0 failures, `probe.log` with 705 and 0, `mutate.log` with 23 of 23 caught. The screenshots are in `shots\`. Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix a command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script. Don't run `mutate.mjs` on a folder while it is being built: it edits files and puts them back.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome, including Safari's scroll-snap and its hidden scrollbar;
- a real phone;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel.

## Commit

One commit with the five files. The two new files are untracked, so add them first, then commit by path, which leaves out whatever else is staged:

```
git add -- src/lib/product-reviews.ts src/components/commerce/product-reviews.tsx
git commit -m "feat: show product page reviews as one sliding row of cards, filled with reviews of other pieces" -- src/lib/product-reviews.ts src/components/commerce/product-reviews.tsx "src/app/products/[slug]/page.tsx" src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 5 files changed, 373 insertions and 1 deletion: `storefront.css` 164 and 0, `product-reviews.tsx` 94 and 0, `tests/domain.test.mjs` 63 and 0, `product-reviews.ts` 49 and 0, `page.tsx` 3 and 1. On top of `fb957fd`, `git rev-parse "HEAD^{tree}"` prints `d1a60aecd6c93a995c3d0b7427f0f02b3642efab`. If the stat shows thousands of lines for `storefront.css` or the test file, your editor rewrote the line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the measured result of each check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **Reviews are now one row of cards:** three across on a computer, two on a tablet, one on a phone, with arrows and swipe for the rest.
- **The row is filled with reviews of other pieces, as the client chose.** Every product has at most one review today, so a product page shows its own review and two others, or three others. Each card names its piece, and a card of another piece links to it. The heading is now "What our clients say", because "Reviews for this piece" would no longer be true.
- **The rating is still the piece's own.** The line under the heading, the rating at the top of the page and what Google is told count only the reviews of that piece.
- **The row can only fill with a piece's own reviews once it has three.** The admin can hide a review and reply to it, but it cannot add one, and the site has no review form. Adding reviews is a separate piece of work.
- **Every review of a piece is shown now,** not only three, and in full. A very long review makes the whole row taller. A "Read more" link would be a follow-up.
- **To take a review out of every row,** hide it in Admin → Reviews.
- **On Vercel the admin database is temporary** (`src/lib/sqlite-storage.ts`, `VERCEL === "1"`). A reply or a hidden review saved in the live admin is lost when the instance restarts.
- **"Verified Purchase" is printed on every review,** as before. Nothing in the site ties a review to an order, so the client should confirm that the wording is true for every review they publish.
- **The headings are my wording:** "Client reviews", "What our clients say", "This piece" and the three lines under the heading. They are easy to change.
- **Not changed:** the homepage's "Stories of Gemoire" carousel. The rating line at the top of a product page still prints five gold stars for any rating and "1 reviews" for one review.
