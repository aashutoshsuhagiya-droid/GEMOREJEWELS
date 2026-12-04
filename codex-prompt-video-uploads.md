# Codex prompt: video uploads in the admin, a video on product pages, and upload buttons for the last image fields

Copy everything below the line into Codex.

---

You are working in the GEMOIRE storefront repo: Next.js 15.5 (App Router), React 19, SQLite through better-sqlite3. Storefront styling is hand-written CSS in `src/app/globals.css` and `src/app/storefront.css`. The admin is styled with Tailwind classes. This document is the whole brief. Ignore the other `codex-prompt*.md` and `*-PROMPT*.md` files in the repo root.

## The request

The site owner's note, translated:

> Add an option in the admin to upload all the images and videos of the website, and show the image size and resolution to upload for each one.

Most of the image half already exists. Commit `2b0d942` (on `main`) added **Admin → Site images**, where about sixty storefront pictures can be replaced, each card showing the size to upload. Product photos and blog covers can be uploaded too, with their sizes shown.

I asked the site owner what this brief should cover. They decided:

1. **Keep what is built.** Add what is missing: videos, and the image fields that still only take a pasted address.
2. **A video can be supplied as a file upload or as a pasted address.** Both, the way images work today.
3. **Products get a video too**, set in the product editor and shown in the product page's gallery.

So this brief has three parts:

- **Part 1: site videos.** The six video spots on the homepage become editable in the admin.
- **Part 2: product video.** One optional video per product.
- **Part 3: share images.** Upload buttons, with the size, on the image fields that are still address-only.

## Read this first

**I did not build or run this change.** What I did:

- read the code at `2b0d942` (`main`) on 2026-12-04. Every statement below about the repo is from that;
- ran `node --test tests/domain.test.mjs` there: 64 tests, 61 passing;
- read `https://vercel.com/docs/functions/limitations` on 2026-12-04 (the page is dated 2026-08-24). It says: "Vercel Functions accept request bodies up to **4.5 MB** by default", and "The response body size limit is **4.5 MB**, except for streamed responses";
- loaded one product page of the live site and read its `<head>`.

Nothing here was tested in a browser. Where a behaviour depends on a browser, this brief says so and tells you to check it. Do not treat any code shape here as tested.

## What the site does today

**Images (built, keep):**

- `src/lib/site-images.ts` is a list of named image slots. Each has a key, a label, where it is shown, an upload size (`width`, `height`), a fit (`cover` or `contain`), a tip and a default. It has no runtime imports, so `tests/domain.test.mjs` imports it directly.
- `src/lib/site-image-store.ts` gives a page a slot's current image: `siteImage("<key>")` or `getSiteImages()`.
- `src/components/admin/site-images-screen.tsx` is the admin screen (`/admin/site-images`). Read it before you build Part 1: the new screen should look and behave like it.
- `src/components/admin/image-upload.ts` has `uploadImage(file, target)`. It resizes the photo in the browser to the size the spot needs, writes it as **WebP**, and posts it to `POST /api/admin/media`.
- `src/app/api/admin/media/route.ts` accepts a real JPG, PNG or WebP of up to 4 MB. What the file is comes from its bytes (`src/lib/image-info.ts`), never from the Content-Type header or the file name. The bytes are stored in the `media_store` table. The address is `/media/<24 hex characters of the file's SHA-256>.<webp|jpg|png>`.
- `src/app/media/[id]/route.ts` serves an upload, cacheable for good, with `X-Content-Type-Options: nosniff`.
- Which image a slot shows is stored in `meta_store` under the key `site-images`.
- An upload that no record points at is deleted after a week (`pruneUnusedMedia` in `src/lib/admin-repository.ts`). "Points at" means the text `/media/<id>` appears in a row of `entity_store` or `meta_store`.
- The admin's Reset button (`resetDemoData`) deletes every upload.
- The product editor (`src/components/admin/connected-product-editor.tsx`) takes up to 8 photos, by upload or address, and shows "Photo size: 1600 × 1600 px (1:1, square)". The blog editor shows 1600 × 900 px for covers.

**Videos (nothing is editable):**

- The homepage has six video spots and all six are empty:
  - **The video row** at the bottom of the homepage: `src/components/marketing/video-gallery.tsx`. Five tiles. Their addresses are the `src: ""` entries of the `galleryVideos` constant in that file. A tile with no address shows its cover photo and a "Coming soon" badge. A tile with an address shows a play button, and a click swaps the photo for `<video controls autoPlay playsInline preload="none">`. The cover photos are the site images `home.video.1` to `home.video.5`, which the homepage passes in as the `posters` prop.
  - **The Our Craftsmanship film**: `src/components/marketing/craftsmanship-section.tsx`, a server component. Its address is the constant `productionVideoSrc = ""`. With an address it renders `<video className="showroom-video" muted loop playsInline autoPlay controls>`. Without one it shows the site image `home.craftsmanship` and "Our production film — coming soon".
- Products have no video. `AdminProduct` in `src/shared/admin-types.ts` has `images`, `hoverImage` and `ogImage`.
- The product page's gallery is in `src/components/commerce/product-detail.tsx` (a client component written as long single lines). `gallery` is a list of up to 8 photos. `.pdp-primary` is a square frame (`aspect-ratio: 1`) holding the chosen photo. `.thumbs` is a row of 65px buttons (60px at 900px and below), shown when there is more than one photo. `image` is the index of the chosen photo.
- There is no `<video>` anywhere else in `src/`, and no video file in `public/`.

**Image fields that only take a pasted address:**

