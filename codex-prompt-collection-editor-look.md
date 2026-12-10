# Codex prompt: the collection editor laid out like Shopify's, and working well on an iPhone

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. The admin under `/admin` is styled with Tailwind 3 utilities. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client also runs a Shopify store. Admin → Collections already has a collection editor, built from three earlier Shopify screenshots, on the branch `feat/collection-editor`. The client has now sent one full-page screenshot of Shopify's collection editor, open on "Radiant Cut Diamond Engagement Rings". They asked for our editor page to look and work like it, "iOS hisab se, best way me". I read "iOS hisab se" as "like this one", and also as "working well on an iPhone". This brief covers both. The screenshot is not in the repo. From top to bottom it shows the following.

**The top bar**

- On the left, a round back button (‹), then a breadcrumb: a collection icon, "Collections", "/", and the collection's title.
- On the right, four icon buttons in one rounded outline: Duplicate, Preview (an eye), Delete (a bin) and More (…). Beside it, a second outline with two arrows, up and down, that open the previous and the next collection.

**The main column (about 950px wide on a 1920px screen)**

- A header with no card around it. On the left, a square "Add image" tile of about 150px: an image icon over the words "Add image". On its right, a small grey label "Collection title", then the title in large type (about 30px), edited where it stands. Under the title, a row of two quiet chips with icons: "3 channels" and "Default collection".
- A card holding a rich-text editor. Its toolbar reads: "Paragraph ⌄", Bold, Italic, Underline, Text colour ⌄, Align ⌄, Link, Image, Video, Table ⌄, Bulleted list, Numbered list, Outdent, Indent, Clear formatting, and a code view button (</>) at the far right. The placeholder reads "Add a collection description". There is no label above it.
- A heading outside any card, "Collection items 2", with the number in grey. Then a card:
  - a toolbar with a grid/list view switch, a filter button, a column count "4" with up and down arrows, and "Most relevant ⇅" (the sort) at the right;
  - under the toolbar, a filter chip "Status: Active, Draft, Unlisted, and Suspended ×" and a "Clear all" link;
  - the products as a grid of cards: a square photo with a "Draft" badge at its bottom right, and the name under it on one line, cut short with "…";
  - "60 per page" at the card's bottom right.
- A heading "Search engine listing" with a "✓ Done" button at its right, so the section is open for editing. Under it:
  - a grey panel with a square image placeholder, the address `gemoirejewels.com/collections/radiant-cut-engagement-rings` and the page title in bold;
  - a card with Page title ("36 of 70 characters used" under the field), Meta description (a text area, "0 of 160 characters used") and URL handle (one field whose grey start reads `gemoirejewels.com/collections/`, followed by the editable `radiant-cut-engagement-rings`).

**The right column (about 350px)**

- A chip "Products ⌃⌄" with a tag icon, and a "…" button at the far right of the column.
- A card with "+ Add condition" and, at its right, a small pill with a sync icon and "2".
- An empty dashed card with a "+" in it.

The page is white on a very light background. Cards have large rounded corners (about 16px) and almost no border. Buttons and chips are pills. There is generous space between sections. Shopify's own sidebar and its floating "Work with Sidekick" bar (Shopify's AI assistant) are not part of the request.

I asked the client one question. The answer is decided:

**The description editor offers only what the collection page can show.** The text is shown formatted while it is typed, with no tags on screen. The toolbar has Paragraph/Heading, Bold, Italic, Link, Clear formatting and the code view. Underline, colour, alignment, lists, images, video and tables are left out, because the storefront would drop them. The storefront and the stored format do not change.

## Read this first

**I did not build or run this change.** I read `feat/collection-editor` at `36ec3a4` on 2026-12-08 and queried a copy of the local database. Everything under "What the editor does today" comes from that.

This change is the editor page's layout and look, a visual description editor, and three small additions the screenshot shows: Duplicate, previous/next, and the item grid's controls. **Everything else the editor does stays as it is:** what the server checks, what is saved and when, and what the storefront shows. Where this brief and the code disagree, keep the behaviour, follow the layout here, and say what differed in your report.

The layout is decided by the screenshot and the sections below. Exact spacing, icon drawings, how the components are split, names and where code lives are yours, unless a section says otherwise.

## What the editor does today

On `feat/collection-editor` (`36ec3a4`, four commits on `bcd49e2`). It is not merged to `main` and not pushed.

