# Codex prompt: a "Share this product" row under the Add to cart button

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> Shop App and other payment options and share this product
> Need to add Buy with Shop App, and other payment options, and also share this with other social media section below Add to cart button
> Reference: (ourosjewels.com)

Two screenshots came with it. They are not in the repo.

- The live product page (`/products/kavya-emerald-halo?metal=Platinum`): a red box marks the empty space between the Add to cart button and the Delivery estimator.
- The reference site: under its Add to Cart button there is a purple "Buy with Shop" button with a "More payment options" link, then a bordered row that reads "Share this product:" followed by six round icon buttons (link, WhatsApp, Facebook, Instagram, LinkedIn, Pinterest).

The note asks for three things. **This brief covers one of them: the "Share this product" row.**

- The "Buy with Shop" button is Shopify's Shop Pay. It is a payment integration and has its own brief, `codex-prompt-shop-pay.md`. Do not build any part of it here.
- The "More payment options" link: the site owner decided to leave it out.

## What the site does today

- `src/components/commerce/product-detail.tsx` is the client component for the product page. It is written as long single lines. One line holds the Add to cart row (`<div className="pdp-buttons">`, the button and the heart), then eight spaces, then the Delivery estimator (`<div className="delivery-estimator">`).
- Nothing on the site shares a page. The six social links in the footer are placeholders that point at `#top`.
- `SITE_ORIGIN` in `src/shared/site-config.ts` is the site's public address. It comes from `NEXT_PUBLIC_SITE_URL` and falls back to `https://gemoirejewels.example` when that is not set.
- Product pictures are Unsplash addresses in the seed data. A picture the admin uploads is stored as a `data:` URL.

## What to build

These points are decided. I built this change in a copy of the repo at `fb957fd` (`main`), ran a production build and drove it in headless Chrome. The numbers in this brief are from that build.

1. **A row between the Add to cart row and the Delivery estimator.** It is a white box with a thin border and rounded corners, like the engraving box. It reads "Share this product:" and then has round outlined icon buttons.
2. **Six controls, in this order:** Copy link, WhatsApp, Facebook, LinkedIn, Pinterest, and "More ways to share".
3. **"More ways to share" opens the device's own share sheet** (`navigator.share`). It is rendered only in a browser that has one. The server HTML has the first five.
4. **No Instagram button.** Instagram has no address a website can open to share a link. On a phone, the device's share sheet lists Instagram, which is why point 3 exists.
5. **What is shared is the product's own address**, `<origin>/products/<slug>`, without `?metal=` or any other query. The origin is the address the shopper is on (`window.location.origin`), so the link is right even where `NEXT_PUBLIC_SITE_URL` is not set.
6. **The text that goes with it is "<product name> from GEMOIRE".** WhatsApp gets the text and then the link. Pinterest gets the link, the text as the description, and the product's first picture when that picture is a web address.
7. **WhatsApp, Facebook, LinkedIn and Pinterest are real links** that open in a new tab with `rel="noopener noreferrer"`. The product page stays where it is.
8. **Copy link puts the address on the clipboard.** For 2.5 seconds the button shows a tick in forest green, and a small dark tag under it reads "Link copied". The tag floats, so nothing on the page moves. Screen readers hear it through `role="status"`. On a page that is not https the browser gives no clipboard, so it copies through a hidden text field. If that fails too, the tag reads "Could not copy the link".
9. **Each button is a 36px circle with a 44px touch area.** The buttons are 8px apart, so the touch areas meet and do not overlap.
10. **When the column is too narrow for the label and the buttons on one line, the buttons go under the label.** The buttons themselves always stay on one line, down to a 320px phone.

Why it is built this way:

- **Links, not `window.open`.** A link can be opened in a new tab, copied or middle-clicked, and it works before the page's script has loaded.
- **The address without the metal.** Every share of a piece is then the same link, and it is the page's canonical address.
- **The origin from the browser.** With only `SITE_ORIGIN`, a deployment that has no `NEXT_PUBLIC_SITE_URL` would share `https://gemoirejewels.example/...` links and nobody would notice.
- **The five networks are the reference's six without Instagram.** The reference has no X and no email button, so there are none here.
- **Icons are inline SVG paths from Bootstrap Icons (MIT licence).** No icon package is added.

### How it looks

Measured on `/products/kavya-emerald-halo?metal=Platinum`, with six controls.

| Viewport | Row width | Row height | Label |
| --- | --- | --- | --- |
| 1536 | 518.4px | 58px | beside the buttons |
| 1280 | 514.8px | 58px | beside the buttons |
| 1024 | 399.6px | 85.2px | above the buttons |
| 901 | 344.3px | 85.2px | above the buttons |
| 900 | 820px | 58px | beside the buttons |
| 768 | 688px | 58px | beside the buttons |
| 767 | 727px | 58px | beside the buttons |
| 480 | 440px | 58px | beside the buttons |
| 390 | 350px | 85.2px | above the buttons |
| 375 | 335px | 85.2px | above the buttons |
| 360 | 320px | 85.2px | above the buttons |
| 320 | 280px | 85.2px | above the buttons |