| Where | Field | What it is used for |
| --- | --- | --- |
| Product editor, "Search & social" | "Open Graph image URL" | The picture shown when the product's link is shared. Defaults to the primary photo. |
| Admin → SEO & Analytics, per page (`src/components/admin/connected-admin-screens.tsx`) | "Open Graph image" | The picture shown when that page's link is shared. |
| Admin → SEO & Analytics, Site-wide tab (same file) | "Default OG image" | The share picture for a page that has none of its own. |
| Admin → Collections, edit drawer (`src/components/admin/repository-catalog-extras.tsx`) | "Cover image URL" | The collection's card in the admin, and the collection page's share picture until that page has its own (`ogImage: existing?.ogImage \|\| collection.coverImage` in `admin-repository.ts`). No storefront page shows it. |

All four are share pictures. `src/lib/seo.ts` puts them in the page's `og:image`.

**Storage:**

- The database is one SQLite file. `sqliteDatabasePath` in `src/lib/sqlite-storage.ts` puts it in `GEMOIRE_DATA_DIR` when that is set, in the system temp folder when `VERCEL=1`, and in `./data` otherwise.
- The live site is on Vercel with no `GEMOIRE_DATA_DIR`. There, every server instance has its own temp folder and loses it when the instance is recycled. README.md says so under "Site images and uploads". **On the live site today, no upload is kept.**
- `.gitignore` ignores `/data/*.db` and its three companion files. It does not ignore anything else in `data/`.
- The site has no Content-Security-Policy. `next.config.ts` allows `images.unsplash.com` and `cdn.builder.io` for `next/image`.

## What to build

These points are decided.

**Part 1: site videos**

1. **A new admin screen, Admin → Site videos** (`/admin/site-videos`), in the sidebar's Content group right after Site images. It lists the six homepage video spots as cards, built like the Site images cards.
2. **Each card shows the size to upload**: pixel size and shape, the format, the recommended length, and the file weight to aim for. The numbers are in "Sizes" below.
3. **A video is set by uploading an MP4 file, or by pasting the address of a video file.** It is live on the site as soon as the upload finishes or the address is saved. "Remove video" takes it off again.
4. **After an upload the card says what the file is** (its pixel size, length and weight) and warns when it is smaller than recommended, a different shape from the frame, longer than recommended or heavier than recommended. A warning never blocks the upload.
5. **The cover photo of each video stays where it is**: the site image with the same key, under Site images. The card links to it.
6. **On the homepage, a video-row tile that has a video plays it** the way that component already plays one. A tile without a video keeps its "Coming soon" badge.
7. **The Our Craftsmanship film plays without sound, on a loop, with controls.** It starts when at least half of it is on screen and pauses when it is not. Nothing of the file is downloaded before that. A visitor whose device asks for reduced motion gets the cover photo with the controls and no autoplay. With no video, the section is as it is today.

**Part 2: product video**

8. **One optional video per product**, set in the product editor's "Images & badges" section by upload or by address, with a "Remove video" button, the size line, and the same after-upload verdict as in point 4. It is saved with the product's Save button, like the photos.
9. **On the product page the video is the last thumbnail**, after the photos. The thumbnail is the primary photo with a play mark over it. The thumbnail row is shown when photos plus video are more than one.
10. **Choosing that thumbnail shows the video in the square frame**: the whole video is always visible (never cropped), it starts playing without sound, loops, and has controls. Choosing a photo again removes the video element, which stops it.
11. **Nothing of the video is downloaded until the shopper chooses its thumbnail.** The `<video>` element is not in the page before that.
12. **If the video cannot be played, the gallery goes back to the first photo and the video thumbnail is removed** for that page view.
13. **Product cards, the bag, the order and the product's structured data do not change.**

**Part 3: share images**

14. **Each of the four fields in the table above gets an "Upload a photo" control next to its address field**, and a line that says the size: **1200 × 630 px (1.91:1, wide)**.
15. **A share image is stored as a JPEG**, not as WebP.

**All three parts**

16. **A video file must be an MP4 whose picture is H.264**, at most **50 MB** and at most **3 minutes**. Anything else is refused with a message that says what to do. What the file is comes from its bytes.
17. **A file is uploaded in parts of 2 MB**, with a progress percentage.
18. **Video files are stored as files in a `videos` folder beside the database file**, not inside the database.
19. **Where the server's storage is temporary, a video file upload is refused** with a message that says why. A pasted address still works there. Site images, Site videos and the product editor's video block show a notice on such a server.
20. **Only a signed-in admin can upload or change anything.** Staff and Admin roles both can, as with images today.

Why it is built this way:

- **A separate Site videos screen.** Site images is described and tested as "every picture". A video card needs different controls: a progress bar, a length, a player.
- **MP4 with H.264 only.** It is the one format every current browser plays. An iPhone's default recording is HEVC, often in a `.mov` file, and many browsers cannot play that. A browser cannot convert a video the way `uploadImage` converts a photo, so the file has to arrive right.
- **Parts of 2 MB.** A Vercel function refuses a request body over 4.5 MB. Images stay under it because they are resized first. A video cannot be.
- **Files beside the database.** A 50 MB file inside the SQLite file would be carried by every backup and every write-ahead log, and deleting it does not shrink the file. A file on disk can be read by byte range directly. It is exactly as durable as the database, because it is in the same folder.
- **Refusing uploads on temporary storage.** A multi-part upload cannot work when each part may reach a different server instance. `src/lib/auth-config.ts` follows the same rule: a missing setting locks a feature instead of half-opening it.
- **The film waits until it is on screen.** It is near the middle of the homepage. Autoplay at page load would download it for every visitor, including the ones who never scroll that far.
- **The product video is shown whole.** Product photos are cropped to the square, which is fine for a centred piece. A video shot upright on a phone would lose most of its picture.
- **JPEG for share images.** Link previews are drawn by other companies' software. I did not test which of them read WebP. JPEG is the format all of them read.

