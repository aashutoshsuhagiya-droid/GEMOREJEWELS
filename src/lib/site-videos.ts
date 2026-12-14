// Every storefront video spot, the product video's size and the share image's size, what a video address may be,
// and what to tell the admin about an uploaded video. Admin → Site videos shows the spots; the homepage reads a spot
// through src/lib/site-video-store.ts. A spot's cover photo is the site image with the same key (src/lib/site-images.ts).
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export type VideoFit = "cover" | "contain";

// What the admin is told to upload for a spot: the size, how the frame shows it, the length and the weight to aim for.
export type VideoTarget = { width: number; height: number; fit: VideoFit; seconds: number; megabytes: number; tip: string };

export type SiteVideoSlot = VideoTarget & {
  key: string;            // also the key of the cover photo under Site images
  label?: string;         // only where it differs from the cover photo's label
  where: string;
};

const ROW_TIP = "A tall video, like a phone reel. Keep the subject in the middle.";
const FILM_TIP = "A wide video. It plays without sound, so it must make sense silent. The top and bottom are cropped a little.";

export const siteVideoSlots: readonly SiteVideoSlot[] = [
  ...[1, 2, 3, 4, 5].map((number): SiteVideoSlot => ({ key: `home.video.${number}`, where: `Video row at the bottom of the homepage, tile ${number}`, width: 1080, height: 1920, fit: "cover", seconds: 30, megabytes: 15, tip: ROW_TIP })),
  { key: "home.craftsmanship", label: "Our Craftsmanship film", where: "Green \"Our Craftsmanship\" section on the homepage", width: 1920, height: 1080, fit: "cover", seconds: 60, megabytes: 20, tip: FILM_TIP },
];

// The label a spot is shown with: its own, or its cover photo's ("Video row · The atelier"). The image slots are
// passed in, so the five tile titles stay written in one place.
export function siteVideoLabel(slot: SiteVideoSlot, imageSlots: ReadonlyArray<{ key: string; label: string }>) {
  return slot.label ?? imageSlots.find(image => image.key === slot.key)?.label ?? slot.key;
}

// Managed on other screens; listed here so the sizes are stated in one place.
export const PRODUCT_VIDEO_SIZE: VideoTarget = { width: 1080, height: 1080, fit: "contain", seconds: 30, megabytes: 15, tip: "A square video fills the frame. Any other shape is shown whole, with space beside or above it." };
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
// Written out: the reduced ratio of 1200 × 630 is 40:21, which tells nobody anything.
export const SHARE_IMAGE_LABEL = "1200 × 630 px (1.91:1, wide)";

const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;

// "1080 × 1920 px (9:16, tall)"
export function videoSizeLabel(width: number, height: number) {
  const divisor = gcd(width, height);
  return `${width} × ${height} px (${width / divisor}:${height / divisor}, ${width === height ? "square" : width > height ? "wide" : "tall"})`;
}

// The four facts a card shows under "Upload size".
export function videoTargetFacts(target: VideoTarget) {
  return { size: videoSizeLabel(target.width, target.height), format: "MP4 (H.264)", length: `up to ${target.seconds} seconds`, weight: `under ${target.megabytes} MB` };
}

// ── What a video address may be ──

const VIDEO_PATH = /^\/media\/([a-f0-9]{24}\.mp4)$/;
export const isVideoId = (id: string) => /^[a-f0-9]{24}\.mp4$/.test(id);
// The id of an uploaded video ("<24 hex>.mp4") when src points at one, otherwise undefined.
export const videoIdFromSrc = (src: string) => VIDEO_PATH.exec(src)?.[1];

// Pages, not video files: a <video> element cannot play them.
const VIDEO_PAGE_HOSTS = ["youtube.com", "youtu.be", "vimeo.com", "instagram.com", "facebook.com", "tiktok.com"];
export const VIDEO_PAGE_MESSAGE = "That is a page, not a video file. Paste the address of the video file itself, or upload the file.";
export const VIDEO_ADDRESS_MESSAGE = "Use an uploaded video, or the address of a video file that starts with https://.";
export const VIDEO_NOT_FOUND_MESSAGE = "That upload was not found. Upload the video again.";