- The row is exactly as wide as the Add to cart row above it. It starts 14px under that row and ends 22px above the Delivery estimator.
- Every button is 36px by 36px with a 16px icon in its centre. The gap between buttons is 8px.
- Under the mouse, a button's border and icon turn forest green (`rgb(27, 56, 43)`).
- After a copy, the tag is 6px under the copy button and starts at the button's left edge. It is 23px tall, 73.9px wide for "Link copied" and 132.5px for "Could not copy the link". It lies over the row's bottom padding and the gap below the row, and ends 4px above the Delivery estimator. At every width in the table the row keeps its height, the estimator stays where it was, and the tag is inside the screen.

## Traps

I hit each of these. The code below already handles them.

1. **`SITE_ORIGIN` is `https://gemoirejewels.example` when `NEXT_PUBLIC_SITE_URL` is not set.** The component starts with it, so the server HTML and the first client render match, and switches to `window.location.origin` in an effect.
2. **The site's focus ring squares corners.** `:focus-visible { border-radius: 4px }` in `globals.css` applies to everything. The block has `.share-product-button:focus-visible { border-radius: 50% }`.
3. **Six buttons and their gaps are 256px.** A 320px phone leaves the row 250px with 14px of side padding, and the sixth button dropped to a second line. Below 360px the row has 10px of side padding.
4. **"Link copied" as text inside the row pushed the page down on phones.** There the label is above the buttons, so the text took a third line and pushed the estimator down for 2.5 seconds. The message is now a tag that hangs from the copy button's list item with `position: absolute`.
5. **A `data:` picture must not go to Pinterest.** It would put the whole image in the address. `shareTargets` sends `media` only for an `http` or `https` picture.
6. **`navigator.clipboard` exists only on https and on localhost.** On the LAN address that `next start` prints (`http://192.168.x.x:port`) it is undefined, and the fallback runs.
7. **`navigator.share` is decided after the page runs.** If the sixth button were in the first render, the server HTML and the client would differ and React would warn.
8. **Closing the share sheet rejects the promise** with an `AbortError`. It is caught, or it shows up as an unhandled rejection.
9. **Facebook's share address answers 400 to curl.** It works in a browser. Check the four addresses in Chrome, not with `curl`.
10. **Headless Chrome needs the clipboard permission** before `navigator.clipboard.readText()` works in a check: `Browser.grantPermissions` with `clipboardReadWrite` and `clipboardSanitizedWrite` for the origin.
11. **A screenshot clip is in page coordinates.** `getBoundingClientRect()` is in viewport coordinates, so add `scrollX` and `scrollY`.
12. **Git Bash drops backslashes** in heredocs and in `node -e '…'`. A regex I passed that way lost its escapes. Write files with your file tool.
13. **`git archive` writes CRLF** for the files this repo keeps as CRLF in the working tree. A script that edits them has to accept both line endings.
14. **Other sessions commit in this checkout.** `HEAD` moved while I worked. Check the branch and `HEAD` again right before you branch and right before you commit.

## The change

Three files edited, two new.

| File | Change |
| --- | --- |
| `src/lib/share-links.ts` | New. The shared address, the text, and where each button sends the shopper. |
| `src/components/commerce/share-product.tsx` | New. The row. |
| `src/components/commerce/product-detail.tsx` | One import and one element. |
| `src/app/storefront.css` | One new block. |
| `tests/domain.test.mjs` | Two new tests. |

### How to apply it

The change is on this machine in three forms:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\scripts\share\apply.mjs
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\reference\share\share-product.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\reference\share\files\
```

1. **First choice: `node <scripts>\apply.mjs .`** from the repo root. It creates the two new files and makes the edits below by exact text. It keeps each file's own line endings and checks everything before it writes anything. If an old text is not found exactly once, or a new file already exists, it prints which one and writes nothing. It reads the new code from the `blocks` folder beside it. I ran it on a copy of `fb957fd`.
2. **If the script is gone or stops:** use the patch. `git apply --check` passes on `fb957fd`. On this machine `git apply` writes every file it touches with CRLF. Check `git ls-files --eol` before and after, and restore LF where a file had it with `sed -i 's/\r$//' <file>`. The commit is the same either way, because the index stores LF.
3. **If both fail:** make every edit by hand from the sections below. They are the same change.

`files\` holds the five finished files, for reading only. Do not copy them over the repo's files: other work may have changed them since.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The ten points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/lib/share-links.ts` (new)