## Sizes

| Spot | Key | Frame on the site | Upload size | Length | Aim for |
| --- | --- | --- | --- | --- | --- |
| Homepage video row, tiles 1 to 5 | `home.video.1` … `home.video.5` | 9:16. A tile is 200px wide (`min(200px, 80vw)` at 900px and below). The frame crops (`object-fit: cover`). | **1080 × 1920 px (9:16, tall)** | up to 30 seconds | under 15 MB |
| Our Craftsmanship film | `home.craftsmanship` | The column's width by 320px tall. At 900px and below, the full width by `clamp(240px, 48vw, 380px)`. The frame crops. | **1920 × 1080 px (16:9, wide)** | up to 60 seconds | under 20 MB |
| Product video | one per product | A square. The whole video is shown (`object-fit: contain`). | **1080 × 1080 px (1:1, square)** | up to 30 seconds | under 15 MB |
| Share image | four fields | Decided by the app that shows the link. | **1200 × 630 px (1.91:1, wide)** | | |

- The frame measurements are from `src/app/storefront.css`.
- The tips to show: for the video row, "A tall video, like a phone reel. Keep the subject in the middle." For the film, "A wide video. It plays without sound, so it must make sense silent. The top and bottom are cropped a little." For a product, "A square video fills the frame. Any other shape is shown whole, with space beside or above it."
- `sizeLabel(1200, 630)` in `site-images.ts` would print "40:21". Write the share size as "1200 × 630 px (1.91:1, wide)".

The warnings, with the same thresholds `sizeVerdict` uses for photos:

- **soft:** the width or the height is under 60% of the upload size;
- **cropped:** the frame crops, and the video's shape differs from the upload size's by more than a quarter (width÷height divided by the recommended width÷height is over 1.25 or under 0.8);
- **long:** the length is over the recommended length;
- **heavy:** the file is over the weight to aim for.

A video given as an address has no known size, so it gets no verdict.

## Design

Use your own judgement on names and file layout where this section does not explain a reason. The twenty points above and the rules marked **must** are fixed.

### The pieces

| Piece | What it does |
| --- | --- |
| `src/lib/video-info.ts` (new) | No runtime imports. Reads an MP4: finds a box, and from the `moov` box reads the picture's codec, pixel size and length. The limits. The byte-range arithmetic for serving. |
| `src/lib/site-videos.ts` (new) | No runtime imports. The six slots, the product video size, the share image size, what a video address may be, and the verdict. |
| `src/lib/site-video-store.ts` (new) | Server only. A slot's current video for a page, like `site-image-store.ts`. |
| `src/lib/sqlite-storage.ts` | Two small additions: the videos folder, and whether storage is temporary. |
| `src/lib/admin-repository.ts` | Site video settings in `meta_store` under `site-videos`. A record per stored video. Unfinished uploads. Pruning. Reset. `video` passed through `toStorefrontProduct`. |
| `src/app/api/admin/video-uploads/…` (new) | Start an upload, receive a part, finish. |
| `src/app/api/admin/site-videos/route.ts` (new) | List the slots and change one, like `site-images/route.ts`. |
| `src/app/media/[id]/route.ts` | Also serves `<24 hex>.mp4`, by byte range. |
| `src/components/admin/video-upload.ts` (new) | `uploadVideo(file, onProgress)` for the browser. |
| `src/components/admin/site-videos-screen.tsx`, `src/app/admin/site-videos/page.tsx` (new), `sidebar.tsx` | The screen and its sidebar entry. |
| `src/components/marketing/video-gallery.tsx`, `craftsmanship-section.tsx`, `src/app/page.tsx` | The homepage reads its videos from the slots. |
| `src/shared/admin-types.ts`, `src/data/products.ts`, `connected-product-editor.tsx`, `product-detail.tsx`, `src/app/storefront.css` | The product video. |
| `image-upload.ts`, `connected-product-editor.tsx`, `connected-admin-screens.tsx`, `repository-catalog-extras.tsx` | Share image uploads. |
| `.gitignore`, `README.md`, `tests/domain.test.mjs` | See below. |

### Limits

One place for the numbers, in `video-info.ts`:

| Name | Value | Why |
| --- | --- | --- |
| `MAX_VIDEO_BYTES` | 50,000,000 | About a minute of 1080p video at a good bitrate. |
| `VIDEO_PART_BYTES` | 2,000,000 | Well under the 4.5 MB request limit. |
| `MAX_RANGE_BYTES` | 4,000,000 | Under the 4.5 MB limit on a response that is not streamed. |
| `MAX_VIDEO_SECONDS` | 180 | |
| `MAX_VIDEO_SIDE` | 4096 | |

### Reading a video file

An MP4 is a sequence of boxes. Each box starts with a 4-byte big-endian size and a 4-byte type. A size of 1 means the real size is the next 8 bytes. A size of 0 means the box runs to the end of the file. Boxes can hold boxes.

- The first box of the file is `ftyp`. Its first 4 bytes of content are the major brand.
- `moov` holds the description. It can be at the start of the file or at the very end, after the video data (`mdat`). Find it by walking the top-level boxes: read a box's header, skip its content by arithmetic, read the next header. Never read `mdat`.
- `moov/mvhd` holds the timescale and the duration. Version 0 has 32-bit times, version 1 has 64-bit times.
- Each `moov/trak` is a track. The picture track is the one whose `mdia/hdlr` has the handler type `vide`.
- That track's `tkhd` holds the width and height as 16.16 fixed-point numbers, and a 3 × 3 matrix. **A phone video shot upright is stored sideways with a 90° matrix.** When the matrix turns the picture by 90° or 270°, swap the width and the height, so the size you report is the size the viewer sees.
- That track's `mdia/minf/stbl/stsd` holds the codec as the 4-character type of its first entry: `avc1` or `avc3` is H.264. `hvc1` or `hev1` is HEVC. `av01` is AV1. `vp09` is VP9.
- A file recorded by a browser can be fragmented: its `moov` has an `mvex` box and its duration is 0. Treat a duration of 0 as "length unknown": accept the file and give no length warning.

