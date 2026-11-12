# GEMOIRE storefront redesign

Implemented the supplied Cullen-style storefront grammar: navy navigation and dark sections, Jost UI text, Cormorant Garamond headings, square photography, pill buttons, restrained motion, and responsive layouts. Work is local and has not been committed or deployed.

The homepage order is **Hero → Shop by Style → Ready-to-Ship → Showrooms → Reviews → FAQs → Beyond the jewelry → Instagram → Trust badges → Newsletter**, followed by the footer.

| Area | Delivered |
| --- | --- |
| Design system | Exact navy/neutral/gold tokens in `globals.css`, Tailwind mappings, and reusable `CjSection`, `CjButton`, `CjIconCard`, `CjCarousel`, `CjAccordion`, `CjMegaMenu`, `CjProductCard` and image/icon helpers under `src/components/cj/`. |
| Header | White 64px row, full-width 48px navy navigation, five specified labels, gold underline, rotating chevrons, four-column flyouts with a live featured product, search, account/cart controls and navy mobile drawer. |
| Editorial sections | Six style tiles with 600ms scale-to-1.1 animation; arrow controls, counters and native scrolling; flush ready-to-ship split; framed showroom panel; wide story carousel; square Instagram feed. |
| Live content | Top six published reviews sorted by rating, up to eight published home FAQs, all published FAQs on `/faq`, moderated Instagram entries, collection navigation and five cities from settings. |
| Collections/products | Live checkbox facets, search and sort; secondary image crossfade; AUD/USD pricing; metal gradients and navy selection; existing pricing/cart behavior, AR modal, quiz, reviews/replies and related products. |
| Commerce/service pages | Cart quantities and shipping progress, checkout step styling, showroom requests and confirmation, newsletter submissions, blog, account, invoice colors, login chrome and 404. |
| Navigation destinations | Added custom-design, gifts, promise, difference, makers and policy pages so the new links have working destinations. |
| Scope | No changes in this redesign to admin files, API routes, `src/lib`, `src/data`, `src/shared`, or the data directory. The pre-existing prompt edit was left alone. See the separate backend caveat below. |

Verification completed on 12 November 2026:

- `npm.cmd run test:domain`: **18/18 passed**. Includes facet combinations, boundaries, live option counts, URL filters and carousel bounds, alongside the existing commerce/auth checks.
- `npm.cmd run typecheck`: **passed**.
- `npm.cmd run build`: **passed with exit code 0**.
- `node scripts/verify-storefront.mjs`: **104 HTTP checks passed against localhost:3000**, covering served tokens/fonts/assets, routes, filtering, variants, authentication, live admin content changes, subscriptions and bookings. Temporary records were removed.
- **13 headless checks passed**, including keyboard navigation, focus restoration, mobile drawers/filters, actual hover zoom, carousel controls, product crossfade, metal selection, cart quantities, checkout steps, quiz, booking and newsletter confirmation. No order was submitted. No console/page errors were recorded.
- No horizontal overflow on home, collections, product, showroom, cart, checkout or FAQ at **720, 1024 and 1280px**. Screenshot pages also passed at **1440 and 390px**. Reduced motion disables image zoom.
- Palette sweep: **63 storefront files checked; zero old green/forest matches**. `git diff --check` passed.
- Lighthouse 13.5.0 bundled audit: accessibility **96**, best practices **100**, SEO **92**. The remaining findings and performance limitation are explained below.

The captures use the local production build. Images were allowed to load by scrolling the page; no desktop window inspection or mouse clicking was used.

| Screen | Desktop, 1440px | Mobile, 390px |
| --- | --- | --- |
| Home | [Home desktop](artifacts/cullen-redesign/home-1440.png) | [Home mobile](artifacts/cullen-redesign/home-390.png) |
| Solitaire collection | [Collection desktop](artifacts/cullen-redesign/plp-1440.png) | [Collection mobile](artifacts/cullen-redesign/plp-390.png) |
| Product detail | [Product desktop](artifacts/cullen-redesign/pdp-1440.png) | [Product mobile](artifacts/cullen-redesign/pdp-390.png) |

Evidence: [headless results and capture metadata](artifacts/cullen-redesign/verification.json), [Lighthouse report](artifacts/cullen-redesign/lighthouse-mobile.html), [raw Lighthouse results](artifacts/cullen-redesign/lighthouse-mobile.json), and [mobile lab measurements](artifacts/cullen-redesign/performance-measurements.json).