```ts
// "Share this product" on the product page (src/components/commerce/share-product.tsx):
// the address that is shared, and where each button sends the shopper.

export type ShareTarget = { id: "whatsapp" | "facebook" | "linkedin" | "pinterest"; label: string; href: string };

// The product's own address, without the metal or any other query, so every share of a piece is the same link.
export function productShareUrl(origin: string, slug: string) {
  return `${origin.replace(/\/+$/, "")}/products/${encodeURIComponent(slug)}`;
}

export function productShareTitle(name: string) {
  return `${name} from GEMOIRE`;
}

// Instagram is not here: it has no address a website can open to share a link.
// Pinterest gets the picture only when it is a web address; an image the admin uploaded is a data: URL.
export function shareTargets({ url, title, image }: { url: string; title: string; image?: string }): ShareTarget[] {
  const address = encodeURIComponent(url);
  const media = image && /^https?:\/\//i.test(image) ? `&media=${encodeURIComponent(image)}` : "";
  return [
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
    { id: "facebook", label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${address}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${address}` },
    { id: "pinterest", label: "Pinterest", href: `https://www.pinterest.com/pin/create/button/?url=${address}${media}&description=${encodeURIComponent(title)}` },
  ];
}
```

The file imports nothing, so `node --test` can load it directly.

### 2. `src/components/commerce/share-product.tsx` (new)

```tsx
"use client";

import { useEffect, useId, useRef, useState } from "react";
import { productShareTitle, productShareUrl, shareTargets, type ShareTarget } from "@/lib/share-links";
import { SITE_ORIGIN } from "@/shared/site-config";

// Icon shapes are from Bootstrap Icons (MIT licence), drawn on a 16 by 16 grid.
const icons: Record<ShareTarget["id"] | "link" | "copied" | "more", string> = {
  link: "M4.715 6.542 3.343 7.914a3 3 0 1 0 4.243 4.243l1.828-1.829A3 3 0 0 0 8.586 5.5L8 6.086a1 1 0 0 0-.154.199 2 2 0 0 1 .861 3.337L6.88 11.45a2 2 0 1 1-2.83-2.83l.793-.792a4 4 0 0 1-.128-1.287zM6.586 4.672A3 3 0 0 0 7.414 9.5l.775-.776a2 2 0 0 1-.896-3.346L9.12 3.55a2 2 0 1 1 2.83 2.83l-.793.792c.112.42.155.855.128 1.287l1.372-1.372a3 3 0 1 0-4.243-4.243z",
  copied: "M13.854 3.646a.5.5 0 0 1 0 .708l-7 7a.5.5 0 0 1-.708 0l-3.5-3.5a.5.5 0 1 1 .708-.708L6.5 10.293l6.646-6.647a.5.5 0 0 1 .708 0",
  whatsapp: "M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232",
  facebook: "M16 8.049c0-4.446-3.582-8.05-8-8.05C3.58 0-.002 3.603-.002 8.05c0 4.017 2.926 7.347 6.75 7.951v-5.625h-2.03V8.05H6.75V6.275c0-2.017 1.195-3.131 3.022-3.131.876 0 1.791.157 1.791.157v1.98h-1.009c-.993 0-1.303.621-1.303 1.258v1.51h2.218l-.354 2.326H9.25V16c3.824-.604 6.75-3.934 6.75-7.951",
  linkedin: "M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zm-1.2-8.212c.837 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248S2.4 3.226 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z",
  pinterest: "M8 0a8 8 0 0 0-2.915 15.452c-.07-.633-.134-1.606.027-2.297.146-.625.938-3.977.938-3.977s-.239-.479-.239-1.187c0-1.113.645-1.943 1.448-1.943.682 0 1.012.512 1.012 1.127 0 .686-.437 1.712-.663 2.663-.188.796.4 1.446 1.185 1.446 1.422 0 2.515-1.5 2.515-3.664 0-1.915-1.377-3.254-3.342-3.254-2.276 0-3.612 1.707-3.612 3.471 0 .688.265 1.425.595 1.826a.24.24 0 0 1 .056.23c-.061.252-.196.796-.222.907-.035.146-.116.177-.268.107-1-.465-1.624-1.926-1.624-3.1 0-2.523 1.834-4.84 5.286-4.84 2.775 0 4.932 1.977 4.932 4.62 0 2.757-1.739 4.976-4.151 4.976-.811 0-1.573-.421-1.834-.919l-.498 1.902c-.181.695-.669 1.566-.995 2.097A8 8 0 1 0 8 0",
  more: "M13.5 1a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M11 2.5a2.5 2.5 0 1 1 .603 1.628l-6.718 3.12a2.5 2.5 0 0 1 0 1.504l6.718 3.12a2.5 2.5 0 1 1-.488.876l-6.718-3.12a2.5 2.5 0 1 1 0-3.256l6.718-3.12A2.5 2.5 0 0 1 11 2.5m-8.5 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3m11 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3",
};

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d={icons[name]}/></svg>;
}

// For a page that is not on https, where the browser gives no clipboard.
function copyWithSelection(text: string) {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { copied = false; }
  field.remove();
  return copied;
}