Rules:

- **Must:** a file is accepted only when its first box is `ftyp` with a major brand other than `qt  ` (QuickTime), it has a picture track, that track's codec is `avc1` or `avc3`, each side is between 16 and `MAX_VIDEO_SIDE`, and a known length is at most `MAX_VIDEO_SECONDS`.
- **Must:** every refusal has its own message. For HEVC: "This video is HEVC (H.265), which many browsers cannot play. Export it as an MP4 with H.264 and upload it again." For a `.mov`: "This is a QuickTime file. Export it as an MP4 with H.264 and upload it again." For anything that is not an MP4: "Upload an MP4 video."
- **Must:** the reader never trusts a size it read. A box size smaller than its header, a box that runs past the end of the file, a `moov` over 8 MB, or nesting deeper than the path needs is "this video could not be read", not a crash and not a long loop.
- Write the reader as pure functions that take bytes, plus one walker that takes a `read(offset, length)` function. Then the tests can run it on bytes they build by hand, and the server can run it on a file without loading the file.

### Uploading in parts

Three requests. All need an admin session, and the session is checked before the body is read.

1. **Start**: `POST /api/admin/video-uploads` with `{ size }`.
   - Refused with 503 and the notice's text when storage is temporary.
   - Refused with 413 when `size` is over `MAX_VIDEO_BYTES`, and with 400 when it is not a positive whole number.
   - Deletes unfinished uploads older than 24 hours.
   - Answers `{ uploadId, partBytes }`. The upload id is a random UUID.
2. **A part**: `PUT /api/admin/video-uploads/<uploadId>?offset=<n>`. The body is the raw bytes.
   - The body is at most `VIDEO_PART_BYTES`. `offset + body length` is at most the size given at the start.
   - When `offset` equals the bytes received so far, the body is appended.
   - When `offset + body length` equals the bytes received so far, the part is a repeat of the last one: answer as if it had just been stored, and store nothing. This is what makes a retry safe.
   - Anything else is 409 with `{ received }`, so the browser can carry on from the right place.
   - **Must:** the part at offset 0 has to start with an `ftyp` box. If it does not, delete the upload and answer 400 with "Upload an MP4 video." Nothing that is not an MP4 is ever kept past its first part.
   - Answers `{ received }`.
3. **Finish**: `POST /api/admin/video-uploads/<uploadId>/complete`.
   - Refused with 400 when the bytes received are not the size given at the start.
   - Reads the file's description (above). On a refusal, deletes the upload and answers 400 with the message.
   - Works out the SHA-256 of the whole file by streaming it. The id is the first 24 hex characters plus `.mp4`, the same shape image ids have.
   - Moves the file to `<videos folder>/<id>` and records the id, size, width, height, length and time. When that id already exists, the same file was uploaded before: delete the new copy and use the old one.
   - Deletes stored videos that nothing points at and that are over a week old, by the rule `pruneUnusedMedia` uses.
   - Answers `{ src: "/media/<id>", width, height, duration, size }`.

Rules:

- **Must:** an upload id and a video id are only ever used in a path after they match their exact pattern (a UUID, and 24 hex characters plus `.mp4`). Never build a path from text that came from the request.
- The videos folder is `videos` beside the database file. Unfinished uploads go in a sub-folder of it, so a finished file never has a half-written neighbour with a similar name.
- "Storage is temporary" is: `VERCEL=1` and no `GEMOIRE_DATA_DIR`. Put that function next to `sqliteDatabasePath`, which already encodes the rule.
- `uploadVideo(file, onProgress)` in the browser: check the type and the size first, then start, then send the parts one after another with `file.slice`, calling `onProgress` after each. Retry a failed part up to three times, and after a 409 carry on from `received`. Then finish.

### Serving

`GET /media/<24 hex>.mp4`, in the route that serves images. Keep the image branch as it is.

- **Must:** a request with a `Range` header gets a 206 with `Content-Range: bytes <start>-<end>/<size>`, where at most `MAX_RANGE_BYTES` are sent even when more were asked for. So `Range: bytes=0-` on a 30 MB file is answered with the first 4 MB. A video player asks again for the rest.
- A suffix range (`bytes=-500`) is the last 500 bytes. A start at or past the end is a 416 with `Content-Range: bytes */<size>`. A header with several ranges, or one that cannot be parsed, is treated as no `Range` header.
- A request with no `Range` header gets a 200 with the whole file as a stream, read from disk piece by piece. Never load a whole video into memory.
- Every answer has `Accept-Ranges: bytes`, `Content-Type: video/mp4`, `X-Content-Type-Options: nosniff` and `Cache-Control: public, max-age=31536000, immutable`.
- An id with no record, or a record with no file, is a 404 with `Cache-Control: no-store`.

Answering a range with fewer bytes than were asked for is allowed by HTTP, and small video servers commonly do it. **I did not test that Chrome, Firefox and Safari play and seek through it.** Check it (see Verify). If a browser does not, stream the whole requested range instead and say so in your report.

### Site videos