- **Pages.** `/admin/collections` is the list (`src/components/admin/collections/collections-list.tsx`). `/admin/collections/new` and `/admin/collections/[id]` are the editor (`src/components/admin/collections/collection-editor.tsx`, one client component of 430 lines). `[id]` is a record's id, or a built-in page's slug while that page has no record.
- **Server data** comes from `src/lib/collection-admin.ts`: `collectionEditorData(key)`, `newCollectionEditorData()` and `collectionListRows()`. The list's rows are sorted by title and include the 16 built-in pages.
- **Server rules** live in `saveCollection`, `saveProduct` and `removeCollection` in `src/lib/admin-repository.ts`. The matcher, the field checks and `COLLECTION_LIMITS` are in `src/lib/collection-rules.ts`. The built-in pages are in `src/data/built-in-collections.ts`.
- **The editor today**, top to bottom:
  - a "← All collections" link, a small "Catalog · Collection" line, the title in serif, a kind pill (Manual, Automatic or Built-in page), and "View on site" and "Delete" buttons;
  - then cards with serif headings:
    - "Title and image": Title, "Small line above the title" (`eyebrow`), and the image with Add, Replace and Remove;
    - "Description": "Intro line" (`description`, one sentence under the title on the storefront), and the long Description (`about`) through `RichTextField`;
    - "Products": Manual or Automatic radio cards, then the conditions or a product search. A built-in page shows its rule sentence instead;
    - the member products as a list, with Remove buttons on a manual collection;
    - "Header menu": a switch and "Featured mega-menu tile";
    - "Search engine listing": a preview, Page title, Meta description, URL handle, and the redirect box when a saved handle changed;
    - "Visibility": a switch;
  - a sticky bar at the bottom with the save state (`role="status"`) and Save.
  - There are two columns from 1280px.
- **`RichTextField`** is exported from `src/components/admin/connected-product-editor.tsx`, and the product editor uses it too. It is a textarea of raw markup with B, I, Link and H3 buttons.
- **The stored Description** (`Collection.about`) is text with four tags: `<strong>`, `<em>`, `<a href="…">` and `<h3>`. A blank line starts a new paragraph, and a single line break is a line break. `richTextBlocks` and `sanitizeLimitedRichText` in `src/lib/safe-rich-text.ts` turn it into safe HTML, and the storefront's About section shows it (`src/components/commerce/collection-content.tsx`).
- **The image** is uploaded with `uploadImage(file, COLLECTION_IMAGE_SIZE)`, at 1200 × 630. It is the share image and the admin's thumbnail. The storefront shows no banner.
- **The local database** (`data/gemoire-admin.db`) has 49 products: 45 active, 4 draft and none archived. It has four collection records (`aaria` 13 products, `kavya` 13, `mira` 14, `ready-to-ship` 17), none with a saved `about`. Five rings have the shape Radiant: Kavya Radiant Bloom (draft), Aaria Cushion Frame, Kavya Double Halo, Mira Diamond Band and Mira Petite Trilogy.
- **The site's own order** for a collection: `adminRepository.listProducts()` returns products newest-saved first, and the collection page keeps that order until a shopper picks a sort. A built-in page keeps the order its rule gives (`selectBuiltInProducts`: Sale by price, Best Sellers by its own rank). `builtIn.productIds` in the editor data is already in that order.

## What to build

### 1. The look

- Use the admin's sans font (Geist, Tailwind `font-sans`) everywhere on this page, the title included. No serif on this page.
- Keep the admin's own colours: the cream page background, white cards, and the green `#236339` for the main button, focus rings and switches, with today's text greys. The shapes follow the screenshot:
  - cards have 16px corners (12px under 640px) and a hairline border or a soft shadow;
  - fields have 10px corners;
  - chips, segmented switches and buttons are pills;
  - icon buttons sit together in one outlined pill, as in the top bar.
- Section headings outside cards ("Collection items", "Search engine listing") are about 17px, medium weight. Labels are 13 to 14px, and hints are grey at 12px.
- The page is centred and at most about 1360px wide. From 1024px there are two columns: the main column, and a right column of 300 to 350px. Under 1024px there is one column (section 10).

### 2. The top bar

- The round back button goes to `/admin/collections`. The breadcrumb is "Collections / <title>": "Collections" is a link, and the title stays on one line, cut short with "…". On phones only the back button and the title show.
- The icon buttons. Each has an accessible name and a tooltip (`title`):
  - **Duplicate** opens a new, unsaved collection filled from this one (section 9). It is offered on every saved collection and built-in page.
  - **View on site** (the eye) opens the collection page in a new tab when there is one: a saved collection that is not hidden, or a built-in page. Otherwise it is disabled, and its tooltip says why.
  - **Delete** (the bin) uses today's confirmation and messages. It shows only on a saved collection that is not a built-in page.
  - There is no "…" button, because it would be empty.
