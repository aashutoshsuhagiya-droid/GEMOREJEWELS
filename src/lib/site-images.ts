// Every storefront image that is not a product, blog or review photo, as a list of named slots.
// Admin → Site images shows this list and lets the client replace each one. The storefront reads a slot through
// src/lib/site-image-store.ts, which falls back to the default below until the admin sets another image.
//
// To make another image editable: add a slot here, then read it in the page with siteImage("<key>").
// width and height are the size the admin is told to upload: about twice the largest size the image is shown at,
// so it stays sharp on high-density screens.
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export type SiteImageGroup = "Homepage" | "Diamond shapes" | "Shape filter tiles" | "Collection page tiles" | "Ring size guide" | "Ring styles page" | "Showroom page" | "Welcome offer popup";

export const siteImageGroups: readonly SiteImageGroup[] = ["Homepage", "Diamond shapes", "Shape filter tiles", "Collection page tiles", "Ring size guide", "Ring styles page", "Showroom page", "Welcome offer popup"];

export type SiteImageSlot = {
  key: string;
  group: SiteImageGroup;
  label: string;
  where: string;                 // where on the site it is shown, in the admin's words
  width: number;                 // recommended upload width in px
  height: number;                // recommended upload height in px
  fit: "cover" | "contain";      // cover: the frame crops the edges. contain: the whole image is always shown
  tip?: string;                  // what to watch for when choosing the picture
  src: string;                   // the default. "" where the site has no artwork yet
  alt?: string;                  // default alt text. Left out where the page writes the alt itself or the image is decorative
};

// src is absent when the admin changed only the alt text. width and height are known for uploaded files.
export type SiteImageOverride = { src?: string; alt?: string; width?: number; height?: number };
export type SiteImageOverrides = Record<string, SiteImageOverride>;
export type ResolvedSiteImage = { src: string; alt: string };

const unsplash = (id: string, query: string) => `https://images.unsplash.com/${id}?${query}`;
const RING = "photo-1605100804763-247f67b3557e";
const PEARLS = "photo-1515562141207-7a88fb7ce338";
const RINGS = "photo-1617038220319-276d3cfab638";
const PENDANT = "photo-1599643478518-a784e5dc4c8f";
const SHOWROOM = "photo-1506630448388-4e683c67ddb0";

const CENTRE_TIP = "Keep the piece in the middle: the edges are cropped on some screens.";
const HOME_HERO_TIP = "A wide photo with the subject in the middle or just left of it. On desktop the heading covers the right side, and phones show only the middle strip.";
const PAGE_HERO_TIP = "A wide photo with the subject in the middle. The heading is drawn over the darkened lower part, and phones show only the middle strip.";
const SHAPE_TIP = "A ring cut-out on a pure white background (#FFFFFF), centred, with a little space around it.";
const SHAPE_TILE_TIP = "A square picture of the diamond shape on a transparent or pure white background (#FFFFFF), filling most of the square. It is shown small, so fine detail is lost.";

const homeCategories = [
  { id: "engagement", name: "Engagement Rings", photo: RING },
  { id: "wedding", name: "Wedding Rings", photo: SHOWROOM },
  { id: "earrings", name: "Earrings", photo: RINGS },
  { id: "bracelets", name: "Bracelets", photo: PENDANT },
  { id: "necklaces", name: "Necklaces", photo: PEARLS },
];

const homeVideos = [
  { title: "The engagement ring film", photo: RING },
  { title: "Fine jewellery in motion", photo: PEARLS },
  { title: "Loose diamonds, up close", photo: RINGS },
  { title: "The atelier", photo: PENDANT },
  { title: "In the showroom", photo: SHOWROOM },
];

// Heart has no artwork in the repo, so its slot starts empty.
const shapes = ["Round", "Oval", "Emerald", "Pear", "Cushion", "Marquise", "Radiant", "Princess", "Asscher", "Heart"];