- A slot: key, label, where it is shown, upload width and height, fit, recommended seconds, megabytes to aim for, tip. A slot's cover is the site image with the same key. Take the label from that site image slot where you can, so the five tile titles are not written a third time (they are in `video-gallery.tsx` and in `site-images.ts`).
- The setting for a slot is `{ src, width?, height?, duration?, size? }`. The last four are known for an uploaded file.
- `POST /api/admin/site-videos` takes `{ key, src }` or `{ key, remove: true }`. An unknown key is a 400. A `/media/…mp4` address has to be a stored video, or it is a 400 with "That upload was not found. Upload the video again."
- **What a video address may be** (one function, used by the slot route and by the product check):
  - `/media/<24 hex>.mp4`;
  - another path on the site that starts with one `/`, has no `..`, and no character `isAllowedImageSrc` refuses;
  - an address that starts with `https://`.
  - **Must:** refuse an `https://` address on `youtube.com`, `youtu.be`, `vimeo.com`, `instagram.com`, `facebook.com` or `tiktok.com` (and their `www.` and `m.` forms) with: "That is a page, not a video file. Paste the address of the video file itself, or upload the file." Those pages cannot be played by a `<video>` element.
- The screen: read `site-images-screen.tsx` and keep its structure. A "Before you upload" box, then the cards. Per card: a small player (`controls`, `preload="metadata"`, the cover photo as the poster) or "No video yet", the label, where it is shown, the "Upload size" box with the four facts and the tip, the verdict lines, "Upload video" or "Replace video", "Remove video", "Or drop a file on this card", the progress while uploading, "Use a video address instead", and "Cover photo: Site images → <label>" as a link to `/admin/site-images`.
- The "Before you upload" box says: MP4 with H.264; how big a file may be; that a shorter, lighter video starts faster for the visitor; and that an iPhone video usually has to be exported as "Most Compatible" or converted first.
- The sidebar entry needs an icon. `sidebar.tsx` has no video icon. Add one in the style of the others.

### The homepage

- `src/app/page.tsx` passes the five tile videos to `VideoGallery` as a second prop, beside `posters`. `galleryVideos` keeps its ids and titles and loses its `src` fields.
- `CraftsmanshipSection` stays a server component and reads its video the way it reads its photo. The `<video>` element moves into a small client component, because point 7 needs `IntersectionObserver` and `matchMedia`. It has `muted loop playsInline controls preload="none"`, the cover photo as its poster, the existing `showroom-video` class, and no `autoPlay` attribute: the component calls `play()` and `pause()`.
- When that video fails to load, show the cover photo as the section does today, without the "coming soon" text.

### The product video

- `AdminProduct` gains `video?: { src: string; width?: number; height?: number; duration?: number }`. Older records have none. The storefront product (`toStorefrontProduct` in `admin-repository.ts`, and the `Product` type in `src/data/products.ts`) gains `video?: { src: string }`, set only when the address passes the check above.
- **Must:** saving a product checks the video on the server: absent or `null` is fine, anything else needs an address that passes the check, and a `/media/…mp4` address has to be a stored video. Products are saved through `src/app/api/admin/[resource]/route.ts`, in `mutationError`. Read trap 3 before you touch that file.
- The editor: a "Product video (optional)" block at the end of the photo area, before the badges. A small player or "No video", "Upload a video" with the progress, a "Video address" field, "Remove video", the size line, and the verdict after an upload. Uploading does not save the product: the notice says "Save the product to publish it", as the photo upload does.
- The page: add the video to the gallery as described in points 9 to 12. The frame's background behind a video that is not square is the page's own oatmeal colour (`var(--cullen-oatmeal)`), not black. The `<video>` has `controls playsInline muted loop autoPlay preload="metadata"`, the primary photo as its poster, and `aria-label="Video of <product name>"`. The thumbnail button's label is "Play product video".
- The video thumbnail is a button like the others, so the keyboard reaches it the same way.

### Share images

- `uploadImage` gains an optional third argument for the output format. With `"jpeg"`:
  - **Must:** the canvas is filled with white before the photo is drawn. A transparent PNG drawn onto an empty canvas and saved as JPEG comes out black.
  - the output is `image/jpeg` at a quality around 0.88, lowered until it is under the 4 MB limit;
  - the shortcut that stores a small, correctly sized file as it is applies only when that file is already a JPEG.
- The three screens call it with the share size and `"jpeg"`, put the address that comes back into the field, and show the size line. The address field stays, so a pasted address still works.
- In the Collections drawer, add under the field: "Shown on this collection's card here, and when the collection's link is shared."

### The notice on temporary storage

One line of text, one small component, shown at the top of Site images and Site videos and inside the product editor's video block, only when storage is temporary:

> This server does not keep uploaded files. A photo or video uploaded here can disappear without warning, and video files cannot be uploaded at all. Ask your developer to set up permanent storage.

The admin needs to learn whether storage is temporary from the server. A small authenticated route, or a field on the two slot routes, are both fine.

### Housekeeping

- **Must:** add the videos folder to `.gitignore` (`/data/videos/`). Today only the database files in `data/` are ignored, so an uploaded video would show up in `git status` and could be committed.
- The admin's Reset deletes every stored video, its file and every unfinished upload, together with the records that point at them.
- README.md: extend "Site images and uploads" with the videos: where they are set, the format and limits, where the files are, and that they need the same permanent storage.

## Traps

From the existing tests in `tests/domain.test.mjs`. They read source files as text, so wording matters:

1. **"image uploads need an admin session…"** asserts that `src/app/media/[id]/route.ts` contains `isMediaId(id) ? adminRepository.getMedia(id) : undefined`, `"Content-Type": media.mime`, the nosniff header and the immutable cache header. Add the video branch around the image branch. Do not rewrite it.
2. The same test asserts that `admin-repository.ts` contains exactly `DELETE FROM entity_store; DELETE FROM meta_store; DELETE FROM media_store;`. Keep that text and add to Reset after it.
3. The same test asserts that `src/app/api/admin/[resource]/route.ts` matches neither `media` nor `site-images` anywhere in its text. So the product video check in that file must not use the word "media": put the rule in a function in `src/lib/site-videos.ts` and call it, and give it the "is this a stored video" lookup as an argument.
4. The same test asserts that `connected-product-editor.tsx` contains `uploadImage(file, PRODUCT_IMAGE_SIZE)` and has no `readAsDataURL` or `FileReader`. The share image upload is a second call, not a change to that one.
5. **"storefront pages read their pictures from the site image registry"** reads `page.tsx`, `craftsmanship-section.tsx` and `video-gallery.tsx`. It needs three things to stay: the text ``[1, 2, 3, 4, 5].map(number => images[`home.video.${number}`]`` in `page.tsx`; exactly five `{ id: "vg-N"` entries in `video-gallery.tsx`; and `siteImage("home.craftsmanship")` written out in `craftsmanship-section.tsx`, because every site image slot has to be read by a page. Run the tests after each of those files changes.
6. **"all requested admin destinations are implemented as App Router pages"** lists admin pages. Add the new one to it.

From the repo:

7. **Two product types.** `StorefrontProduct` in `admin-repository.ts` and `Product` in `src/data/products.ts`. `product-detail.tsx` uses `Product`.
8. **`product-detail.tsx` spreads the whole product into the bag** (`addItem({ ...product, … })`). The video rides along in the bag's state. That is harmless: do not add code for it.
9. **`image` in `product-detail.tsx` is an index into `gallery`**, and `gallery` is capped at 8 photos. Decide how "the video is chosen" is held, and check the cap still lets the video show when a product has 8 photos.
10. **`needsUnoptimizedImage` in `product-detail.tsx`** treats `/media/` as resizable by `next/image`. A video address also starts with `/media/`. Never pass a video address to `next/image`.
11. **`previewSrc` in `image-upload.ts`** sends site paths through `/_next/image`. Same warning.
12. **`globals.css` styles every `<summary>` as a storefront accordion row.** The Site images card sets the size, padding and weight back. Copy that.
13. **Share picture addresses.** An uploaded share image is `/media/<id>.jpg`, a path without a host. Other sites can only fetch it when the page gives a full address. There is no `metadataBase` in the repo, and `seo.ts` passes the value through as it is. On the live site, the product page I loaded has `<link rel="canonical" href="https://gemoirejewels.example/…">`: `NEXT_PUBLIC_SITE_URL` is not set there. **Do not change how these addresses are built.** On your build, look at `og:image` on a page whose share image is an upload, and report exactly what it is.
14. **Line endings.** `storefront.css`, `globals.css`, `product-detail.tsx`, `admin-repository.ts` and `tests/domain.test.mjs` are CRLF in the working tree. The other files this change touches are LF. `core.autocrlf` is true. Keep each file as it is and do not reformat. A diff of thousands of lines means your editor rewrote the line endings.
15. **The domain tests cannot import a file that uses `@/` path aliases.** That is why `video-info.ts` and `site-videos.ts` have no runtime imports.
16. **Git Bash drops backslashes** in heredocs and in `node -e '…'`, and rewrites arguments that start with `/`. Write files with your file tool.
17. **Other sessions commit in this checkout.** When I wrote this, `product-detail.tsx` had another session's uncommitted change. Check the branch, `HEAD` and `git status` again right before you branch and right before you commit.
18. **The branch `feat/shop-pay` is not merged.** It changes `product-detail.tsx`, `storefront.css`, `admin-repository.ts`, `admin-types.ts`, the generic admin route and the tests. Build on `main`. If it has been merged by the time you start, your baseline numbers differ from mine.
19. **The repo is in a OneDrive folder.** `npm run typecheck` can take several minutes.

From video itself:

20. **A phone video's stored size is not the size the viewer sees.** See the matrix rule above. Without it, an upright phone video is reported as wide and gets a wrong "cropped" warning.
21. **`moov` at the end of the file is normal.** Do not look for it only in the first part.
22. **`autoPlay` without `muted` is blocked** by browsers. The film and the product video are muted. The video-row tile plays with sound because the visitor clicked its play button.
23. **iPhone Safari plays a video inline only with `playsInline`.** Every `<video>` here has it.

## Leave these as they are

- **Site images**: the slot list, the upload sizes, the screen, `POST /api/admin/media` and the `media_store` table. The only changes to existing image code are the JPEG option in `uploadImage`, the video branch in the serving route, and the notice.
- **Product photos, the hover image field and blog covers.** They already upload.
- **Admin → Instagram feed.** No storefront page shows those pictures.
- **Review photos.** A review shows its product's primary photo.
- **The logo and the favicon.** The logo is text and the site has no favicon. Neither is part of this change.
- **The video row's design**: tile size, arrows, the play badge, the "Coming soon" badge, the tile titles.
- **Product cards, the bag, checkout, orders and structured data.**
- **`next.config.ts`.** No new image host, and no Content-Security-Policy.
- **How `og:image` and canonical addresses are built** (trap 13).
- **Where the database lives, and the Vercel deployment.** Permanent storage is a separate piece of work. See the report.
- **The three failing tests** named under "Before you start".
- **`scripts/verify-storefront.mjs`** is stale and is not a gate.

## Before you start

1. Run `git status`, `git branch --show-current` and `git log --oneline -3`. I expect `2b0d942` or a later commit. If a file you need is already modified, stop and say so: that is another session's unfinished work.
2. Create `feat/video-uploads` from the current `HEAD`.
3. Record a baseline with `npm run typecheck` and the domain tests. Filter the output: `node --test tests/domain.test.mjs 2>&1 | grep -aE "^(ℹ|✖)"`. My baseline on `2b0d942`: 64 tests, 61 passing. The 3 failures are "currency choice is searchable…", "header exposes the requested click-to-call number" and "storefront responsive rules cover tablet, mobile, and narrow phones". Don't fix them.
4. Make your test videos (below) before you write code, so you know you can.

### Test videos

This machine has no `ffmpeg`. Keep the videos and the scripts that make them in a folder outside the repo. Two ways to get them:

- install the npm package `ffmpeg-static` in that folder (never in the repo's `package.json`) and use the binary it downloads;
- or record one in headless Chrome with `MediaRecorder` from a canvas. That gives a fragmented MP4, which is one of the cases you need anyway.

You need at least: an upright 1080 × 1920 H.264 file of a few seconds; the same shot as a real phone would store it (sideways, with the rotation set); a wide and a square one; one with `moov` at the end and one with it at the start (`-movflags +faststart`); one of 10 to 12 MB, so it takes several parts; an HEVC one; a `.mov`; a WebM; and a text file renamed to `.mp4`.

## Verify

### Static

`npm run typecheck` is clean. New tests in `tests/domain.test.mjs`, inserted directly after the test "image uploads need an admin session, are stored by content and are served as images only". They build MP4 bytes by hand, the way the test before them builds PNG, JPEG and WebP bytes. They cover at least:

- the reader: an H.264 file's size and length; version 0 and version 1 `mvhd`; a 90° matrix swaps the sides; `moov` found after `mdat`; a 64-bit box size; a duration of 0 is "unknown"; HEVC, a `qt  ` brand, a file with no picture track, a side over the limit and a length over the limit are each refused with their own reason; a cut-off file, a box smaller than its header and a box that runs past the end are refused without throwing;
- the range arithmetic: `bytes=0-`, `bytes=0-1`, a range in the middle, a suffix range, a range longer than the cap, a start past the end, several ranges, and nonsense;
- the limits: `VIDEO_PART_BYTES` and `MAX_RANGE_BYTES` are under 4,400,000;
- the slots: six, with unique keys, each with a size, a length and a weight, and each key is also a site image slot;
- what a video address may be, including each refused host and `javascript:`, `data:`, `http:` and `//host` addresses;
- the verdict: each of the four warnings, and none for a good file;
- the routes, read as text: the session is checked before the body is read in all three upload routes; nothing reads the Content-Type header or a file name to decide what a file is; a part at offset 0 is checked for `ftyp`; the upload is refused on temporary storage; the serving route sends `Accept-Ranges`, a 206 and `Content-Range`; Reset clears videos;
- the storefront, read as text: `video-gallery.tsx` has no address of its own; `craftsmanship-section.tsx` has no `productionVideoSrc` constant; the product page renders a `<video>` only when its thumbnail is chosen;
- share images: the three screens upload with the share size as JPEG, and `uploadImage` fills the canvas before drawing when the output is JPEG;
- a product cannot be saved with a video address that fails the check.

Then check that each new test can fail: break the rule it guards, see that test fail, and undo it. List the breakages and results in your report.

### Server checks

On an isolated production build with a copy of the database (see "An isolated server"), with `curl` or a Node script:

- without a session, all three upload routes and `POST /api/admin/site-videos` answer 401, and nothing is written to disk;
- the 10 to 12 MB file uploads in parts and finishes. The stored file's SHA-256 equals the original's. The answer has the right size, length and pixel size;
- the same file uploaded again gives the same address and one file on disk;
- a part sent twice is stored once. A part with a wrong offset is a 409 with the right `received`;
- a start that declares 60 MB is a 413. An upload that declares 1 MB and then sends more is refused;
- the HEVC file, the `.mov`, the WebM and the renamed text file are each refused with the right message, and none of them leaves a file behind;
- the upright phone file is reported as tall;
- `GET /media/<id>.mp4` with `Range: bytes=0-1` is a 206 with 2 bytes. With `bytes=0-` it is a 206 with exactly `MAX_RANGE_BYTES` bytes and the right `Content-Range`. A start past the end is a 416. With no `Range` header it is a 200 whose body has the original's SHA-256. An id that does not exist is a 404;
- with `VERCEL=1` and no `GEMOIRE_DATA_DIR` in that server's environment, a start is refused with the notice's text, and saving a pasted address still works. That server also needs `GEMOIRE_SESSION_SECRET` (32 or more characters) and `GEMOIRE_ADMIN_PASSWORD`, because `src/lib/auth-config.ts` refuses the demo password when `VERCEL=1`. Its database is then a fresh one in the system temp folder, not your copy;
- setting a slot, reading the homepage's HTML, and removing it again: the address appears and disappears;
- saving a product with a video and without, and with `https://www.youtube.com/watch?v=x` as the address (refused);
- after Reset, the videos folder is empty;
- a product page's HTML before any click contains no `<video` and no `.mp4`.

### Browser checks

In headless Chrome. First confirm that your Chrome plays H.264 at all: a build without the codec fails every check below for a reason that is not your code.

- Site videos: upload a file through the screen, see the progress move, the player appear and the verdict. Check each of the four warnings appears for a file that earns it. Replace, remove, and set by address.
- The homepage video row: a tile with a video plays on click, and **seeking to the middle and to near the end works**. This is the check on the byte-range answers. Do it for a file with `moov` at the end as well.
- The film: no request for the file before the section is on screen. It plays when scrolled to and pauses when scrolled away. With reduced motion emulated, it does not start by itself.
- The product page: the video thumbnail is last. Choosing it plays the video, whole, muted. Choosing a photo removes the `<video>` element. A square, an upright and a wide video each sit in the frame with nothing cropped. With 8 photos and a video, all nine thumbnails can be reached.
- A broken video address on a product: the gallery returns to the first photo and the thumbnail goes away.
- The product editor: upload, the notice, save, reload the editor and the page.
- Share images: upload a transparent PNG to each of the four fields. The stored file is a JPEG of 1200 × 630 or the nearest size that covers it, with a white background, not black.
- At 320, 390, 768, 1024 and 1440px wide: the Site videos screen, the product gallery with a video, and the homepage. No sideways scroll that was not there before.
- No uncaught errors and no `console.error`.
- Take screenshots of the Site videos screen, a card with each warning, the product editor's video block, and the product page with the video chosen, on a desktop and a phone-sized viewport, and look at them.

If you can, also play one uploaded video in Firefox and in Safari on an iPhone. If you cannot, say so in the report.

### An isolated server

1. Look at what is listening: `netstat -ano | grep -E ":(3000|31[0-9][0-9]) .*LISTENING"`. Port 3000 belongs to the user: never stop or restart it, and never start a second `next dev` in the repo folder. Other sessions use ports in the 3100s. Don't stop a server another session started.
2. `git archive HEAD | tar -x -C <temp>/site` (in Git Bash give `tar -C` a POSIX path), then copy your changed files over it.
3. Copy `data/gemoire-admin.db*` into `<temp>/site/data/`. The checks write records and files, so always use a copy.
4. In PowerShell: `New-Item -ItemType Junction -Path <temp>\site\node_modules -Target <repo>\node_modules`.
5. From `<temp>/site`: `npx next build`, check that `.next/BUILD_ID` exists, then `GEMOIRE_DATA_DIR=data npx next start -p <port>`.
6. Sign in with any email and the password `demo123`, which works on a local server only.
7. When you finish, stop that server by PID. Remove the junction with `(Get-Item <temp>\site\node_modules).Delete()` **before** you delete the copy.

The headless Chrome driver the other briefs used is `C:\Users\aashu\AppData\Local\Temp\gemoire-audit\sub\cdp3.mjs`. Wait for network idle before navigating away or closing Chrome: on `next start`, an aborted `/_next/image` request can leave that image hanging until the server restarts.

## Commit

Commit by path, which leaves out whatever else is staged. Add new files first. Three commits are easier to review than one:

1. `feat: upload site videos in the admin and play them on the homepage` (storage, the upload routes, serving, Site videos, the homepage, the notice, `.gitignore`, README);
2. `feat: add an optional video to products`;
3. `feat: upload share images as JPEG from the product, SEO and collection screens`.

Never commit a video file or anything in `data/`. Don't push.

## Report

In your final message give:

- the diff;
- the baseline and final test numbers, and the results of breaking each new test's rule;
- the measured result of each server and browser check, and which browsers you played a video in;
- what `og:image` is on a page whose share image is an upload (trap 13);
- which screenshots you looked at.

List anything you assumed, anything you changed that this brief did not ask for, anything that differed from this brief, and anything you could not verify.

Repeat these so they reach the client. They are written for the client.

**What was built**

- **Admin → Site videos.** The six videos on the homepage (five in the video row, one in Our Craftsmanship) can be uploaded or replaced. Each card shows the size to upload.
- **A video on each product.** Set in the product editor. It appears as the last thumbnail on the product page.
- **Upload buttons for share pictures**, on products, on each page under SEO & Analytics, on the site-wide default, and on collections.

**Sizes to give your photographer or editor**

| What | Size | Length | File |
| --- | --- | --- | --- |
| Homepage video row | 1080 × 1920 px, upright | up to 30 seconds | MP4 (H.264), under 15 MB |
| Our Craftsmanship film | 1920 × 1080 px, wide | up to 60 seconds | MP4 (H.264), under 20 MB. It plays without sound. |
| Product video | 1080 × 1080 px, square | up to 30 seconds | MP4 (H.264), under 15 MB |
| Share picture | 1200 × 630 px, wide | | JPG or PNG |

The sizes for every other picture are on its card under Admin → Site images, on the product editor and on the blog editor.

**Decisions made for you, which you can change**

- **MP4 with H.264 only, up to 50 MB and 3 minutes.** A video straight from an iPhone is often a different format and is refused with a message. Export it as "Most Compatible", or convert it to MP4 first.
- **YouTube, Instagram, Vimeo, Facebook and TikTok links are not accepted.** The site plays video files, not those sites' pages.
- **The Our Craftsmanship film has no sound and starts by itself** when the visitor scrolls to it.
- **The product video is the last thumbnail and starts muted** when the shopper chooses it.
- **A video's cover photo is set under Site images**, on the card with the same name.
- **One video per product.**

**Before you rely on uploads**

1. **Permanent storage.** The live site is on Vercel, where the site's database and uploaded files are temporary. A photo uploaded there can disappear, and a video file cannot be uploaded at all. The admin now says so on those screens. Uploads need a host with a permanent disk, or a hosted database and file storage. That is a separate piece of work.
2. **The site's public address is not set on the live site.** Its pages tell search engines that their address is on `gemoirejewels.example`. Set `NEXT_PUBLIC_SITE_URL` in Vercel to the real address and redeploy. Share pictures that were uploaded also depend on it.
3. **Video uses bandwidth.** Every play downloads the file from your own server. Keep to the sizes above.
4. **The admin's Reset button deletes every uploaded photo and video.**
5. **Backups have to include the `videos` folder**, not only the database file.