- **Previous and next** (the up and down arrows) open the collection before and after this one in the list's order. Built-in pages count, as in `collectionListRows`. The arrows are disabled at the ends. Their names say which collection they open, for example "Previous: Bracelets". They are links, so the unsaved-changes question covers them. They are not shown on a new collection.

### 3. The header

- **The image tile.** It is square: 150px on a desktop, 88px on a phone.
  - Without an image it shows an image icon over "Add image", and a click opens the file picker.
  - With an image, the image fills the square, and a click opens a small menu: Replace image, Remove image, and the line "Upload 1200 × 630 px, JPG, PNG or WebP. Shown when the collection's link is shared, and in this admin. The collection page shows no banner."
  - A file dropped on the tile is uploaded too. While a file uploads, the tile says so.
- **The title.** The label "Collection title", then the title field, styled as the title: 30px on a desktop, 24px on a phone. It shows no box until it is hovered or focused, then the usual field outline.
  - A long title wraps onto more lines and is never cut off. An auto-growing textarea that does not accept Enter, and turns pasted line breaks into spaces, does this.
  - The title problem shows under it, as today.
- **The chips.** A row of chips under the title takes the place of Shopify's "3 channels" and "Default collection":
  - **Visibility** reads "Online Store", with an eye icon, when the collection is visible, and "Hidden", with a crossed eye, when it is hidden. It opens a popover with today's "Visible on the storefront" switch and its explanation. On a built-in page it reads "Online Store" and does not open. Its tooltip there says the site's own pages are always visible.
  - **Header menu** reads "In header menu" or "Not in header menu". It opens a popover with today's "Show in the header menu" switch, the "Featured mega-menu tile" choice, and their explanations.
  - On a built-in page, a gold "Built-in page" pill follows them.
- On a page that is not saved yet, today's line ("Not saved yet." or "Shown as the site has it today. Nothing is saved until you save.") sits under the chips.

### 4. The description editor

Replace `RichTextField` **in the collection editor only** with a visual editor. The product editor keeps `RichTextField` as it is. Put the new editor in a file of its own, so the product editor can adopt it later.

- **The card.** The toolbar is at the top and the text under it. The text area starts about 220px tall and grows with the text. Its placeholder is "Add a collection description", and its accessible name is "Description".
- **The toolbar**, left to right:
  - a block menu that shows which block the caret is in, **Paragraph** or **Heading**, and changes it;
  - **Bold** (Ctrl/⌘+B), **Italic** (Ctrl/⌘+I) and **Link** (Ctrl/⌘+K). Each shows as pressed when the selection has it;
  - **Clear formatting**;
  - **Code view** (</>) at the far right.

  The toolbar is one `role="toolbar"`, with the arrow keys moving between its buttons.
- **Link** opens a small dialog with the address and, on an existing link, a Remove link button. An address must be one that `sanitizeLimitedRichText` keeps: `https://…`, `http://…`, `mailto:…`, `#…`, or a path that starts with a single `/`. Anything else is refused at the field, with a message.
- **Clear formatting** removes bold, italic and links from the selection, and turns the headings in it into paragraphs.
- **Enter** starts a new paragraph. **Shift+Enter** adds a line break.
- **Pasting** keeps bold, italic, links and headings (a heading of any level becomes a Heading), paragraphs and line breaks. Everything else is dropped: fonts, colours, underline, images and tables. A list's items become paragraphs.
- **Code view** swaps the text area for a textarea of the stored markup, as `RichTextField` shows it today. The other toolbar buttons are disabled while it is open. Switching back shows the markup formatted.
- **The stored format does not change.** The editor saves the text the storefront reads today: paragraphs separated by a blank line, `\n` for a line break, and `<strong>`, `<em>`, `<a href="…">` and `<h3>`. Nothing else ever reaches `about`. Text that spells out one of those tags, typed in the visual mode, is stored as that tag, as it is in today's textarea. Leave that.
- **Opening a collection and typing nothing leaves it unchanged.** The editor writes `about` only after the admin changes the text. Today's rule stays: a built-in page's paragraphs from `src/data/collection-content.ts` are saved only once they are edited.
- Today's hint stays, as a quiet line under the card. The text is shown in the "About <title>" section at the bottom of the collection page, and an empty Description shows no About section.
- When the stored text passes `COLLECTION_LIMITS.about` (20,000 characters), a line under the card says so in words, because the server refuses it.

Put the conversion in a pure module, for example `src/lib/rich-text-editor.ts`, that the tests load. It does two things:

- **Stored text to the editor's HTML**, through `richTextBlocks`, so everything shown has been through `sanitizeLimitedRichText`.
- **The editor's content back to stored text.** This takes a small node interface (node type, tag name, children, text, `href`, `style`), so the tests can hand it plain objects and the browser can hand it the DOM.

### 5. Collection items

