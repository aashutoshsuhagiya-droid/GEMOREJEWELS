# Codex prompt: description and FAQ sections on collection pages

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`; the admin under `/admin` is styled with Tailwind utilities. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The client's note:

> 07. Page description & FAQ section. At the end of the product listing, below the pagination, add two sections. Collection Description: we will add a detailed collection description here. FAQ: most probably 10 to 20 FAQs will be there.

The reference screenshot is not in the repo. It shows the bottom of another jewellery store's collection page. First a full-width beige band with a centred heading, "About Unique Engagement Rings", and a short paragraph under it. Then, on a light background, a centred heading, "Frequently Asked Questions", over five questions in one column. Each question is a row with a hairline under it and a chevron at the right, and all five are closed.

Today a collection page (`/collections/<slug>`) ends with the product grid and the page numbers, and the footer follows. The client has not sent the copy yet.

## What to build

These points are decided. I built this change in a copy of the repo at `9765977`, ran a production build and drove it in headless Chrome. The numbers in this brief come from that build unless a line says otherwise.

1. **Two full-width sections at the end of the page**, under the product list and the page numbers and above the footer: the description first, then the FAQ. They are rendered by the server page (`src/app/collections/[slug]/page.tsx`), after the product list and outside the client component.
2. **The copy lives in one data file**, `src/data/collection-content.ts`, keyed by collection slug. This is how the subcategory tiles already work (`src/data/collection-subcategories.ts`).
3. **Each section shows only when it has copy.** A collection with no entry shows neither section and looks exactly as it does today. An entry with a description and no FAQs shows the description alone, and the other way round.
4. **One collection has copy now: `engagement`**, so the client can review the design on the page in their screenshot. It is placeholder copy, three paragraphs and ten questions, and it only restates what the site already says. Use the text in this brief as it is. Do not write copy for the other collections.
5. **The copy is plain text.** A description is a list of paragraphs. An FAQ is a question and a one-paragraph answer. There are no links, no bold and no sub-headings.
6. **Headings.** The description heading is "About " followed by the page's own title ("About Engagement Rings"), and an entry can replace it. The FAQ heading is "Frequently Asked Questions".
7. **The FAQ rows are the site's own accordion rows**: native `<details>` with the existing `.faq-list` and `.faq-row` classes, in one column. Every row starts closed. Opening one row does not close another.
8. **The sections are the same on every page number and with every filter.** `?page=2`, `?shape=Cushion` and a filter with no results all keep them.
9. **The questions are also published as `FAQPage` structured data**, in the page's existing JSON-LD script, when the admin's existing "faq schema" switch is on (`structuredData.faq`, on by default).

Why a data file and not the admin: on Vercel the SQLite database lives in the temp directory (`src/lib/sqlite-storage.ts`, `VERCEL === "1"`), so anything typed into the admin there is lost when the instance restarts. Most collection pages are also not admin records at all: 15 of them (`engagement`, `wedding`, `sale` and the rest) exist only as the `copy` map in the page file.

Why the server page and not `collection-client.tsx`: the sections need no JavaScript, and a filter or a page change should leave them alone. In the prototype, a click on a page link left the FAQ section as the same DOM node.

Why closed rows, when `/faq` opens its first row: this list is 10 to 20 rows at the bottom of a shopping page, and the reference shows them closed.

### How it looks

The reference, in this site's own palette and type. The values below are what I built and looked at in screenshots.

- **Description band.** Full width, `--cullen-oatmeal` background, 64px padding above and below (48px at 767px and narrower). It starts 56px under the page numbers. That 56px is the bottom padding `.plp-layout` already has.
- **Headings.** Both are `<h2>` in the site's display serif at its heading weight, centred, `clamp(1.6rem, 2.6vw, 2.1rem)`: 33.6px from 1293px up, 25.6px from 984px down. 24px separates a heading from what follows.
- **Description text.** A centred column, at most 820px wide, with the text left-aligned in it: 15px with a 25.5px line height, `--cullen-muted`, 14px between paragraphs. The reference centres its single paragraph. Several paragraphs read better left-aligned.
- **FAQ section.** The page background, the same padding as the band, and the list in the same 820px column. A closed row with a one-line question is 76.19px tall. The marker is the site's "+", and "−" when the row is open. The reference has chevrons, and the site's own rows are used so that these match `/faq`.
- **With no description**, a 1px `--cullen-border` hairline separates the FAQ section from the product list above it, because both are on the page background.
- **The footer** starts 64px under the last question (48px on phones).

## Three traps

I hit each of these in the prototype. The code below already handles them. They matter if you write it another way.

1. **Do not lay the paragraphs out as a grid.** My first version used `display: grid` with a `gap`. One unbroken word in the copy (a URL was enough) widened the grid column to 856px at every screen width, and all six paragraphs of the test description with it. At 375px and 320px every paragraph ran past the edge of the screen and was cut off, because `html` and `body` have `overflow-x: clip` and nothing scrolls. With block layout and `overflow-wrap: anywhere` each paragraph is as wide as its column (335px and 280px) and the long word wraps.
2. **The site's `.faq-row` has no gap between the question and the marker.** `summary` is a flex row with `justify-content: space-between`, and the "+" is its `::after`. Short questions never show the problem. At 375px, without the two marker rules below, an ordinary two-line question ended 12px from the "+", and a question that filled its line ended 2.2px from it. Without `overflow-wrap: anywhere`, an unbroken word in a question ran 521px past the row. With all three, the text stays at least 16px from the marker (16.44px at 320px was the smallest I measured). Scope them to `.collection-faq`. The `summary`, `.faq-row` and `.faq-list` rules in `globals.css` and `storefront.css` also style `/faq`, the homepage and the product page accordions.
3. **Keep the data file free of imports.** `tests/domain.test.mjs` imports it directly. Node strips the types but does not resolve the `@/` alias.

## The change

Seven files: two new, five edited.

| File | Change |
| --- | --- |
| `src/data/collection-content.ts` | New. The copy, keyed by collection slug. |
| `src/components/commerce/collection-content.tsx` | New. The two sections. A server component. |
| `src/app/collections/[slug]/page.tsx` | Looks up the copy and renders the sections after the product list. |
| `src/components/seo/storefront-structured-data.tsx` | Passes the questions through. |
| `src/lib/seo.ts` | `jsonLdForPath` takes the questions and adds a `FAQPage` node. |
| `src/app/storefront.css` | New `COLLECTION DESCRIPTION AND FAQ` block. |
| `tests/domain.test.mjs` | One new test for the data file. |

The same change may still be on this machine as a patch against `9765977`, with the seven finished files next to it:

```
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\content\reference\collection-content.patch
C:\Users\aashu\AppData\Local\Temp\gemoire-audit\content\reference\files\
```

If the patch is there and `git apply --check <patch>` passes, apply it and read the diff against the sections below. I tested that it applies to a working tree with this repo's line endings. On this machine `git apply` writes every file it touches with CRLF, and four of these were LF (`page.tsx`, `storefront-structured-data.tsx`, `seo.ts`, `tests/domain.test.mjs`). The commit is not affected. To put the working tree back as it was, run `sed -i 's/\r$//'` on those four. If the patch is gone or does not apply, make the edits by hand. The sections below are the same change.

If you find a cleaner way to get the same behaviour, use it and say so in your report. The nine points under "What to build" are decided, and the checks under "Verify" are the gate.

### 1. `src/data/collection-content.ts` (new)

```ts
// Long-form copy shown at the bottom of a collection page, under the product list and the page
// numbers: a description ("About Engagement Rings") and a list of frequently asked questions.
// Keyed by collection slug, the last part of /collections/<slug>.
// Rendered by src/components/commerce/collection-content.tsx.
//
// This is the only file to edit when the client supplies copy:
//   heading      Optional. The heading above the description. Leave it out for "About <page title>".
//   description  One string per paragraph. Leave it out and the page shows no description.
//   faqs         Question and answer pairs, shown in this order. Ten to twenty per collection is
//                what the client expects. Leave it out and the page shows no FAQ section.
// A collection that is not listed here shows neither section.
//
// Everything is plain text and is shown exactly as written. There is no HTML, no Markdown and no
// links: a tag or a "[label](url)" would appear on the page as typed (a domain test rejects
// both). Within one collection every question must be different.
//
// The questions are also published as FAQPage structured data (src/lib/seo.ts), so write questions
// about that collection. Do not paste the same question and answer into several collections, and
// do not repeat the general questions on /faq word for word.
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export type CollectionFaq = {
  question: string;
  answer: string;
};

