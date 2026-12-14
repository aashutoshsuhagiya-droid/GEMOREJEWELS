# GEMOREJEWELS

Premium fine lab-grown diamond and luxury jewellery e-commerce platform built with Next.js 15 (App Router), React 19, TypeScript, and Tailwind CSS.

## Getting Started

```bash
# Install dependencies
npm install

# Run the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## SQLite storage and Vercel

- Local development and self-hosted production continue to use `data/gemoire-admin.db`. Existing local data is not moved or reset.
- When `VERCEL=1`, SQLite uses `gemoire-jewels/gemoire-admin.db` inside the operating system's temporary directory (`/tmp` on Vercel). This avoids creating files in Vercel's read-only application directory while retaining native SQLite queries and transactions.
- Set `GEMOIRE_DATA_DIR` to override the data directory, for example a persistent volume on a self-hosted server. Relative paths resolve against the application directory.

## Site images and uploads

- **Admin → Site images** (`/admin/site-images`) lists every storefront picture that is not a product, blog or review photo, with the size to upload for each. The list is `src/lib/site-images.ts`; a page reads a picture with `siteImage("<key>")` from `src/lib/site-image-store.ts`. To make another picture editable, add a slot to that list and read it in the page.
- An uploaded file (site images, product photos, blog covers) is resized in the browser to the size its spot needs, written as WebP and sent to `POST /api/admin/media`. The server accepts only a real JPG, PNG or WebP of up to 4 MB, stores the bytes in the `media_store` table of the SQLite database and serves them at `/media/<hash>.<type>`. Which image a slot shows is stored in `meta_store` under `site-images`.
- Uploads live in the same database file as everything else, so they are exactly as durable as it is. On Vercel's temporary storage (below) an upload exists only on the function instance that received it and is lost with that instance. Uploads need `GEMOIRE_DATA_DIR` on a persistent disk, or a managed database and file store.
- The admin's Reset button clears uploads together with the records that point at them.

### Videos

- **Admin → Site videos** (`/admin/site-videos`) sets the six homepage videos: the five tiles of the video row and the Our Craftsmanship film. Each card shows the size, length and weight to upload. The spots and sizes are `src/lib/site-videos.ts`; a page reads a video with `siteVideo("<key>")` from `src/lib/site-video-store.ts`. A video's cover photo is the site image with the same key. Which video a spot plays is stored in `meta_store` under `site-videos`.
- **A product video** (one per product, optional) is set in the product editor and shown as the last thumbnail of the product page's gallery.
- A video is an **MP4 with H.264**, up to **50 MB** and **3 minutes**, checked on the server from its own bytes (`src/lib/video-info.ts`); anything else is refused with a message. It is uploaded in parts of 2 MB (`POST /api/admin/video-uploads`, then `PUT …/<id>?offset=`, then `POST …/<id>/complete`) and served at `/media/<hash>.mp4` by byte range. A video can also be given as the address of a video file; YouTube, Vimeo, Instagram, Facebook and TikTok pages are refused, because a `<video>` element cannot play them.
- **Video files are kept as files** in a `videos` folder beside the database file (`data/videos/` locally, ignored by git), not inside the database. They are exactly as durable as the database and need the same permanent storage: **back up the `videos` folder together with the database file.**
- Where storage is temporary (`VERCEL=1` without `GEMOIRE_DATA_DIR`), video file uploads are refused and Site images, Site videos and the product editor show a notice. A pasted video address still works there.
- Reset deletes every stored video file and unfinished upload too. A stored video that nothing points at is deleted after a week, like an image.

Vercel temporary storage is only suitable for this seeded demo: it is not shared between function instances and can disappear when an instance is recycled or a deployment changes. Orders, bookings, subscriptions, and admin edits there are **not durable**. A managed database is required before accepting real customer data on Vercel; the temporary-path fix does not provide production persistence. Local database files are not uploaded by this change.

## Shop Pay ("Buy with Shop")

The product page shows Shopify's "Buy with Shop" button only when every setting below is present and well formed, and the database is not in Vercel's temporary folder (on Vercel, set `GEMOIRE_DATA_DIR` to durable storage). With anything missing, the button, its script and the `/api/shop-pay/*` routes are off. The values come from the Shop sales channel of a Shopify store made for Shop Pay Wallet, with Shopify Payments in test mode until live payments are ready. Read them on the server only; none is a `NEXT_PUBLIC_` variable, and none belongs in git (`.env.local` is ignored).

| Variable | Meaning |
| --- | --- |
| `SHOP_PAY_SHOP_ID` | The Shop ID, a whole number. |
| `SHOP_PAY_CLIENT_ID` | The Shop Pay Client ID, a UUID. |
| `SHOPIFY_STORE_DOMAIN` | `something.myshopify.com`. |
| `SHOPIFY_STOREFRONT_PRIVATE_TOKEN` or `SHOPIFY_STOREFRONT_PUBLIC_TOKEN` | Storefront API access. The private one is used when both are set. |
| `SHOPIFY_ADMIN_TOKEN`, or `SHOPIFY_APP_CLIENT_ID` and `SHOPIFY_APP_CLIENT_SECRET` | Admin API access: a fixed token, or an app's client credentials (exchanged for a token that lasts 24 hours). |
| `SHOPIFY_API_VERSION` | Optional. Default `2026-10`. |
| `SHOP_PAY_DEBUG` | Optional. `1` turns on the script's debug mode. Ignored on Vercel. |
| `SHOP_PAY_API_ORIGIN`, `SHOP_PAY_SDK_URL` | For tests only: a stand-in for Shopify's APIs and script. Ignored on Vercel. |

The site's addresses (for example `http://localhost` and the live `https://…` address) also have to be in the Shop sales channel's Domains allow list.