- **The heading** is "Collection items" with the number of members in grey. Keep `data-member-count` on it.
- **The card's toolbar:**
  - a grid/list switch: a segmented pair of icons;
  - a filter button that opens status check boxes: Active, Draft and Archived. Active and Draft are on by default, as Shopify leaves out archived products by default. The filter shows as a chip, "Status: Active and Draft ×", with "Clear all". Removing it shows every status;
  - a column count from 2 to 6, 4 by default, for the grid only. It is hidden under 640px, where the grid always has 2 columns;
  - the sort, at the right:
    - **Featured**: the order the collection page shows before a shopper picks a sort ("The site's own order" above). Draft products go in that order too;
    - **Title A–Z** and **Title Z–A**;
    - **Price, low to high** and **Price, high to low**.
- **Grid view.** Each card has:
  - a square photo: the product's main image, through `previewSrc` at a width that suits the card;
  - a status badge at the photo's bottom right, in the admin's `StatusPill` colours: Draft gold, Archived grey, nothing for Active;
  - the name under the photo, on one line, cut short with "…", with the full name in a tooltip.
- **List view.** One row per product: photo, name, SKU, status and price.
- A card or a row opens the product in the product editor (`/admin/products/<slug>`) in the same tab, so the unsaved-changes question applies.
- **Removing products.** On a manual collection, each card and row has a Remove button: an × in a circle at the photo's top right. With a mouse it shows on hover and on focus. **On a touch screen it always shows** (`(hover: none)`). Automatic collections and built-in pages have no Remove. A line says that their products follow the conditions or the page's rule (today's hint).
- **The footer.** "per page", with 20, 60 (the default) and 100. With more than one page, previous and next page buttons with "1 of 3" between them.
- View, columns and per page are remembered in this browser (`localStorage`). Read them after mount.
- The empty states keep today's texts.
- Work out the filter, the sort and the page in a pure function that the tests load. It can live in its own module or beside the conversion.

### 6. The right column

- **The mode chip.** At the top, in the place of Shopify's "Products ⌃⌄", a chip says how products are chosen: "Manual ⌃⌄" or "Automatic ⌃⌄". It opens a menu with the two choices and today's one-line explanation of each. Switching behaves as today:
  - to Manual, the products that match now become the hand-picked list;
  - to Automatic, the warning says that the hand-picked list will be replaced when the collection is saved.

  On a built-in page the chip reads "Built-in rule" and does not open.
- **One card under the chip.** Keep `data-products-chooser` on it.
  - **Automatic:**
    - "Products must match", as a segmented switch: **all conditions** | **any condition**;
    - the conditions, each a compact block of field, relation and value, with a remove (×) button;
    - "+ Add condition", with "n of 10";
    - at the card's top right, the pill from the screenshot: how many products match now, named for example "5 products match";
    - the problem and warning messages, as today.
  - **Manual:** "Add products": today's search field and results, each result with its photo, name, SKU, status and an "Add" button.
  - **A built-in page:** the rule sentence and today's hint. Keep `data-built-in-rule`.
- **A second card, "Top of the collection page".** It holds **Small line above the title** (60 characters) and **Intro line** (300), each with a counter and today's hint. These are the two texts the screenshot has no place for.
- There is no dashed "+" card. It is Shopify's place for custom fields, which this site does not have.

### 7. Search engine listing

- The heading has an **Edit** button (a pencil) at its right.
- **Closed** is the default. Only the grey preview panel shows. Keep `data-seo-preview` on it. It shows:
  - the collection image as a square thumbnail, or an image icon;
  - the address `<host>/collections/<handle>`;
  - the page title as the listing shows it, with the title template, as today;
  - the description, when there is one.
- **Edit** opens a card under the preview, and the button becomes **✓ Done**. Done closes the card again. The values stay, and nothing is saved until Save. The card holds:
  - Page title, with "n of 60 characters used" under the field;
  - Meta description, with "n of 160 characters used";
  - URL handle, with its grey `<host>/collections/` start;
  - the redirect box, when the handle of a saved collection changed.
- Today's rules stay: the counters never block saving, and the limit is 60, not Shopify's 70. On a new collection the handle follows the title until it is edited. A built-in page's handle cannot be changed.
- The section opens by itself when a save is refused because of the handle, and when the handle has been changed, so the redirect box is seen.

### 8. Saving

Shopify's admin and iPhone apps both put Save at the top.

- **When there are unsaved changes**, a bar sticks to the top of the page, under the admin's own top bar, and covers the editor's top bar. It shows:
  - "Unsaved changes", or today's problem or status text (`role="status"`, `aria-live="polite"`);
  - **Discard**, which asks first and then puts every field back as it was last saved;
  - **Save**.
- **On a new collection** the bar shows from the start and reads "Unsaved collection". Save is disabled until something is typed. Discard goes back to the list, asking first if something was typed.
- Ctrl/⌘+S saves.
- **Save works as today:** the checks, the messages, the toast, and the move to the collection's own address after its first save.
- The sticky bar at the bottom goes.

### 9. Duplicate

- `/admin/collections/new?from=<key>` opens a new, unsaved collection filled from the collection `<key>`. The key is a record's id or a built-in page's slug.
- **What is copied:**
  - the title, as "Copy of <title>", cut to 120 characters, with the handle made from that title;
  - the small line, the intro line, the description and the image;
  - the conditions or the hand-picked products;
  - the visibility.
- **What is not copied:** the header menu is off, and the search listing fields are empty.
- A built-in page becomes a manual collection that holds the products its rule selects now.
- Nothing is saved until Save, which goes through the same server checks as any new collection.
- An unknown `<key>` opens an empty new collection.

### 10. Phones, tablets and the iPhone

- **One column under 1024px**, in this order: top bar, header, description, the products card from the right column, collection items, "Top of the collection page", search engine listing.
- From 320px up, there is no sideways scroll and nothing is cut off.
- **Every text field is 16px under 1024px.** Otherwise Safari on the iPhone zooms the page when a field is focused. The global admin rule makes fields 15px, and `text-sm` makes them 14px. The 16px rule on `feat/admin-ui-responsive` is not on this base, so this page needs its own.
- **On a touch screen** (`(pointer: coarse)`), every button, chip, toolbar button, menu row and remove button is at least 44 × 44px. With a mouse, at least about 32px.
- Nothing can be reached by hover alone. See the Remove buttons.
- **Popovers, menus and the link dialog** fit the screen. Under 640px they open as a sheet from the bottom, with a visible close button, above the admin's bottom bar where there is one. Esc and a tap outside close them. Focus goes back to the button that opened them. `useDialogFocus` (`src/components/admin/use-dialog-focus.ts`) already traps and returns focus.
- **In the description editor**, tapping a toolbar button keeps the focus in the text. The on-screen keyboard stays open and the selection stays.

## What does not change

- **The server:** `saveCollection`, `saveProduct`, `removeCollection`, the generic `[resource]` route, `collection-rules.ts`, the stored format, and the request body the editor sends.
- The storefront.
- The collection list page and the product editor, including `RichTextField`.
- **Today's editor behaviour.** Read `collection-editor.tsx` in full and keep all of it:
  - On a new collection the handle follows the title until the handle is typed in. A typed handle is written in lower case with hyphens.
  - The redirect box appears, ticked, when a saved collection's handle changes.
  - A built-in page cannot change its handle, products or visibility, and cannot be deleted.
  - There are at most 10 conditions. The featured mega-menu tile lists only active members.
  - An empty Page title or Meta description shows the title or the intro line as its placeholder.
  - Leaving with unsaved changes by a link, a reload or closing the tab asks first. The browser's Back button still does not ask: a known gap, which you may leave.
  - Every save and refusal shows a toast. A refused save keeps what was typed.
  - The image upload, its size and the toasts around it stay.

## Data

Additions in `src/lib/collection-admin.ts`:

- `EditorProduct` gets `slug`, for the link to the product editor, and `siteOrder`, its place in `adminRepository.listProducts()`, for the Featured sort.
- `CollectionEditorData` gets `previous` and `next`, each `{ key, title }` or nothing, taken from `collectionListRows()`.
- A way to build the duplicate's data, for example `duplicateCollectionEditorData(key)`. `src/app/admin/collections/new/page.tsx` reads `searchParams.from` and passes it in.

## Traps

Each of these comes from reading the code or from earlier work on this admin.

1. **The global admin control rule.** `globals.css` has `:where(body:has(.admin-root)) :is(button, input, select, textarea) { min-height: 48px; font-size: clamp(15px, 1.1vw, 16px); }`. Small buttons need their own `min-h-*`, and text fields are under 16px on phones unless this page says otherwise. Tailwind utilities win over that rule.
2. **`summary` is styled** as a storefront accordion row in `globals.css`. Don't build menus with `<details>`/`<summary>`.
3. **React and `contentEditable`.** Don't render the editor's text from React state on each keystroke, or the caret jumps. Set the content from the stored text when the editor mounts and when the code view closes, and read it back on input. Use `suppressContentEditableWarning`.
4. **The toolbar takes the focus and the selection.** A click on a toolbar button or the block menu moves the focus out of the text. On an iPhone that also closes the keyboard. Call `preventDefault()` on `mousedown`/`pointerdown` of the toolbar buttons. Save the selection's `Range` before opening the link dialog, and put it back before applying the link.
5. **`document.execCommand` writes different markup in different browsers.** Chrome writes `<b>` and `<i>`, and a `<div>` on Enter unless `defaultParagraphSeparator` is set to `p`. Safari can write `<span style="font-weight: bold">` or `font-style: italic`. `formatBlock` wants `"<h3>"` and `"<p>"` with the angle brackets in some browsers. The conversion back to stored text must read all of these. `execCommand` is deprecated but works in every current browser, including Safari on iOS, and keeps the browser's own undo.
6. **Pasted HTML must never reach the page unsanitised.** An `<img onerror=…>` runs as soon as it is inserted. Convert the clipboard's HTML to stored text first, then insert the editor HTML made from that text.
7. **The unsaved-changes guard** listens for clicks on any `a[href]` on the page, in the capture phase. A link inside the description would ask "leave without saving?", and a click there must not follow the link at all. Leave links inside the editor out of the guard.
8. **Dirty on open.** If the editor writes `about` back when it mounts, every collection opens as "Unsaved changes". Worse, a built-in page's paragraphs from code would be saved on its first save.
9. **A grid or `<fieldset>` child keeps its content's width** and pushes a one-column phone layout past the screen. Give grid children and fieldsets `min-w-0`.
10. **The admin's top bar is fixed**, and `main` has `pt-[72px]`. Measure the bar, and stick the save bar under it, not under the viewport's top edge.
11. **`localStorage` during server rendering** throws, and reading it in the first render causes a hydration mismatch. Read it in an effect.
12. **The previous build's browser checks** select by today's DOM: `label` text such as "Title", `ul[aria-label="Products in this collection"]`, and `form button[type="submit"]`. They will stop matching. The behaviour they check must not change.
13. **Checks in headless Chrome:**
    - `element.focus()` fires no focus events unless `Emulation.setFocusEmulationEnabled({ enabled: true })` was sent first. The same applies to the editor's selection.
    - To type into the editor, use `Input.insertText`. For Enter, send `Input.dispatchKeyEvent` with `text: "\r"`.
    - `html` has `scroll-behavior: smooth`. Scroll with `behavior: "instant"` before measuring.
    - The admin page always has empty `[role=dialog]` elements, plus the storefront's hidden `aside.mobile-menu` and `aside.cart-drawer`. Find a dialog by its content.
    - `innerText` applies `text-transform`. Compare visible labels with `textContent`.
    - Before trusting a touch check, emulate a touch phone (`Emulation.setTouchEmulationEnabled` with `setDeviceMetricsOverride({ mobile: true })`) and check that `matchMedia("(hover: none)").matches` is true.
14. **Other work in progress touches nearby files.**
    - `feat/admin-ui-responsive` (worktree `C:/Users/aashu/gemoire-admin-ui`, uncommitted) restyles the admin shell, adds a bottom bar under 1024px and the variable `--admin-bottom-bar`.
    - On 2026-12-08 at 18:17 another session began merging `feat/collection-editor` into `feat/product-editor` (worktree `C:/Users/aashu/gemoire-product-editor`), with conflicts in `admin-repository.ts`, the generic route and `repository-catalog-extras.tsx`.

    Keep this change inside `src/components/admin/collections/`, `src/lib/collection-admin.ts`, `src/app/admin/collections/`, new files and the tests. Put styles in Tailwind utilities, or in a CSS module beside the editor. Don't edit `globals.css`, `storefront.css`, `shell.tsx`, `connected-product-editor.tsx` or `admin-repository.ts`.

## Before you start

1. In the main checkout (`C:/Users/aashu/OneDrive/Desktop/gemore jewels`), run `git status --short`, `git branch --show-current`, `git log --oneline -8 --all` and `git worktree list`. Other sessions work in this checkout and its worktrees. Don't touch their uncommitted files.
2. **Find the base.**
   - If `main` has `src/components/admin/collections/collection-editor.tsx`, start from `main`.
   - Otherwise start from `feat/collection-editor`. Then run `git log --oneline --all -- src/components/admin/collections src/lib/collection-admin.ts src/app/admin/collections`. If a commit that is not on `feat/collection-editor` changed those files, start from the newest branch that has it, and say so in your report.
3. Work in a checkout of your own, outside OneDrive: `git worktree add -b feat/collection-editor-look C:/Users/aashu/gemoire-collection-look <base>`.
4. In PowerShell: `New-Item -ItemType Junction -Path C:\Users\aashu\gemoire-collection-look\node_modules -Target "C:\Users\aashu\OneDrive\Desktop\gemore jewels\node_modules"`.
5. Record a baseline with `npm run typecheck` and `node --test --test-reporter=tap tests/domain.test.mjs 2>&1 | grep -aE "^# (tests|pass|fail)|^not ok"`. On `36ec3a4` on 2026-12-08 it was 76 tests and 3 failures: "currency choice is searchable, persistent, responsive, and next to the call link", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". They failed before the collection editor existed. Don't fix them.
6. Read `collection-editor.tsx` in full, then `collection-admin.ts`, `safe-rich-text.ts`, `use-dialog-focus.ts` and `src/components/admin/catalog/admin-ui.tsx`. Compare them with "What the editor does today", and note every difference for your report.

## Verify

### Static

`npm run typecheck` is clean. Put the new tests in `tests/domain.test.mjs` directly after "collection saves, the header menu and old collection addresses go through the collection rules", not at the end of the file. They cover at least:

- **Stored text to editor HTML:** paragraphs, a single line break, a heading, bold, italic and a link. Text with `<`, `&` and quotes is escaped. A `javascript:` link becomes `#`, as the sanitiser does today.
- **Editor content to stored text:**
  - `<p>` and `<div>` become paragraphs, and `<br>` becomes `\n`;
  - `<b>` and `<strong>` become `<strong>`, and `<i>` and `<em>` become `<em>`;
  - a `<span>` with `font-weight: bold` or `700` becomes `<strong>`, and one with `font-style: italic` becomes `<em>`;
  - `<h1>` to `<h6>` become `<h3>`;
  - a link with an allowed address is kept, and one with `javascript:` keeps only its text;
  - `<u>`, a coloured `<span>`, `<img onerror=…>`, `<script>`, a table, and `<ul><li>` keep only their text, or nothing;
  - empty paragraphs and a non-breaking space are handled.
- **The round trip:** for every Description in `src/data/collection-content.ts` and the sample in "a collection's Description is shown as safe headings and paragraphs", `richTextBlocks` of the text after stored → editor → stored equals `richTextBlocks` of the original.
- **The item view:**
  - the default filter is Active and Draft;
  - each sort, with Featured following `siteOrder` and a built-in page's own order;
  - 20, 60 and 100 per page, a page number past the end brought back to the last page, and a column count kept between 2 and 6.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo the break. List the breaks and the results in your report.

### Server checks

The server does not change, so these show that nothing broke.

- `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\colled\scripts\server-checks.mjs` (123 checks, API only, from the collection editor's build) passes unchanged on a fresh copy of the database: `ORIGIN=http://localhost:<port> node server-checks.mjs`. It is in a temp folder and may be gone. If it is, check by hand that a save, a refused save (an empty title, a taken handle), a handle change with a redirect, and a delete behave as before.
- `/admin/collections/<key>` answers 200 for all 19 rows of the list. `/admin/collections/new?from=aaria`, `?from=sale` and `?from=nope` answer 200.

### Browser checks

In headless Chrome, signed in to the admin, on a production build with a fresh copy of the database:

- **Make the screenshot's collection from the screen alone.** Create "Radiant Cut Diamond Engagement Rings", Automatic, matching all of: Product type is Ring, and Diamond shape is Radiant. It shows 5 products, one with a Draft badge (Kavya Radiant Bloom), and the match pill says 5. Add an image, and a description with a heading, a bold word, an italic word and a link, typed and formatted with the toolbar. Save. Then check:
  - the toast, and that the address moved to the collection's id;
  - the stored `about` (read it through `GET /api/admin/collections`) uses only the four tags and the blank-line paragraphs;
  - the storefront's About section shows the heading, the bold, the italic and the link.
- Reopen it: the save bar does not appear.
- Open a built-in page (`engagement`) and type nothing: the save bar does not appear. Change one word in its description, save, and check the storefront.
- **The toolbar and the code view:** Ctrl+B, Ctrl+I and Ctrl+K work. The pressed states follow the caret. Code view shows the markup, and switching back shows it formatted. Clear formatting works. A refused link address shows its message.
- **Pasting:** paste HTML with a coloured span, an image with `onerror` that sets a flag on `window`, a table and a list. The flag stays unset, and only the allowed formats remain.
- **Collection items:**
  - the grid and list views, each sort and the column count;
  - archive one product on your copy: it is hidden by default and shown after "Clear all";
  - 20 per page on Engagement Rings (`engagement`, more than 20 products) gives more than one page, and the page buttons move through them;
  - Remove on a manual collection;
  - a card opens the product editor, asking first while there are unsaved changes;
  - the choices are remembered after a reload.
- **The mode chip:** switching from Manual to Automatic and back behaves as today.
- **Previous and next** move through the list's order and ask first while there are unsaved changes.
- **Duplicate** from `aaria` and from `sale`: each opens filled as section 9 says, saves as a new collection, and leaves the original unchanged.
- **The search engine listing:** opens and closes with Edit and Done; opens by itself on a taken handle; shows the redirect box after a handle change.
- **Discard** asks, then puts the fields back. Ctrl+S saves.
- **With the keyboard alone:** reach and use every control, open and close every popover and dialog, and see focus visible and returning to where it was.
- **On an emulated touch phone at 390px:** the Remove buttons are visible without hover, every control is at least 44 × 44px, every text field's computed `font-size` is 16px, and the popovers open as bottom sheets. Typing in the description after tapping Bold keeps the focus in the editor.
- No uncaught errors and no `console.error`.

### Sizes and screenshots

- At **320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920px**, check the editor of the new collection, a built-in page and a new empty collection. There must be no sideways scroll. Compare element rects with the viewport, because `html` and `body` have `overflow-x: clip`. No control may be cut off.
- Take screenshots at 1920 × 1080 and 390 × 844 of:
  - the new collection, with the search listing closed and then open;
  - the image menu, a chip's popover and the link dialog;
  - the grid and the list view;
  - a built-in page.

  Look at them. Compare the 1920px one with the screenshot as described in "The request", and list in your report what still differs and why.

### A server of your own

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the main checkout. Other sessions use ports in the 3100s. Pick a free one, and don't stop a server another session started.
2. Copy `data/gemoire-admin.db*` from the main checkout into `C:/Users/aashu/gemoire-collection-look/data/`. Take a fresh copy before each run that writes.
3. From the worktree, run `npx next build` and check that `.next/BUILD_ID` exists. Then run `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
4. Sign in with any email and the password `demo123`, which works on a local server only.
5. Wait for network idle before navigating away or closing Chrome. On `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.
6. When you finish, stop your server by its PID. Remove the junction with `(Get-Item C:\Users\aashu\gemoire-collection-look\node_modules).Delete()` **before** you delete anything else there. Then remove `.next` and `data`, and run `git worktree remove C:/Users/aashu/gemoire-collection-look`. The branch stays.

## Commit

Commit by path, adding new files first, in two commits:

1. `feat: add a visual description editor that stores the collection page's own markup`. This holds the pure modules, the editor component and their tests.
2. `feat: lay out the collection editor like Shopify's, for desktop and iPhone`.

Never commit anything in `data/`. Don't push and don't merge.

## Report

In your final message, give:

- the diff;
- the base you started from, with its commit;
- the baseline and final test numbers, and the result of breaking each new test's rule;
- the result of the server checks;
- the measured result of each browser check, with the sizes you ran;
- which screenshots you looked at, and what still differs from the client's screenshot;
- how the editor turns its content back into stored text, and how pasting is cleaned.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify. Headless Chrome is not Safari: say that zooming on focus, the on-screen keyboard and text selection on a real iPhone were not tried.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **The collection page in the admin now looks like Shopify's.** The title is edited at the top beside the image, with the description under it, the products as a grid, and the search engine listing at the bottom. How products are chosen is in the right-hand column.
- **The description box shows the text formatted as you type**, without code. Use Paragraph or Heading, Bold, Italic and Link. The </> button still shows the code.
- **The products grid** can show a list instead, 2 to 6 columns, a status filter, a sort and pages of 20, 60 or 100. Click a product to open it.
- **Duplicate, View on site, Delete**, and arrows to the previous and the next collection, at the top right.
- **Save and Discard appear at the top** as soon as something changes. Ctrl+S (⌘S on a Mac) also saves.
- **It works on an iPhone:** no zooming when you tap a field, large enough buttons, and menus that open from the bottom of the screen.

**Choices made for you, which can be changed**

- The description toolbar has only what the collection page can show: paragraph, heading, bold, italic and link. Underline, colours, alignment, lists, images, video and tables would need the shop page to change as well.
- The admin keeps its own cream and green colours. The layout and shapes follow Shopify's.
- Shopify's "3 channels" and "Default collection" became "Online Store / Hidden" and "In header menu": the two settings this site has.
- The small line above the title and the intro line moved to a card "Top of the collection page" in the right-hand column.
- Archived products are hidden in the grid until the status filter is cleared, as in Shopify.
- A duplicated collection starts out of the header menu, with an empty search listing.

**Not included**

- Underline, colours, alignment, lists, images, video and tables in the description.
- Dragging products into your own order: the shop page lists them by its own order.
- Shopify's "…" menu and the empty "+" card (custom fields), which this site has no use for.
- The other admin pages. They keep their present look.

**Please try it on your iPhone** once it is on a test server. The checks ran in Chrome on a computer, which cannot show everything Safari on an iPhone does.