// "Share this product" under the Add to cart button: copy the link, four places to post it,
// and, where the browser has one, the device's own share sheet (which is how Instagram is reached).
export function ShareProduct({ slug, name, image }: { slug: string; name: string; image?: string }) {
  const labelId = useId();
  // The server only knows the configured site address. Once the page runs, the address the shopper is on is used.
  const [origin, setOrigin] = useState(SITE_ORIGIN);
  const [canShare, setCanShare] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
    return () => clearTimeout(copyTimer.current);
  }, []);

  const url = productShareUrl(origin, slug);
  const title = productShareTitle(name);

  async function copyLink() {
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { copied = copyWithSelection(url); }
    setCopyState(copied ? "copied" : "failed");
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopyState("idle"), 2500);
  }

  // Closing the share sheet without choosing anything rejects the promise. That is not an error.
  const shareWithDevice = () => { void navigator.share({ title, text: title, url }).catch(() => undefined); };

  return <div className="share-product">
    <span className="share-product-label" id={labelId}>Share this product:</span>
    <ul className="share-product-list" aria-labelledby={labelId}>
      <li className="share-product-copy"><button type="button" className={`share-product-button${copyState === "copied" ? " copied" : ""}`} aria-label="Copy link" title="Copy link" onClick={copyLink}><Icon name={copyState === "copied" ? "copied" : "link"}/></button><span className="share-product-status" role="status">{copyState === "copied" ? "Link copied" : copyState === "failed" ? "Could not copy the link" : ""}</span></li>
      {shareTargets({ url, title, image }).map(target => <li key={target.id}><a className="share-product-button" href={target.href} target="_blank" rel="noopener noreferrer" aria-label={`Share on ${target.label}`} title={`Share on ${target.label}`}><Icon name={target.id}/></a></li>)}
      {canShare ? <li><button type="button" className="share-product-button" aria-label="More ways to share" title="More ways to share" onClick={shareWithDevice}><Icon name="more"/></button></li> : null}
    </ul>
  </div>;
}
```

### 3. `src/components/commerce/product-detail.tsx`

Two exact edits. The rest of each long line stays as it is.

After the line

```tsx
import { MetalSwatches } from "./metal-swatches";
```

add

```tsx
import { ShareProduct } from "./share-product";
```

Then put the row right before the Delivery estimator. Replace the eight spaces and the opening tag

```tsx
        <div className="delivery-estimator">