| Deviation or caveat | Current behavior and reason |
| --- | --- |
| Reference and fonts | Implemented against the supplied specification; an independent pixel comparison with Cullen's live site was not performed. Cormorant Garamond is the requested substitute for proprietary ABC Arizona Mix. Real Jost and Cormorant fonts are bundled locally; Geist remains available for admin. |
| Photography | Uses five locally bundled copies of the existing Unsplash demo photographs and live admin image URLs. Some demo photographs show necklaces/earrings despite ring-style labels. The showroom/craft imagery is editorial jewelry photography, not verified photographs of GEMOIRE premises or makers. Approved photography can replace these through admin or the editorial assets. No Cullen CDN images are used. [Sources](public/images/editorial/SOURCES.md). |
| Portrait sizing | The nominal 571px minimum is relaxed below 1600px to preserve the 2:3 tile proportions and the required four/two/one visible cards within the container. Four 571px-tall, 2:3 cards plus gutters cannot fit inside a 1500px container. |
| Mobile wide tiles | Wide story tiles have a 320px minimum height on mobile so their title, description and action fit. Hero actions stack on narrow screens. |
| Background shorthand | Followed the detailed section instructions: ready-to-ship is warm; the showroom section has a neutral outer area and warm inner panel. These differ from the brief's compressed background-pattern shorthand. |
| Review headline and FAQs | Used “Five-star stories, shared with love” instead of claiming tens of thousands of reviews. Home shows up to eight real published FAQs, interpreting “68” as the surrounding brief's 6–8 range; `/faq` shows the full published list. No reviews or FAQ answers were fabricated. |
| Showroom details | Configured Mumbai, Delhi NCR, Bengaluru, Hyderabad and Pune through the existing admin settings API. Addresses, phone numbers and detailed opening hours were not supplied and are absent from the existing settings model. The page uses appointment requests, email/callback contact and “By appointment” availability. |
| Product fields and gallery | Displays the images actually stored in admin, so some products have two thumbnails rather than three. Shape options link to real catalogue pieces. Band width is not a stored field, so it reads “Tailored to your setting”. The monthly amount is labeled as a price guide, with no new financing integration. |
| Gift cards | The gift-card action opens an email enquiry because the existing catalogue/checkout has no gift-card product flow. Personalisation routes to an appointment. |
| Separate backend change | During this work, commit `038b258` replaced SQLite with a worker-local memory store in `src/lib/admin-repository.ts`. That change was outside this redesign and was left untouched. Same-worker admin/storefront updates passed HTTP acceptance, but writes reset on worker restart and are not shared across workers. Durable SQLite persistence and restart-safe sync therefore remain unresolved in the current checkout. The five city settings must be reapplied after a reset while this backend remains in use. |
| Lighthouse performance target | A full **90+ performance score is unverified**. The installed DevTools Lighthouse bundle deliberately omits FCP/LCP/TBT/Speed Index, and fetching the full package was blocked by network permissions. Its partial performance category was excluded from the delivered report. A separate single local lab run at 412×823, 150ms latency, 1.6384Mbps and 4× CPU slowdown measured **FCP/LCP 2.884s, CLS 0, and 121ms observed startup blocking**. These are browser measurements, not a Lighthouse score or field CWV. |
| Footer contrast | Kept the explicitly requested white-at-40%-opacity footer fine print. Its measured contrast is approximately 3.68:1 on navy, below the 4.5:1 accessibility threshold, and accounts for the remaining contrast finding. |
| SEO audit | The existing Next.js metadata wiring is preserved. HTTP confirms the home description is emitted in streamed markup after the head; the bundled Lighthouse audit flags the absence of a description in the head. |

To recheck the implementation with the local development server running:

```powershell
npm.cmd run test:domain
npm.cmd run typecheck
npm.cmd run build
node scripts/verify-storefront.mjs
```

To reapply only the requested city settings after a local worker reset:

```powershell
node scripts/configure-showroom-cities.mjs
```

The helper authenticates against the existing local demo API and verifies that all unrelated settings remain unchanged. `CJ_ORIGIN` can select another local port. Restoring durable storage is a separate backend decision; the helper does not change the storage implementation.

For repeatable headless captures, set `CJ_PLAYWRIGHT_MODULE` to an installed `playwright-core` package and `CJ_BROWSER_EXECUTABLE` to a headless Chromium executable, then run `node scripts/capture-storefront.mjs`. `scripts/measure-storefront-performance.mjs` uses the same environment. The limited audit script, `scripts/audit-storefront.mjs`, additionally accepts `CJ_LIGHTHOUSE_MODULE` pointing to the installed Chrome DevTools MCP `third_party/index.js`. These tools are not added as application dependencies.