const sizingSteps = [
  { file: "step1-measure.jpg", title: "Measure your finger", alt: "Measure your finger with a paper strip" },
  { file: "step2-wrap.jpg", title: "Mark the overlap", alt: "Mark the overlap point on the paper strip" },
  { file: "step3-ruler.jpg", title: "Measure in millimetres", alt: "Measure the paper strip against a ruler in millimetres" },
  { file: "step4-chart.jpg", title: "Match the chart", alt: "Ring size chart showing circumference and sizes" },
];

const ringStyles = [
  { id: "solitaire", name: "Solitaire", alt: "Classic solitaire engagement ring" },
  { id: "halo", name: "Halo", alt: "Halo engagement ring with center diamond" },
  { id: "three-stone", name: "Three Stone", alt: "Three stone engagement ring" },
  { id: "vintage", name: "Vintage", alt: "Vintage style engagement ring" },
  { id: "pave", name: "Pavé Band", alt: "Pavé band engagement ring" },
  { id: "cluster", name: "Cluster", alt: "Cluster diamond engagement ring" },
  { id: "rose-gold", name: "Rose Gold", alt: "Rose gold engagement ring" },
  { id: "oval", name: "Oval Cut", alt: "Oval cut diamond engagement ring" },
  { id: "heart", name: "Heart Shape", alt: "Heart shape diamond engagement ring" },
];

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export const shapeImageKey = (shape: string) => `shape.${slug(shape)}`;
// The small picture on a shape's button in the shape filter row. Not the ring photo above.
export const shapeTileImageKey = (shape: string) => `shape-tile.${slug(shape)}`;