export type CollectionContent = {
  heading?: string;
  description?: string[];
  faqs?: CollectionFaq[];
};

export const collectionContent: Record<string, CollectionContent> = {
  // PLACEHOLDER copy, so the two sections can be reviewed on one page. It only restates what the
  // site already says (src/data/faqs.ts, the ring sizing guide, the product page). Replace all of
  // it with the client's copy for Engagement Rings.
  engagement: {
    description: [
      "Every GEMOIRE engagement ring begins with a lab-grown diamond: a real diamond with the same physical, chemical and optical qualities as a mined one, grown in a controlled setting, then cut and certified independently.",
      "Choose the shape that feels like you, from a classic round or oval to pear, marquise, cushion, radiant, Asscher, princess and emerald cuts, then pair it with platinum or 18ct yellow, white or rose gold. Solitaire, halo, bezel, three-stone, toi et moi and east-west settings are all made to order.",
      "Most rings are crafted in four to six weeks and arrive fully insured, with a lifetime manufacturing warranty. If you would like guidance, book a private showroom appointment and a specialist will help you compare designs in person.",
    ],
    faqs: [
      { question: "Are lab-grown diamond engagement rings made with real diamonds?", answer: "Yes. A lab-grown diamond is a real diamond with the same physical, chemical and optical qualities as a mined diamond. It is grown in a controlled setting, then cut and certified independently." },
      { question: "Do your engagement rings come with a diamond certificate?", answer: "Diamonds one carat and above arrive with IGI certification. Your certificate details are also kept in your secure order record." },
      { question: "How long does an engagement ring take to make?", answer: "Most made-to-order rings are crafted in four to six weeks. Ready-to-ship pieces leave our studio within ten business days." },
      { question: "Can I design my own engagement ring?", answer: "Absolutely. Choose your metal, diamond and setting, or begin a private design consultation for something singular." },
      { question: "Which diamond shape should I choose for an engagement ring?", answer: "Your shape should reflect how you live as much as how you look. Our setting quiz is a calm place to start, and our specialists can refine the details with you." },
      { question: "How do I find the right ring size for an engagement ring?", answer: "If you already own a ring that fits comfortably, measure its inner diameter and compare it with the chart in our ring sizing guide. If your measurement falls between two sizes, we recommend choosing the larger one." },
      { question: "What does the lifetime warranty on an engagement ring cover?", answer: "Our lifetime warranty covers manufacturing defects, and our complimentary care includes a lifetime resizing promise where the design allows." },
      { question: "Do you ship engagement rings worldwide?", answer: "Yes. Every order is fully insured from our studio to your door, with tracking shared as soon as it departs." },
      { question: "Do you offer moissanite engagement rings?", answer: "We offer a select made-to-order moissanite edit for clients who love its bright, lively fire. Speak with our team to compare it with lab-grown diamond." },
      { question: "Can I see engagement rings in person before I order?", answer: "Yes. Private appointments are available in Los Angeles, Houston, San Diego, Austin and San Francisco." },
    ],
  },
};
```

### 2. `src/components/commerce/collection-content.tsx` (new)

No `"use client"`. The file imports only a type.

```tsx
import type { CollectionContent as Content } from "@/data/collection-content";