// Null when src may be played: an uploaded video (/media/<24 hex>.mp4), another path on this site, or an https
// address that is not one of the video sites' pages. Otherwise the message for the admin. The characters refused
// are the ones isAllowedImageSrc (src/lib/site-images.ts) refuses.
export function videoSrcProblem(src: unknown): string | null {
  if (typeof src !== "string" || !src || src !== src.trim() || src.length > 2000) return VIDEO_ADDRESS_MESSAGE;
  if (/[\s\\<>"'`\u0000-\u001f\u007f]/.test(src)) return VIDEO_ADDRESS_MESSAGE;
  if (src.startsWith("/")) return src.startsWith("//") || src.includes("..") ? VIDEO_ADDRESS_MESSAGE : null;
  if (!src.startsWith("https://")) return VIDEO_ADDRESS_MESSAGE;
  let host: string;
  try { const url = new URL(src); if (url.protocol !== "https:") return VIDEO_ADDRESS_MESSAGE; host = url.hostname.toLowerCase(); } catch { return VIDEO_ADDRESS_MESSAGE; }
  const bare = host.replace(/^(?:www|m)\./, "");
  return VIDEO_PAGE_HOSTS.includes(bare) ? VIDEO_PAGE_MESSAGE : null;
}

// The same, and an address under /media/ has to be a video that was uploaded. `isStoredVideo` looks an id up.
export function storedVideoSrcProblem(src: unknown, isStoredVideo: (id: string) => boolean): string | null {
  const problem = videoSrcProblem(src);
  if (problem || typeof src !== "string" || !src.startsWith("/media/")) return problem;
  const id = videoIdFromSrc(src);
  return id && isStoredVideo(id) ? null : VIDEO_NOT_FOUND_MESSAGE;
}

// A product's video as it is saved: absent or null, or { src, width?, height?, duration? } with an address that
// passes the check above. Null when it may be saved, otherwise the message. Used where products are saved.
export function productVideoError(video: unknown, isStoredVideo: (id: string) => boolean): string | null {
  if (video === undefined || video === null) return null;
  if (typeof video !== "object" || Array.isArray(video)) return "The product video must be an address.";
  const value = video as Record<string, unknown>;
  for (const key of ["width", "height", "duration"]) {
    if (value[key] !== undefined && value[key] !== null && !(typeof value[key] === "number" && Number.isFinite(value[key]) && (value[key] as number) >= 0)) return "The product video's size and length must be numbers.";
  }
  return storedVideoSrcProblem(value.src, isStoredVideo);
}

// Shown on Site images, Site videos and the product editor's video block where the server's storage is temporary
// (usesTemporaryStorage in src/lib/sqlite-storage.ts). The upload routes answer with it too.
export const TEMPORARY_STORAGE_NOTICE = "This server does not keep uploaded files. A photo or video uploaded here can disappear without warning, and video files cannot be uploaded at all. Ask your developer to set up permanent storage.";

// ── A spot's current video ──

// width, height, duration and size are known for an uploaded file.
export type SiteVideoSetting = { src: string; width?: number; height?: number; duration?: number | null; size?: number };
export type SiteVideoSettings = Record<string, SiteVideoSetting>;

// The address each spot plays, or "" for a spot without a video (or with an address that is no longer allowed).
export function resolveSiteVideos(slots: readonly SiteVideoSlot[], settings: SiteVideoSettings): Record<string, string> {
  return Object.fromEntries(slots.map(slot => {
    const setting = Object.hasOwn(settings, slot.key) ? settings[slot.key] : undefined;
    return [slot.key, setting && !videoSrcProblem(setting.src) ? setting.src : ""];
  }));
}

// ── What to tell the admin about an uploaded video ──

export type VideoFile = { width: number; height: number; duration: number | null; size: number };
export type VideoVerdict = { tone: "ok" | "warn"; facts: string; warnings: string[] };

const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
export const videoLength = (seconds: number) => seconds < 60 ? `${Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${String(Math.round(seconds % 60)).padStart(2, "0")} s`;

// The same thresholds sizeVerdict uses for photos: soft under 60% of the size, cropped when the shape differs by more
// than a quarter in a frame that crops. A video's length is unknown for some recordings, and then not judged.
export function videoVerdict(file: VideoFile, target: VideoTarget): VideoVerdict {
  const facts = [`${file.width} × ${file.height} px`, file.duration === null ? "length unknown" : videoLength(file.duration), megabytes(file.size)].join(", ");
  const warnings: string[] = [];
  if (file.width < target.width * .6 || file.height < target.height * .6) warnings.push("Smaller than recommended, so it may look soft on large screens.");
  const drift = (file.width / file.height) / (target.width / target.height);
  if (target.fit === "cover" && (drift > 1.25 || drift < .8)) warnings.push(`A different shape from the frame, so the ${drift > 1 ? "left and right" : "top and bottom"} will be cropped.`);
  if (file.duration !== null && file.duration > target.seconds) warnings.push(`Longer than the ${target.seconds} seconds recommended here. Visitors rarely watch that long.`);
  if (file.size > target.megabytes * 1_000_000) warnings.push(`Heavier than the ${target.megabytes} MB to aim for, so it takes longer to start.`);
  return { tone: warnings.length ? "warn" : "ok", facts, warnings };
}