export const siteImageSlots: readonly SiteImageSlot[] = [
  // ── Homepage, in page order ──
  { key: "home.hero", group: "Homepage", label: "Hero banner", where: "The large banner at the top of the homepage", width: 2400, height: 1200, fit: "cover", tip: HOME_HERO_TIP, src: unsplash(RING, "auto=format&fit=crop&w=2200&q=90"), alt: "Diamond engagement ring presented in a refined campaign setting" },
  ...homeCategories.map((category): SiteImageSlot => ({ key: `home.category.${category.id}`, group: "Homepage", label: `Shop by Category · ${category.name}`, where: "Shop by Category row on the homepage", width: 800, height: 800, fit: "cover", tip: CENTRE_TIP, src: unsplash(category.photo, "auto=format&fit=crop&w=700&h=700&q=85") })),
  { key: "home.ready.1", group: "Homepage", label: "Ready-to-ship · photo 1", where: "\"Shipped this week\" section on the homepage, the left photo underneath", width: 900, height: 600, fit: "cover", tip: CENTRE_TIP, src: unsplash(SHOWROOM, "auto=format&fit=crop&w=800&q=80"), alt: "Placeholder showroom photography" },
  { key: "home.ready.2", group: "Homepage", label: "Ready-to-ship · photo 2", where: "\"Shipped this week\" section on the homepage, the right photo on top", width: 900, height: 600, fit: "cover", tip: CENTRE_TIP, src: unsplash(PEARLS, "auto=format&fit=crop&w=800&q=80"), alt: "Placeholder jewellery photography" },
  { key: "home.craftsmanship", group: "Homepage", label: "Our Craftsmanship photo", where: "Green \"Our Craftsmanship\" section on the homepage", width: 1600, height: 800, fit: "cover", tip: CENTRE_TIP, src: unsplash(RING, "auto=format&fit=crop&w=1300&q=85"), alt: "Hand-crafted diamond engagement ring in the Gemoire atelier" },
  { key: "home.story.1", group: "Homepage", label: "Who we are · photo 1", where: "\"Who we are\" section on the homepage, the left photo", width: 800, height: 800, fit: "cover", tip: CENTRE_TIP, src: unsplash(RING, "auto=format&fit=crop&w=800&q=80") },
  { key: "home.story.2", group: "Homepage", label: "Who we are · photo 2", where: "\"Who we are\" section on the homepage, the right photo", width: 800, height: 800, fit: "cover", tip: CENTRE_TIP, src: unsplash(RINGS, "auto=format&fit=crop&w=800&q=80") },
  { key: "home.collection.best-sellers", group: "Homepage", label: "Collections to know · Best Sellers", where: "\"The collections to know\" section on the homepage", width: 1500, height: 2000, fit: "cover", tip: CENTRE_TIP, src: unsplash(RING, "auto=format&crop=entropy&fit=crop&w=900&h=1200&q=85") },
  { key: "home.collection.gemstone", group: "Homepage", label: "Collections to know · Gemstone Jewelry", where: "\"The collections to know\" section on the homepage", width: 1500, height: 2000, fit: "cover", tip: CENTRE_TIP, src: unsplash(PEARLS, "auto=format&crop=entropy&fit=crop&w=1000&h=1300&q=85") },
  { key: "home.collection.lab-diamonds", group: "Homepage", label: "Collections to know · Lab Grown Diamonds", where: "\"The collections to know\" section on the homepage", width: 1500, height: 2000, fit: "cover", tip: CENTRE_TIP, src: unsplash(RINGS, "auto=format&crop=entropy&fit=crop&w=800&h=1067&q=85") },
  { key: "home.gift.her", group: "Homepage", label: "Gifting Special · Gift for Her", where: "\"Gifting Special\" section on the homepage, the left tile", width: 1500, height: 2000, fit: "cover", tip: "Keep the piece in the middle. The label is drawn over the bottom of the photo.", src: unsplash(PEARLS, "auto=format&fit=crop&w=1200&q=85"), alt: "Delicate lab-grown diamond jewellery for her" },
  { key: "home.gift.him", group: "Homepage", label: "Gifting Special · Gift for Him", where: "\"Gifting Special\" section on the homepage, the right tile", width: 1500, height: 2000, fit: "cover", tip: "Keep the piece in the middle. The label is drawn over the bottom of the photo.", src: unsplash(RING, "auto=format&fit=crop&w=1200&q=85"), alt: "A considered diamond ring for him" },
  ...homeVideos.map((video, index): SiteImageSlot => ({ key: `home.video.${index + 1}`, group: "Homepage", label: `Video row · ${video.title}`, where: `Video row at the bottom of the homepage, tile ${index + 1}`, width: 720, height: 1280, fit: "cover", tip: "A tall photo (9:16, like a phone video). It is the cover shown before the video plays.", src: unsplash(video.photo, "auto=format&fit=crop&crop=faces&h=960&w=540&q=80") })),

  // ── Diamond shapes: one ring photo per shape ──
  ...shapes.map((shape): SiteImageSlot => ({ key: shapeImageKey(shape), group: "Diamond shapes", label: `${shape} ring`, where: shape === "Heart" ? "\"Find Your Diamond Shape\" on the homepage (until you upload it, hovering Heart keeps the last ring showing), and the shape row at the top of the Engagement Rings collection page" : "\"Find Your Diamond Shape\" on the homepage, and the shape row on the Engagement Rings collection page", width: 800, height: 600, fit: "contain", tip: SHAPE_TIP, src: shape === "Heart" ? "" : `/images/shapes/${slug(shape)}.png` })),

  // ── Shape filter tiles: the row of shape buttons on collection pages that have no picture strip. Every slot starts
  // empty, and a button without a picture keeps its drawn line icon (ShapeIcon). ──
  ...shapes.map((shape): SiteImageSlot => ({ key: shapeTileImageKey(shape), group: "Shape filter tiles", label: `${shape} tile`, where: "The row of shape buttons at the top of collection pages such as Fine Jewellery, Sale, Best Sellers and Gifts. Until you upload a picture, the button shows its line icon.", width: 400, height: 400, fit: "contain", tip: SHAPE_TILE_TIP, src: "" })),

  // ── Ring size guide (/ring-sizing) ──
  { key: "ring-sizing.hero", group: "Ring size guide", label: "Hero banner", where: "The banner at the top of the ring size guide", width: 2400, height: 1000, fit: "cover", tip: PAGE_HERO_TIP, src: "/images/ring-sizing/step4-chart.jpg", alt: "Ring size chart — find your perfect fit" },
  ...sizingSteps.map((step, index): SiteImageSlot => ({ key: `ring-sizing.step${index + 1}`, group: "Ring size guide", label: `Step ${index + 1} · ${step.title}`, where: `"How to measure" on the ring size guide, step ${index + 1}`, width: 1200, height: 1500, fit: "cover", tip: CENTRE_TIP, src: `/images/ring-sizing/${step.file}`, alt: step.alt })),
  { key: "ring-sizing.cta", group: "Ring size guide", label: "\"Still unsure?\" photo", where: "The band above the footer on the ring size guide", width: 1000, height: 1250, fit: "cover", tip: CENTRE_TIP, src: "/images/ring-sizing/step5-hands.jpg", alt: "Finding the perfect ring fit" },

  // ── Ring styles page (/ring-styles). The repo has no artwork for it yet, so every slot starts empty. ──
  { key: "ring-styles.hero", group: "Ring styles page", label: "Hero banner", where: "The banner at the top of the ring styles page", width: 2400, height: 1000, fit: "cover", tip: PAGE_HERO_TIP, src: "", alt: "Engagement ring styles" },
  ...ringStyles.map((style): SiteImageSlot => ({ key: `ring-styles.${style.id}`, group: "Ring styles page", label: `Style · ${style.name}`, where: "Style cards on the ring styles page", width: 1200, height: 1600, fit: "cover", tip: CENTRE_TIP, src: "", alt: style.alt })),

  // ── Showroom page (/showroom) ──
  { key: "showroom.main", group: "Showroom page", label: "Showroom photo", where: "Beside the appointment form on the showroom page", width: 1600, height: 900, fit: "cover", tip: CENTRE_TIP, src: unsplash(SHOWROOM, "auto=format&fit=crop&w=1200&q=85"), alt: "Placeholder GEMOIREJEWELSLLP showroom interior" },

  // ── Welcome offer popup (Admin → Welcome offer). The picture is decorative, so it has no alt text. ──
  { key: "welcome.picture", group: "Welcome offer popup", label: "Popup picture", where: "The left half of the welcome offer popup on desktop and tablet. Not shown on phones.", width: 1000, height: 1200, fit: "cover", tip: CENTRE_TIP, src: unsplash(RINGS, "auto=format&fit=crop&w=1000&h=1200&q=85") },
];