```

with

```tsx
<ShareProduct slug={product.slug} name={product.name} image={gallery[0]?.src}/>        <div className="delivery-estimator">
```

The row goes before the estimator, not straight after the Add to cart row, on purpose. The Shop Pay brief puts its button straight after the Add to cart row. Whichever change lands first, the order on the page is: Add to cart, Buy with Shop, Share this product, Delivery estimator.

`gallery[0]` is the product's primary picture.

### 4. `src/app/storefront.css`

The file is CRLF in the working tree. Keep it CRLF and touch nothing else. Insert this block right above the line `.delivery-estimator {`.

```css
/* ===== SHARE THIS PRODUCT =====
   A row under the Add to cart button (src/components/commerce/share-product.tsx):
   a label, then round outlined buttons that copy the product's link or post it.
   A button is 36px with a 44px touch area, and the buttons are 8px apart, so the
   touch areas meet and never overlap. The buttons drop under the label when the
   column is too narrow for both. */
.share-product {
  align-items: center;
  background: white;
  border: 1px solid var(--cullen-border);
  border-radius: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-top: 14px;
  padding: 10px 14px;
}

.share-product-label {
  color: var(--cullen-muted);
  font-size: 12px;
}

.share-product-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.share-product-button {
  align-items: center;
  background: white;
  border: 1px solid var(--cullen-border);
  border-radius: 50%;
  color: var(--cullen-charcoal);
  display: flex;
  height: 36px;
  justify-content: center;
  padding: 0;
  position: relative;
  transition: border-color .3s ease, color .3s ease;
  width: 36px;
}

.share-product-button::after {
  border-radius: 50%;
  content: "";
  inset: -5px;
  position: absolute;
}

/* The site's focus ring squares the corners of whatever it is on. */
.share-product-button:focus-visible {
  border-radius: 50%;
}

.share-product-button:hover,
.share-product-button.copied {
  border-color: var(--cullen-forest);
  color: var(--cullen-forest);
}

/* "Link copied", in a small dark tag under the copy button. It floats over the row's
   bottom padding and the gap below the row, so nothing on the page moves. */
.share-product-copy {
  position: relative;
}

.share-product-status {
  background: var(--cullen-charcoal);
  border-radius: 6px;
  color: white;
  font-size: 11px;
  left: 0;
  line-height: 1;
  padding: 6px 8px;
  pointer-events: none;
  position: absolute;
  top: calc(100% + 6px);
  white-space: nowrap;
  z-index: 2;
}

.share-product-status:empty {
  display: none;
}

/* Six 36px buttons and their gaps are 256px. A 320px phone leaves the row 250px
   with the usual padding, so there it gets less. */
@media (max-width: 359px) {
  .share-product {
    padding-inline: 10px;
  }
}
```

### 5. `tests/domain.test.mjs`

Insert these two tests right before the test "authentication uses a protected httpOnly session cookie". `read` and `storefrontCss` are already defined at the top. The first test imports the module inside the test, so the import block at the top of the file does not change.

```js
test("a shared product link is the product's own address, and each share button opens the right place with it", async () => {
  const { productShareTitle, productShareUrl, shareTargets } = await import("../src/lib/share-links.ts");
  assert.equal(productShareUrl("https://gemoire.example/", "kavya-emerald-halo"), "https://gemoire.example/products/kavya-emerald-halo", "no doubled slash and no query");
  assert.equal(productShareUrl("http://localhost:3000", "a b&c"), "http://localhost:3000/products/a%20b%26c");
  assert.equal(productShareTitle("Kavya Emerald Halo"), "Kavya Emerald Halo from GEMOIRE");
  const url = "https://gemoire.example/products/kavya-emerald-halo";
  const title = "Kavya & Co Halo from GEMOIRE";
  const targets = shareTargets({ url, title, image: "https://images.unsplash.com/photo-1?w=900&q=80" });
  assert.deepEqual(targets.map(target => target.id), ["whatsapp", "facebook", "linkedin", "pinterest"], "the order of the buttons; Instagram cannot take a link from a website");
  const byId = Object.fromEntries(targets.map(target => [target.id, new URL(target.href)]));
  assert.equal(byId.whatsapp.origin + byId.whatsapp.pathname, "https://wa.me/");
  assert.equal(byId.whatsapp.searchParams.get("text"), `${title} ${url}`, "the name, then the link, survive the encoding");
  assert.equal(byId.facebook.origin + byId.facebook.pathname, "https://www.facebook.com/sharer/sharer.php");
  assert.equal(byId.facebook.searchParams.get("u"), url);
  assert.equal(byId.linkedin.origin + byId.linkedin.pathname, "https://www.linkedin.com/sharing/share-offsite/");
  assert.equal(byId.linkedin.searchParams.get("url"), url);
  assert.equal(byId.pinterest.origin + byId.pinterest.pathname, "https://www.pinterest.com/pin/create/button/");
  assert.equal(byId.pinterest.searchParams.get("url"), url);
  assert.equal(byId.pinterest.searchParams.get("media"), "https://images.unsplash.com/photo-1?w=900&q=80");
  assert.equal(byId.pinterest.searchParams.get("description"), title);
  for (const target of targets) assert.doesNotMatch(target.href, /[ &]Co |&q=80/, `${target.id}: the name and the picture address are encoded, not pasted in`);
  for (const image of [undefined, "", "data:image/png;base64,AAAA", "/uploads/ring.jpg"]) {
    const pinterest = new URL(shareTargets({ url, title, image }).at(-1).href);
    assert.equal(pinterest.searchParams.has("media"), false, `no picture is sent for ${image}`);
    assert.equal(pinterest.searchParams.get("description"), title);
  }
});

test("the product page has a Share this product row between the Add to cart button and the delivery estimator", () => {
  const detail = read("src/components/commerce/product-detail.tsx");
  const share = read("src/components/commerce/share-product.tsx");
  assert.match(detail, /aria-pressed=\{saved\}[^\n]*<\/button><\/div>[^\n]*<ShareProduct slug=\{product\.slug\} name=\{product\.name\} image=\{gallery\[0\]\?\.src\}\/>\s*<div className="delivery-estimator">/, "after the Add to cart row, before the delivery estimator");
  assert.equal(detail.split("<ShareProduct ").length - 1, 1);
  assert.match(share, /<span className="share-product-label" id=\{labelId\}>Share this product:<\/span>/);
  assert.match(share, /<ul className="share-product-list" aria-labelledby=\{labelId\}>/);
  assert.match(share, /aria-label="Copy link" title="Copy link" onClick=\{copyLink\}/);
  assert.match(share, /await navigator\.clipboard\.writeText\(url\); copied = true; \} catch \{ copied = copyWithSelection\(url\); \}/, "a page that is not on https still copies");
  assert.match(share, /shareTargets\(\{ url, title, image \}\)\.map\(target => <li key=\{target\.id\}><a className="share-product-button" href=\{target\.href\} target="_blank" rel="noopener noreferrer" aria-label=\{`Share on \$\{target\.label\}`\}/, "real links that open in a new tab and hand the new page no window.opener");
  assert.match(share, /useState\(SITE_ORIGIN\)/);
  assert.match(share, /setOrigin\(window\.location\.origin\);/, "the address the shopper is on, not only the configured one");
  assert.match(share, /\{canShare \? <li><button type="button" className="share-product-button" aria-label="More ways to share"/, "the device's share sheet only where the browser has one");
  assert.match(share, /void navigator\.share\(\{ title, text: title, url \}\)\.catch\(\(\) => undefined\);/, "closing the share sheet is not an error");
  assert.match(share, /<li className="share-product-copy"><button [^\n]*<\/button><span className="share-product-status" role="status">\{copyState === "copied" \? "Link copied" : copyState === "failed" \? "Could not copy the link" : ""\}<\/span><\/li>/, "the message hangs from the copy button");
  const css = storefrontCss.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = selector => {
    const found = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
    assert.ok(found, `missing ${selector}`);
    return found[1];
  };
  for (const declaration of ["display: flex;", "flex-wrap: wrap;", "margin-top: 14px;"]) assert.ok(rule(".share-product").includes(declaration), `.share-product needs ${declaration}`);
  for (const declaration of ["border-radius: 50%;", "height: 36px;", "width: 36px;", "position: relative;"]) assert.ok(rule(".share-product-button").includes(declaration), `.share-product-button needs ${declaration}`);
  assert.match(rule(".share-product-button::after"), /inset: -5px;/, "a 44px touch area round the 36px button");
  assert.match(rule(".share-product-list"), /gap: 8px;/, "8px apart, so the 44px touch areas meet and do not overlap");
  assert.match(rule(".share-product-button:focus-visible"), /border-radius: 50%;/, "the focus ring stays round");
  assert.match(rule(".share-product-copy"), /position: relative;/);
  for (const declaration of ["position: absolute;", "top: calc(100% + 6px);", "left: 0;", "white-space: nowrap;", "pointer-events: none;"]) assert.ok(rule(".share-product-status").includes(declaration), `.share-product-status needs ${declaration}: the message floats, so the page does not move`);
  assert.match(rule(".share-product-status:empty"), /display: none;/);
  assert.match(css, /@media \(max-width: 359px\) \{\n  \.share-product \{\n    padding-inline: 10px;\n  \}\n\}/, "six buttons and their gaps are 256px, and a 320px phone leaves 250px with the usual padding");
});
```

## Leave these as they are

They look related and are not part of this task.

- **The "Buy with Shop" button.** It has its own brief. Add no purple button, no Shop logo and no placeholder for it.
- **A "More payment options" link.** Decided against.
- **The reference's second row** (Virtual Appointment, Customer Service, Email, WhatsApp Us). It is outside the red box and the note does not ask for it.
- **The footer's social links.** They are placeholders, and they are a different thing: they would go to GEMOIRE's own profiles.
- **The page's metadata.** The picture and title that WhatsApp or Facebook show for a shared link come from the page's Open Graph tags (`src/lib/seo.ts`). They are not part of this change.
- **The heart button and the Delivery estimator.**
- **No new dependency.** No icon package and no share library.
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `fb957fd` or a later commit, and a clean tree apart from untracked briefs. Other sessions commit in this checkout. If any of the three edited files is already modified, or either new file already exists, stop and say so: that is another session's unfinished work, and it would end up in your commit.
2. Confirm the starting point:
   - `grep -c 'share-product' src/components/commerce/product-detail.tsx src/app/storefront.css` prints 0 for both;
   - `grep -c '        <div className="delivery-estimator">' src/components/commerce/product-detail.tsx` prints 1;
   - `ls src/lib/share-links.ts src/components/commerce/share-product.tsx` finds neither.
3. Create `feat/share-product` from the current `HEAD`. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. Because the repo is in a OneDrive folder, the typecheck can take several minutes. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. My baseline on `fb957fd`: 54 tests, 51 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Those are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus two passing tests: 56 with 53 passing on `fb957fd`, with the same 3 failing. Then check that the new tests can fail. Make each change below on its own, run the suite, see that the named test is the only new failure, and undo it. "Links" is the test "a shared product link is the product's own address…". "Row" is "the product page has a Share this product row…".

   | Change | Test that fails |
   | --- | --- |
   | `productShareUrl` returns `origin` without trimming the trailing slash | Links |
   | `slug` instead of `encodeURIComponent(slug)` | Links |
   | `productShareTitle` returns `name` | Links |
   | WhatsApp's `text` is the address only | Links |
   | WhatsApp's `text` without `encodeURIComponent` | Links |
   | Facebook's `u=` renamed `url=` | Links |
   | LinkedIn's address changed to `shareArticle?mini=true&url=` | Links |
   | Pinterest without `&description=…` | Links |
   | Pinterest's `media` without `encodeURIComponent` | Links |
   | `media` sent for any `image`, not only `http(s)` | Links |
   | Pinterest listed before LinkedIn | Links |
   | `<ShareProduct …/>` removed from `product-detail.tsx` | Row |
   | `<ShareProduct …/>` moved after the Delivery estimator | Row |
   | `<ShareProduct …/>` moved before `<div className="pdp-buttons">` | Row |
   | `image={gallery[0]?.src}` removed | Row |
   | The label changed to "Share:" | Row |
   | `aria-labelledby={labelId}` removed from the list | Row |
   | `aria-label="Copy link"` removed | Row |
   | `copied = false;` instead of `copied = copyWithSelection(url);` | Row |
   | `target="_blank" rel="noopener noreferrer"` removed | Row |
   | `rel="nofollow"` instead of `rel="noopener noreferrer"` | Row |
   | `setOrigin(window.location.origin);` removed | Row |
   | The sixth button rendered without the `canShare ?` test | Row |
   | `.catch(() => undefined)` removed from `navigator.share` | Row |
   | `role="status"` removed | Row |
   | `position: absolute;` removed from `.share-product-status` | Row |
   | `.share-product-copy` emptied | Row |
   | The status `<span>` moved after the copy button's `</li>` | Row |
   | `white-space: nowrap;` removed from `.share-product-status` | Row |
   | `flex-wrap: wrap;` removed from `.share-product` | Row |
   | `margin-top: 0;` on `.share-product` | Row |
   | `border-radius: 4px;` on `.share-product-button` | Row |
   | `height: 44px;` on `.share-product-button` | Row |
   | `inset: 0;` on `.share-product-button::after` | Row |
   | `gap: 4px;` on `.share-product-list` | Row |
   | `.share-product-button:focus-visible` emptied | Row |
   | `display: inline;` on `.share-product-status:empty` | Row |
   | `padding-inline: 14px;` in the 359px block | Row |

2. **Server.** Build and serve an isolated copy, which is what I did. The checks only read.
   1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s. Don't stop a server another session started. Pick a free port; I used 3112.
   2. `git archive HEAD | tar -x -C <temp>/site`, then copy your five files over it. In Git Bash, give `tar -C` a POSIX path (`$(cygpath -u "$TEMP")/…`), not `C:\…`.
   3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
   4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`. `cmd /c mklink /J` from Git Bash made a broken junction for me.
   5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
   6. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.

   If the build fails in a file you did not touch, don't fix it. Report it. If no server is usable, report the static checks and say that the server and browser checks were not run.

3. **Server HTML**, with `fetch` from Node on `/products/kavya-emerald-halo?metal=Platinum`. React separates text nodes with `<!-- -->`: strip it before matching.
   - `<div class="share-product">` comes after `class="pdp-buttons"` and before `class="delivery-estimator"`.
   - It has "Share this product:", a button with `aria-label="Copy link"`, and exactly four `<a class="share-product-button"`.
   - It has no "More ways to share".

4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`). Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies. Use real mouse and key events. These cost me time before:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - `html` has `scroll-behavior: smooth`. Scroll the row to the middle of the viewport with `behavior: "instant"` before you measure or click. The sticky header covers the top 136px.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first.
   - Load the page once at 1536 and resize with `Emulation.setDeviceMetricsOverride`. A fresh load at a phone width can take two minutes to go idle.
   - `html` and `body` have `overflow-x: clip`, so compare rects with the viewport, not `scrollWidth`.

   On `/products/kavya-emerald-halo?metal=Platinum` at 1536×900, where `<origin>` is the server's address:
   - The children of `.pdp-info` run `…, pdp-buttons, share-product, delivery-estimator, …`. The row starts 14px under the Add to cart row and ends 22px above the estimator. Its left and right edges match the Add to cart row's.
   - The label is "Share this product:" and the list's `aria-labelledby` is the label's `id`.
   - The controls are, in order: "Copy link", "Share on WhatsApp", "Share on Facebook", "Share on LinkedIn", "Share on Pinterest", and, where the browser has `navigator.share`, "More ways to share". Headless Chrome on Windows has it.
   - Every control is 36px by 36px with `border-radius: 50%`, a 16px `aria-hidden` icon in its centre, all on one line, 8px apart.
   - WhatsApp's `text` is `Kavya Emerald Halo from GEMOIRE <origin>/products/kavya-emerald-halo`. Facebook's `u`, LinkedIn's `url` and Pinterest's `url` are `<origin>/products/kavya-emerald-halo`, with no `?metal=`. Pinterest's `description` is the text and its `media` is the Unsplash address of the first picture.
   - All four links have `target="_blank"` and `rel="noopener noreferrer"`.
   - The status is empty and `display: none`. It is inside the copy button's list item.
   - Click "Copy link": the clipboard holds `<origin>/products/kavya-emerald-halo`, the status reads "Link copied", and the button has the class `copied`.
   - The status is a tag 6px under the copy button that starts at the button's left edge and ends above the estimator. The row's height and position, every button's position and the estimator's position are the same as before the click.
   - 2.7 seconds later the status is empty and the class is gone.
   - Replace `navigator.clipboard` with one whose `writeText` rejects, and `document.execCommand` with a recorder that returns `true`. Click "Copy link": `execCommand("copy")` ran once with the address selected, the status reads "Link copied", and no `textarea` is left in `body`.
   - Make `document.execCommand` return `false` and click again: the status reads "Could not copy the link".
   - Replace `navigator.share` with a recorder that rejects with an `AbortError`. Click "More ways to share": it was called once with `{ title, text, url }`, where both texts are "Kavya Emerald Halo from GEMOIRE", and there is no unhandled rejection.
   - Focus the heart and press Tab six times: focus visits the six controls in order.
   - A control focused by keyboard has an outline that is not `none` and `border-radius: 50%`.
   - Mouse over "Share on Facebook": its border colour and its `color` are `rgb(27, 56, 43)`.
   - Click "Share on LinkedIn": the browser has one more tab, on `linkedin.com`, and the product page's URL is unchanged. Close the new tab.
   - At each width in the table under "How it looks": the row is inside `.pdp-info` and the viewport, the controls are on one line and 36px, and the label is beside or above them as the table says. The element 3px outside each control's top, bottom, left and right edge is still that control, which is its 44px touch area.
   - At each of those widths, with copying still made to fail, click "Copy link": the tag reads "Could not copy the link", is inside the viewport and above the estimator, and the row and the estimator have not moved.
   - Back at 1536, click the first card's name under "You may also like". On the next product, Facebook's `u` and WhatsApp's `text` carry that product's address and name.
   - No uncaught errors and no `console.error`. Install the listener with `Page.addScriptToEvaluateOnNewDocument` before the load, or you miss errors during hydration.

5. **The four share addresses**, opened in Chrome with a test address: WhatsApp lands on `api.whatsapp.com/send` and shows the text. Facebook, LinkedIn and Pinterest land on their own sign-in or share page with the address still in the URL. I could not go past the sign-in pages.

6. **Screenshots to take and look at:** the Add to cart row, the share row and the estimator together at 1536, at 1536 just after a copy, and at 1024, 768, 375 and 320. The row should read as one quiet line under the button: a grey label, then round outlined icons that are recognisably a link, WhatsApp, Facebook, LinkedIn, Pinterest and a share symbol. After a copy the first icon is a tick and a small dark "Link copied" tag sits under it, clear of the estimator.

My scripts are in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\scripts\share\`:
- `probe.mjs`: steps 3 and 4. It imports the driver `..\..\..\sub\cdp3.mjs`.
- `look.mjs`: the screenshots, at any list of widths.
- `endpoints.mjs`: step 5.
- `mutate.mjs`: the table in step 1.
- `apply.mjs` and `blocks\`: the edits.

```
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node probe.mjs
ORIGIN=http://localhost:<port> OUT=<an absolute folder> node look.mjs 1536 1024 768 375 320
OUT=<an absolute folder> node endpoints.mjs
node mutate.mjs <absolute path of the copy>
```

They print one JSON line per step. My output is in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\shoppay\reference\share\`: `probe.log` ends with 50 passes and 0 failures, `mutate.log` with 38/38, and `endpoints.log` has the four landings. The screenshots are in `shots\`. Recreate the scripts if the folder is gone. Don't run `mutate.mjs` while a build of the same folder is running: it edits files and puts them back.

Things I did not check, so say so if you cannot either:

- browsers other than Chrome;
- a real phone, including what its share sheet lists;
- a screen reader;
- sharing while signed in to WhatsApp, Facebook, LinkedIn or Pinterest (I saw each network's landing or sign-in page, not a finished post);
- the preview card each network shows for the link. It comes from the page's Open Graph tags and needs a public address;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- a product whose first picture is an uploaded `data:` image, in the browser. The rule is covered by the "Links" test.

## Commit

One commit with the five files, by path, which leaves out whatever else is staged. The two new files have to be added first:

```
git add src/lib/share-links.ts src/components/commerce/share-product.tsx
git commit -m "feat: add a Share this product row under the Add to cart button" -- src/lib/share-links.ts src/components/commerce/share-product.tsx src/components/commerce/product-detail.tsx src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 5 files changed, 261 insertions and 1 deletion: `storefront.css` 98 and 0, `share-product.tsx` 75 and 0, `tests/domain.test.mjs` 60 and 0, `share-links.ts` 26 and 0, `product-detail.tsx` 2 and 1. If the stat shows thousands of lines for `storefront.css`, your editor rewrote its CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers;
- the mutation results;
- which server you used, and the measured result of each check;
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- **There is now a "Share this product" row under the Add to cart button**, on every product page.
- **It has six buttons:** copy the link, WhatsApp, Facebook, LinkedIn, Pinterest, and a share button that opens the phone's or computer's own share menu. A browser with no share menu shows the first five.
- **There is no Instagram button.** Instagram does not let a website share a link. On a phone, the last button opens the share menu, and Instagram is in that menu.
- **What is shared is the product's page**, with the text "<product name> from GEMOIRE". The chosen metal is not part of the link.
- **The picture and title a network shows for the link** come from the page's own settings, which this change does not touch. They need the live site address to be set (`NEXT_PUBLIC_SITE_URL`).
- **"Buy with Shop" is not in this change.** It is a separate piece of work with its own brief, and it needs the client's Shopify Payments account first.
- **There is no "More payment options" link**, as decided.