// The description and the FAQ list at the bottom of a collection page. A server component: both
// sections are in the HTML the server sends and need no JavaScript. The FAQ rows are native
// <details>, like the site's other accordions.
export function CollectionContent({ title, content }: { title: string; content: Content | undefined }) {
  const description = content?.description ?? [];
  const faqs = content?.faqs ?? [];
  return <>
    {description.length > 0 && <section className="collection-about" aria-labelledby="collection-about-heading">
      <div className="shell">
        <h2 id="collection-about-heading">{content?.heading ?? `About ${title}`}</h2>
        <div className="collection-about-copy">{description.map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
      </div>
    </section>}
    {faqs.length > 0 && <section className="collection-faq" aria-labelledby="collection-faq-heading">
      <div className="shell">
        <h2 id="collection-faq-heading">Frequently Asked Questions</h2>
        <div className="faq-list">{faqs.map((faq, index) => <details className="faq-row" key={index}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}</div>
      </div>
    </section>}
  </>;
}
```

No `open` attribute on any row. `.faq-list` and `.faq-row` already exist. Keyboard focus on a question already has a ring (`summary:focus-visible` at the top of `storefront.css`), so add none.

### 3. `src/app/collections/[slug]/page.tsx`

This file is written as long single-line JSX. Make surgical edits and don't reformat lines you are not changing. There are four.

**Two imports**, each under its sibling:

```tsx
import { collectionSubcategories } from "@/data/collection-subcategories";
import { collectionContent } from "@/data/collection-content";
import { CollectionSubcategories } from "@/components/commerce/collection-subcategories";
import { CollectionContent } from "@/components/commerce/collection-content";
```

**The lookup**, on a new line under `const subcategories = …`. `Object.hasOwn` is the same guard that line uses: a slug such as `constructor` must not read from the object's prototype.

```tsx
  const content = Object.hasOwn(collectionContent, slug) ? collectionContent[slug] : undefined;
```

**The end of the `return` line.** Before:

```tsx
hasStrip={Boolean(subcategories)}/>}<StorefrontStructuredData pathname={`/collections/${slug}`}/></main>;
```

After:

```tsx
hasStrip={Boolean(subcategories)}/>}<CollectionContent title={details.title} content={content}/><StorefrontStructuredData pathname={`/collections/${slug}`} faqs={content?.faqs}/></main>;
```

The sections come after the closing `}` of the ternary, so they follow the product list and also the "Nothing here yet" state of a collection with no products. `details.title` is the text of the page's `<h1>`.

### 4. `src/components/seo/storefront-structured-data.tsx`

The component gains an optional `faqs` prop and passes it on:

```tsx
export function StorefrontStructuredData({ pathname, product, faqs }: { pathname: string; product?: ProductSchemaInput; faqs?: ReadonlyArray<{ question: string; answer: string }> }) {
  const value = jsonLdForPath(pathname, product, faqs);
```

### 5. `src/lib/seo.ts`

`jsonLdForPath` gains a third, optional parameter:

```ts
export function jsonLdForPath(
  pathname: string,
  product?: { name: string; description: string; image: string; usdPrice: number; rating: number; reviewCount: number; stock?: number },
  faqs?: ReadonlyArray<{ question: string; answer: string }>,
) {
```

Add this block between the existing `/faq` block and `if (site.structuredData.breadcrumbs) {`:

```ts
  // Questions a page shows itself (the FAQ list at the bottom of a collection page). /faq, above, reads its own list.
  if (faqs?.length && site.structuredData.faq) {
    nodes.push({
      "@type": "FAQPage",
      mainEntity: faqs.map(faq => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    });
  }
```

The `/faq` block stays as it is. No caller passes `faqs` for `/faq`, so that page cannot get two `FAQPage` nodes. The other callers of `jsonLdForPath` (the product page, `/faq` and the policy pages) need no change.

### 6. `src/app/storefront.css`

The file has CRLF line endings. Keep them, and touch nothing outside this one place. Insert the block below between the `.product-grid:focus-visible` rule (the last rule of the `COLLECTION PAGINATION` block) and the `/* ===== PRODUCT DETAIL PAGE ===== */` comment, with one blank line after it.

```css
/* ===== COLLECTION DESCRIPTION AND FAQ =====
   Two full-width sections at the bottom of a collection page, under the product list
   and the page numbers (src/components/commerce/collection-content.tsx). The FAQ rows
   are the site's own .faq-list and .faq-row. Base rules first, then the phone block
   after the rules it overrides. */

/* The copy is the client's: a long unbroken word (a URL, a product code) wraps instead
   of running off a phone screen. */
.collection-about,
.collection-faq {
  overflow-wrap: anywhere;
  padding-block: 64px;
}

.collection-about {
  background-color: var(--cullen-oatmeal);
}

.collection-about h2,
.collection-faq h2 {
  font-size: clamp(1.6rem, 2.6vw, 2.1rem);
  margin-bottom: 24px;
  text-align: center;
}

/* Block layout on purpose. As a grid, one unbroken word widens the column and every
   paragraph with it. */
.collection-about-copy {
  color: var(--cullen-muted);
  line-height: 1.7;
  margin-inline: auto;
  max-width: 820px;
}

.collection-about-copy p + p {
  margin-top: 14px;
}

/* With no description above it, the FAQ follows the product list on the same
   background, so a hairline separates the two. */
.collection-faq {
  border-top: 1px solid var(--cullen-border);
}

.collection-about + .collection-faq {
  border-top: 0;
}

/* A long question wraps. The marker keeps its size and its distance from the text. */
.collection-faq .faq-row summary {
  gap: 16px;
}

.collection-faq .faq-row summary::after {
  flex-shrink: 0;
}

@media (max-width: 767px) {
  .collection-about,
  .collection-faq {
    padding-block: 48px;
  }
}
```

Use literal pixels in `@media` conditions. `var()` inside a media query makes the whole block never match.

### 7. `tests/domain.test.mjs`

Add the import under the `collectionSubcategories` import:

```js
import { collectionContent } from "../src/data/collection-content.ts";
```

Add this test at the end of the file:

```js
test("collection descriptions and FAQs are plain text, belong to a real collection page and never repeat", () => {
  // The built-in collection pages are the keys of `copy` in the page file. Aaria, Kavya and Mira are the seeded admin collections.
  const page = read("src/app/collections/[slug]/page.tsx");
  const builtIn = [...page.matchAll(/^ {2}"?([a-z0-9-]+)"?: \{ title: "/gm)].map(match => match[1]);
  assert.ok(builtIn.length >= 16 && builtIn.includes("engagement") && builtIn.includes("fine-jewelry"), "could not read the collection slugs from the page file");
  const slugs = new Set([...builtIn, "aaria", "kavya", "mira"]);

  const plain = (text, label) => {
    assert.equal(typeof text, "string", `${label}: must be a string`);
    assert.ok(text.length > 0 && text === text.trim(), `${label}: no empty text and no space at either end`);
    assert.ok(!/[\r\n\t]/.test(text), `${label}: no line breaks or tabs (a new paragraph is a new string)`);
    assert.ok(!/<\/?[a-z!]/i.test(text), `${label}: HTML is shown on the page as typed, so write plain text`);
    assert.ok(!/\]\(/.test(text), `${label}: a Markdown link is shown on the page as typed, so write plain text`);
  };

  const entries = Object.entries(collectionContent);
  assert.ok(entries.length > 0, "at least one collection has copy");
  for (const [slug, content] of entries) {
    assert.ok(slugs.has(slug), `"${slug}" is not a collection page: the key must be the last part of /collections/<slug> (for a new admin collection, add its slug to this test)`);
    assert.deepEqual(Object.keys(content).filter(key => !["heading", "description", "faqs"].includes(key)), [], `${slug}: only heading, description and faqs are read`);
    const description = content.description ?? [];
    const faqs = content.faqs ?? [];
    assert.ok(description.length + faqs.length > 0, `${slug}: an entry needs a description or FAQs`);
    if (content.heading !== undefined) {
      plain(content.heading, `${slug} heading`);
      assert.ok(description.length > 0, `${slug}: the heading belongs to the description, and there is none`);
    }
    description.forEach((paragraph, index) => plain(paragraph, `${slug} paragraph ${index + 1}`));
    faqs.forEach((faq, index) => {
      assert.deepEqual(Object.keys(faq).sort(), ["answer", "question"], `${slug} FAQ ${index + 1}: a question and an answer`);
      plain(faq.question, `${slug} FAQ ${index + 1} question`);
      plain(faq.answer, `${slug} FAQ ${index + 1} answer`);
    });
    const questions = faqs.map(faq => faq.question.toLowerCase());
    assert.equal(new Set(questions).size, questions.length, `${slug}: every question must be different`);
  }
  const pairs = entries.flatMap(([, content]) => (content.faqs ?? []).map(faq => `${faq.question}\n${faq.answer}`.toLowerCase()));
  assert.equal(new Set(pairs).size, pairs.length, "the same question and answer may be marked up as FAQ data on one page only");
});
```

A wrong key in the data file fails silently on the site: the page simply shows nothing. That is why the test checks the keys against the slugs the page file knows.

## Leave these as they are

They look related and are not part of this task.

- **`src/app/collections/[slug]/collection-client.tsx`.** No change. The sections are not part of the client component.
- **The `summary`, `.faq-row` and `.faq-list` rules** in `globals.css` and `storefront.css`. See trap 2.
- **`FAQAccordion`** (`src/components/marketing/faq-accordion.tsx`). It shows the admin's general FAQs on the homepage and on `/faq`, with its own heading and its first row open. Don't reuse it here and don't change it.
- **The admin.** No new screen, no new field on `Collection` or `Faq` in `src/shared/admin-types.ts`, no change to the seed or its version, no migration.
- **The `copy` map and the short description under the `<h1>`** (`.lede`). They stay. `generateMetadata` stays too: the meta description is still the short one.
- **`.plp-layout { padding-bottom: 56px; }`.** It is now the distance between the page numbers and the description band.
- **`src/data/faqs.ts`.** Nothing imports it. Leave it.
- **No extras:** no "Read more" that hides part of the description, no two-column FAQ, no search, no "open all", no one-open-at-a-time behaviour, no open or close animation, no link or Markdown parser, no new dependency.
- **`/collections/constructor` answers 200 with an empty title.** That is an old bug in the `copy[slug]` lookup, which reads from the object's prototype. It is not this task. Mention it in your report.
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status` and `git log --oneline -3`. I expect branch `feat/collection-pagination` at `9765977 docs: add Codex prompt briefs for the shape picker, product card and pagination changes`, or a later commit, with a clean tree apart from untracked `codex-prompt*.md` files and possibly a modified `next-env.d.ts`. If any of the five files this task edits is already modified, stop and say so: that is another session's unfinished work and it would end up in your commit.
2. Confirm the starting point. `ls src/data/collection-content.ts src/components/commerce/collection-content.tsx` finds neither file. `grep -c "collection-about" src/app/storefront.css` prints 0. `ls src/lib/pagination.ts` finds the file: this change sits under the page numbers, so if pagination is missing, stop and say so.
3. Create `feat/collection-description-faq` from the current HEAD. If other files under `src/`, `tests/` or `scripts/` are modified, stay on the branch that is checked out and leave that work exactly as it is: no stash, no revert, no reformatting.
4. Record a baseline with `npm run typecheck` and `npm run test:domain`. The typecheck can take several minutes here, because the repo is in a OneDrive folder. A failing domain test prints a whole stylesheet, so filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. At `9765977` I get a clean typecheck and 32 tests, 29 passing and 3 failing ("currency choice is searchable…", "header exposes the requested click-to-call number", "storefront responsive rules cover tablet, mobile, and narrow phones"). Those three are old regex mismatches. Don't fix them. If your numbers differ, your own baseline is the one that counts.

## Verify

1. **Static.** `npm run typecheck` is clean. `npm run test:domain` gives your baseline plus one passing test: I get 33 tests, 30 passing, and the same 3 failing. Then check that the new test can fail: rename the `engagement` key to `engagment`, run only that test (`node --test --test-name-pattern="collection descriptions" tests/domain.test.mjs`), see it fail with `"engagment" is not a collection page`, and put the key back. I also tried an `<a>` tag in an answer, a Markdown link, a repeated question, an empty paragraph, a trailing space and an unknown field. Each one failed the test.
2. **Server.** Look at what is listening before you build: `netstat -ano | grep -E ":(3000|3100|3101) .*LISTENING"`.
   - Port 3100 is free: run `npm run build`, then `npx next start -p 3100`, and stop that server by PID when you finish. If the build fails in a file you did not touch, don't fix it. Report it.
   - Port 3100 is in use (it was when I wrote this): another session is serving `.next` from there. Don't run `npm run build` in the repo, because it rewrites the files that server is reading, and don't stop that server. Build an isolated copy instead, which is what I did:
     1. `git archive HEAD | tar -x -C <temp>/site`, then copy your seven changed files over it.
     2. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`.
     3. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
     4. From `<temp>/site`: `npx next build`, then `GEMOIRE_DATA_DIR=data npx next start -p 3101`.
     5. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy, or the delete can follow the junction into the real `node_modules`.
   - Port 3000 belongs to the user. Never stop or restart it. Never start a second `next dev` in this folder, because both would write `.next-dev`. If no server is usable, report the static checks and say that the browser checks were not run.
3. **Server HTML.** Both sections are server-rendered, so `curl` is enough. Look inside `<main>`.

   | Path | Cards | Description | FAQ rows | JSON-LD |
   | --- | --- | --- | --- | --- |
   | `/collections/engagement` | 12 | "About Engagement Rings", 3 paragraphs, 120 words | 10, none open | `FAQPage` with 10 questions, then `BreadcrumbList` |
   | `/collections/engagement?page=2` | 12 | same | same | same |
   | `/collections/engagement?page=3` | 7 | same | same | same |
   | `/collections/engagement?shape=Cushion` | 7 | same | same | same |
   | `/collections/engagement?shape=Heart` | 0 | same | same | same |
   | `/collections/sale`, `sale?page=2`, `ready-to-ship`, `mira` | 12 | none | none | `BreadcrumbList` only |
   | `/collections/wedding`, `aaria`, `bracelets`, `best-sellers`, `loose-stones` | 6, 12, 1, 8, 5 | none | none | `BreadcrumbList` only |
   | `/faq` | | | unchanged | `FAQPage` with 8 questions, then `BreadcrumbList`, as before |

   Also, on `/collections/engagement`:
   - There is exactly one `<section class="collection-about"` and one `<section class="collection-faq"`.
   - The order inside `<main>` is `<nav class="pagination"`, the description, the FAQ, the `application/ld+json` script.
   - Each section's `aria-labelledby` matches the `id` of its `<h2>` (`collection-about-heading`, `collection-faq-heading`).
   - No `<details class="faq-row"` has `open`.
   - The first question is "Are lab-grown diamond engagement rings made with real diamonds?" and the last is "Can I see engagement rings in person before I order?".
   - The page has one JSON-LD script. It parses as JSON, and each `Question` has a `name` and an `acceptedAnswer.text`.
4. **Browser checks** in headless Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`; Node 24 has a built-in `WebSocket`, so the DevTools Protocol needs no dependencies). Use real mouse and key events. Four things cost me time:
   - Wait for network idle before navigating away or closing Chrome. On `next start`, a `/_next/image` request that is aborted in its first few milliseconds can leave that image hanging for every later request until the server restarts.
   - Scroll with `behavior: "instant"` before you measure or click, because `html` has `scroll-behavior: smooth`. Opening a row pushes the rows under it down (at 375px the third question left an 800px viewport), so bring each question to the middle of the viewport before you click it.
   - A key event for Enter or Space needs a `text` value (`"\r"`, `" "`). Without it Chrome sends no keypress and the row does not toggle, which looks like a broken page.
   - `element.focus()` fires no focus events unless you send `Emulation.setFocusEmulationEnabled` first. Load the page once at 1536 and resize the viewport, because a fresh load at a phone width can take two minutes to go idle.

   **Layout**, on `/collections/engagement`.

   | Viewport | Section padding | Heading | Column width | Column left edge | Band height with the placeholder copy |
   | --- | --- | --- | --- | --- | --- |
   | 1536 | 64 | 33.6px | 820 | 358 | 396.13 |
   | 1280 | 64 | 33.28px | 820 | 230 | 395.77 |
   | 1181 | 64 | 30.71px | 820 | 180.5 | 392.88 |
   | 1024 | 64 | 26.62px | 820 | 102 | 388.31 |
   | 901 | 64 | 25.6px | 820 | 40.5 | 387.16 |
   | 768 | 64 | 25.6px | 688 | 40 | 438.16 |
   | 767 | 48 | 25.6px | 727 | 20 | 406.16 |
   | 600 | 48 | 25.6px | 560 | 20 | 431.66 |
   | 480 | 48 | 25.6px | 440 | 20 | 508.16 |
   | 414 | 48 | 25.6px | 374 | 20 | 584.66 |
   | 375 | 48 | 25.6px | 335 | 20 | 584.66 |
   | 360 | 48 | 25.6px | 320 | 20 | 635.66 |
   | 320 | 48 | 25.6px | 280 | 20 | 686.66 |

   At every one of those widths:
   - `document.documentElement.scrollWidth` equals the viewport width.
   - Both sections start at x = 0 and are as wide as the viewport.
   - The description column and the FAQ list have the same left edge and the same width, and both are centred.
   - The band starts 56px under the page numbers, the FAQ section starts where the band ends, and the footer starts where the FAQ section ends.
   - The band is `rgb(247, 245, 240)`, and the FAQ section has no background and a 0px top border.
   - Each heading is centred, in the display serif at weight 350, `rgb(28, 25, 23)`, 24px above what follows.
   - A paragraph is 15px with a 25.5px line height, `rgb(107, 114, 128)`, left-aligned, with 14px between paragraphs.
   - A question is 15px, weight 400, `rgb(28, 25, 23)`.
   - The marker is "+" and 12.28px wide.
   - The gap between the end of a question's text and its marker is at least 16px (16.44 at 320, 16.72 at 360, 16.78 at 375).
   - A row is 76.19px tall with a one-line question and 89px with two lines: every row is 76.19 down to 600px, both heights occur from 480px to 360px, and every row is 89 at 320px.

   **Rows**, at 1536 and at 375:
   - Click the first question: its `<details>` is open, the marker is "−", the row grows from 76.19px to 139.19px (89 to 200 at 375) and the page does not scroll.
   - Click the third: both are open.
   - Click the first again: only the third is open.
   - Focus the last page link and press Tab: focus is on the first question, inside the viewport, with the site's ring (a 1.5px `rgb(28, 25, 23)` outline at a 2px offset, which Chrome reports as 1px).
   - Enter opens that row and Enter closes it. Space does the same.
   - The next Tab is the second question.

   **Page numbers still work.** Click "2": the URL is `/collections/engagement?page=2`, the grid has 12 cards, the top of `.collection-toolbar` is within a pixel of the bottom of `.site-header` (136 at 1536, 61 at 375), `document.activeElement` is `.product-grid`, and the FAQ section is the same DOM node as before the click. No request went to a path that starts with `/collections/`. On `/collections/engagement?shape=Heart` the count line reads "0 pieces · Heart" and both sections are still there.

   **Three cases the real data does not have.** Make them in the page with the DevTools Protocol. They only exercise the CSS.
   - *A long unbroken word.* Take the 132-character string `Averyveryveryveryveryveryveryverylongunbrokenwordthatcannotwrapanywherenaturallyonaphone/collections/engagement?shape=Cushion&page=2`. Make it the second paragraph, put it in the first question ("Is … a real question?") and in the first answer ("See … for more."), and open that row. At 1536, 768, 375 and 320 every paragraph is exactly as wide as the column (820, 688, 335, 280), no text reaches past the viewport, and the question ends at least 16px before its marker (21.5, 19.39, 18.88, 17.88). If the paragraphs come out 856px wide, that is trap 1.
   - *No description.* Remove `.collection-about` from the page. The FAQ section then has a 1px `rgb(231, 227, 218)` top border and starts 56px under the page numbers, at every width.
   - *Twenty questions.* Append ten rows cloned from the first ten, numbered 11 to 20. The odd ones ask "How long does it take to receive a made-to-order lab-grown diamond ring from GEMOIRE, including crafting, certification and insured delivery to my door (11)?" with their own number, and the even ones ask "Short question 12?". Nothing overflows. The list is 1589px tall at 1536 and 768, 1919px at 375 and 2077px at 320. The smallest gap between a question and its marker is 16.78px at 375 and 16.44px at 320.

   **What I checked on a second build with temporary entries in the data file**, in case you want to repeat it. Those entries were never part of the change, and that build still had the grid from trap 1.
   - An entry with FAQs only, on `/collections/wedding`: the hairline, three rows and no band.
   - An entry with a description only and its own long heading, on `/collections/sale`: the heading wraps to two lines at 375 and three at 320 and stays centred, and the footer follows the band.
   - An entry on `/collections/bracelets`, with the one bracelet product set to draft in a copy of the database: the server-rendered "Nothing here yet" state, then the band directly under it (the empty state has its own 70px padding), then 20 rows, and 20 questions in the JSON-LD.
   - Never draft a product in `data/gemoire-admin.db`.

   **The schema switch.** With `structuredData.faq` set to false in a copy of the database, `/collections/engagement` keeps its 10 visible rows and the JSON-LD is `BreadcrumbList` only. Don't flip it in `data/gemoire-admin.db`.
5. **Screenshots to take and look at:** both sections on `/collections/engagement` at 1536, 1024, 768, 375 and 320; the FAQ with two rows open at 1536 and 375; the viewport with the page numbers in the middle at 1536 and 375 (what a visitor sees on reaching the end of the list); a focused question at 1536; the long-word case at 320. The band should read as part of this site, the two sections should line up on the same column, and no text should touch a marker or the edge of the screen.

The scripts I used may still be on this machine, in `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\content\scripts\`. `probe.mjs` imports the driver `..\..\sub\cdp3.mjs`. Both assume the class names in this brief. Run them on your build as:

```
ORIGIN=http://localhost:3101 node html-checks.mjs
ORIGIN=http://localhost:3101 OUT=<an absolute folder for screenshots> node probe.mjs layout behave dom shots
```

They print one JSON line per step, and `node summarise.mjs <log>` turns a layout log into a table. My output from the build described here is in `..\reference\` (`html.log`, `layout.log`, `behaviour.log`, `dom.log`, and the screenshots as PNG files). Yours should match it apart from a few pixels of `scrollY`. The lines to look for:

- every layout line has `"overflow":false`;
- after each row click `"scrolledBy":0`;
- after the page click `"sameFaqNode":true` and `"active":"DIV.product-grid"`;
- the `requests after page click` lines hold only `/products/…` paths;
- the last line of each run is `page errors: []`.

`make-stress.mjs` writes the temporary entries for the second build, and `stress-build.log` is my output from it. Recreate the scripts if the folder is gone. Git Bash turns an argument that starts with `/` into a Windows path, so prefix the command with `MSYS_NO_PATHCONV=1` when you pass a URL path to a script.

Six things I did not check, so say so if you cannot either:

- browsers other than Chrome;
- a real phone;
- a screen reader;
- the dev server (every number here is from `next build` and `next start`);
- the deployed site on Vercel;
- Google's Rich Results Test (I only parsed the JSON-LD and read its types).

## Commit

One commit with the seven files. Add the two new files, then commit by path, which leaves out whatever else is staged:

```
git add src/data/collection-content.ts src/components/commerce/collection-content.tsx
git commit -m "feat: add a description and FAQs to collection pages" -- src/data/collection-content.ts src/components/commerce/collection-content.tsx "src/app/collections/[slug]/page.tsx" src/components/seo/storefront-structured-data.tsx src/lib/seo.ts src/app/storefront.css tests/domain.test.mjs
```

For the change exactly as written here, `git show --stat` reports 7 files changed, 204 insertions and 3 deletions (`storefront.css` 64, the data file 57, the test file 41, the component 23, `seo.ts` 13, `page.tsx` 4 and 1, `storefront-structured-data.tsx` 2 and 2). If the stat shows thousands of lines for `storefront.css`, your editor rewrote its CRLF line endings: undo that and make the edit without touching the rest of the file. Don't push.

## Report

In your final message give the diff, the baseline and final test numbers, which server you used for the browser checks, the measured result of each check, and which screenshots you looked at. List anything you assumed, anything you changed that this brief did not ask for, and anything you could not verify.

Repeat these so they reach the client:

- Only Engagement Rings shows the two sections today, and its text is placeholder copy that restates what the site already says. Every other collection shows nothing new until its copy is added to `src/data/collection-content.ts`.
- The copy is plain text: paragraphs, questions and answers. Links, bold text and sub-headings inside the copy are not supported. Say so before the client writes copy that needs them.
- The copy is kept in a code file, not in the admin. On Vercel the database is temporary storage, so copy typed into the admin would be lost. Editing it in the admin is a separate change, and it needs a database that persists first.
- The FAQ uses the site's own "+" rows, not the chevrons of the reference, and the description is left-aligned in a centred column. All questions start closed, and several can be open at once.
- The sections appear on every page number and with every filter.
- The questions are published as `FAQPage` structured data, controlled by the existing "faq schema" switch in the admin. Google limited FAQ rich results to well-known government and health sites in August 2023. I did not check whether that has changed, so do not promise the client a change in how the page looks in Google.
- Each collection needs its own questions. The same question and answer must not be pasted into several collections, and a test rejects that.
- `/collections/constructor` answers 200 with an empty title. It is an old bug in the page's slug lookup, and this change does not touch it.