// ── Collection page tiles ──
// The tiles themselves (names and links) live in src/data/collection-subcategories.ts. Each tile's image there is the
// slot's default. The Engagement Rings row shows one ring per diamond shape, so its tiles use the shape slots above.

type SubcategoryGroups = Record<string, { heading: string; imageFit: "contain" | "cover"; items: ReadonlyArray<{ name: string; image?: string }> }>;

const collectionTitles: Record<string, string> = { engagement: "Engagement Rings", wedding: "Wedding Rings", earrings: "Earrings", necklaces: "Necklaces", bracelets: "Bracelets" };
const titleFor = (collection: string) => collectionTitles[collection] ?? collection.replace(/(^|-)([a-z])/g, (_, dash: string, letter: string) => `${dash ? " " : ""}${letter.toUpperCase()}`);

export const subcategoryImageKey = (collection: string, name: string) => collection === "engagement" ? shapeImageKey(name) : `subcat.${collection}.${slug(name)}`;

export function subcategorySlots(groups: SubcategoryGroups): SiteImageSlot[] {
  const fixed = new Set(siteImageSlots.map(slot => slot.key));
  const slots: SiteImageSlot[] = [];
  for (const [collection, group] of Object.entries(groups)) {
    for (const item of group.items) {
      const key = subcategoryImageKey(collection, item.name);
      if (fixed.has(key) || slots.some(slot => slot.key === key)) continue;
      slots.push({ key, group: "Collection page tiles", label: `${titleFor(collection)} · ${item.name}`, where: `"${group.heading}" row at the top of the ${titleFor(collection)} collection page`, width: 600, height: 600, fit: group.imageFit, tip: group.imageFit === "contain" ? SHAPE_TIP : CENTRE_TIP, src: item.image ?? "" });
    }
  }
  return slots;
}

