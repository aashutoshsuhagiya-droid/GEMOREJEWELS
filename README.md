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