// ── Images managed on other admin screens. Listed here so the sizes are stated in one place. ──
export const PRODUCT_IMAGE_SIZE = { width: 1600, height: 1600 } as const;
export const BLOG_COVER_SIZE = { width: 1600, height: 900 } as const;
// A collection's image is its share preview (Open Graph), so it has the shape link previews are drawn in.
export const COLLECTION_IMAGE_SIZE = { width: 1200, height: 630 } as const;

// ── What an image address may be ──

const MEDIA_PATH = /^\/media\/([a-f0-9]{24}\.(?:webp|jpg|png))$/;

// The id of an uploaded file ("<24 hex>.<ext>") when src points at one, otherwise undefined.
export function mediaIdFromSrc(src: string) {
  return MEDIA_PATH.exec(src)?.[1];
}

export const isMediaId = (id: string) => MEDIA_PATH.test(`/media/${id}`);

// A site path ("/images/x.jpg", "/media/<id>") or an https address. Anything else (data:, javascript:, http:,
// a protocol-relative //host) is refused, so a slot can never hold something a browser would run or embed inline.
export function isAllowedImageSrc(src: unknown): src is string {
  if (typeof src !== "string" || !src || src !== src.trim() || src.length > 2000) return false;
  if (/[\s\\<>"'`\u0000-\u001f\u007f]/.test(src)) return false;
  if (src.startsWith("/")) return !src.startsWith("//") && !src.includes("..");
  if (!src.startsWith("https://")) return false;
  try { return new URL(src).protocol === "https:"; } catch { return false; }
}

// next/image throws for a remote host that is not in images.remotePatterns (next.config.ts). Site paths and the two
// allowed hosts are resized by Next. An image on any other host is served as it is.
const RESIZED_HOSTS = ["https://images.unsplash.com/", "https://cdn.builder.io/"];
export function imageNeedsUnoptimized(src: string) {
  if (src.startsWith("/") && !src.startsWith("//")) return false;
  return !RESIZED_HOSTS.some(host => src.startsWith(host));
}

export function resolveSiteImage(slot: SiteImageSlot, override: SiteImageOverride | undefined): ResolvedSiteImage {
  const src = override && isAllowedImageSrc(override.src) ? override.src : slot.src;
  const alt = typeof override?.alt === "string" && slot.alt !== undefined ? override.alt.trim() : "";
  return { src, alt: alt || slot.alt || "" };
}

export function resolveSiteImages(slots: readonly SiteImageSlot[], overrides: SiteImageOverrides): Record<string, ResolvedSiteImage> {
  return Object.fromEntries(slots.map(slot => [slot.key, resolveSiteImage(slot, Object.hasOwn(overrides, slot.key) ? overrides[slot.key] : undefined)]));
}

// ── Sizes ──

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;

// "2400 × 1200 px (2:1, wide)"
export function sizeLabel(width: number, height: number) {
  const divisor = gcd(width, height);
  const orientation = width === height ? "square" : width > height ? "wide" : "tall";
  return `${width} × ${height} px (${width / divisor}:${height / divisor}, ${orientation})`;
}

// The size an upload is reduced to before it is stored: the smallest size that still covers the recommended box, so
// nothing is cropped and no pixel the site could use is thrown away. An image that is already small is left alone.
export function uploadDimensions(width: number, height: number, target: { width: number; height: number }) {
  const scale = Math.max(target.width / width, target.height / height);
  if (!(scale < 1)) return { width, height };
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export type SizeVerdict = { tone: "ok" | "warn"; message: string };

// What to tell the admin about a picture of this size in this slot.
export function sizeVerdict(width: number, height: number, slot: Pick<SiteImageSlot, "width" | "height" | "fit">): SizeVerdict {
  const actual = `${width} × ${height} px`;
  if (width < slot.width * .6 || height < slot.height * .6) return { tone: "warn", message: `${actual}: smaller than recommended, so it may look soft on large screens.` };
  const drift = (width / height) / (slot.width / slot.height);
  if (slot.fit === "cover" && (drift > 1.25 || drift < .8)) return { tone: "warn", message: `${actual}: a different shape from the frame, so the ${drift > 1 ? "left and right" : "top and bottom"} will be cropped.` };
  return { tone: "ok", message: `${actual}: good for this spot.` };
}
