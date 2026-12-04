import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { allSiteImageSlots } from "@/lib/site-image-store";
import { isAllowedImageSrc, mediaIdFromSrc, resolveSiteImage, type SiteImageOverride, type SiteImageOverrides, type SiteImageSlot } from "@/lib/site-images";

export const dynamic = "force-dynamic";

const ALT_MAX_LENGTH = 200;

// A slot as the admin screen needs it: the definition, what is shown now, and whether that is the admin's own image.
function describe(slot: SiteImageSlot, overrides: SiteImageOverrides) {
  const override = Object.hasOwn(overrides, slot.key) ? overrides[slot.key] : undefined;
  const current = resolveSiteImage(slot, override);
  const custom = current.src !== slot.src;
  return {
    key: slot.key, group: slot.group, label: slot.label, where: slot.where, width: slot.width, height: slot.height, fit: slot.fit, tip: slot.tip,
    defaultSrc: slot.src, src: current.src, custom,
    altEditable: slot.alt !== undefined, alt: slot.alt !== undefined ? current.alt : "", defaultAlt: slot.alt ?? "",
    currentWidth: custom ? override?.width : undefined, currentHeight: custom ? override?.height : undefined,
  };
}

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const overrides = adminRepository.getSiteImageOverrides();
  return NextResponse.json({ slots: allSiteImageSlots().map(slot => describe(slot, overrides)) });
}

// { key, src }    use this image (an uploaded /media/… address, a site path or an https address)
// { key, alt }    change only the alt text
// { key, reset }  back to the default image and alt text
export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { key?: unknown; src?: unknown; alt?: unknown; reset?: unknown } | null;
  const slot = allSiteImageSlots().find(candidate => candidate.key === body?.key);
  if (!body || !slot) return NextResponse.json({ error: "Unknown image slot." }, { status: 400 });

  if (body.reset === true) {
    return NextResponse.json({ slot: describe(slot, adminRepository.setSiteImageOverride(slot.key, null)) });
  }

  const overrides = adminRepository.getSiteImageOverrides();
  const next: SiteImageOverride = { ...(Object.hasOwn(overrides, slot.key) ? overrides[slot.key] : {}) };

  if (body.src !== undefined) {
    const src = typeof body.src === "string" ? body.src.trim() : body.src;
    if (!isAllowedImageSrc(src)) return NextResponse.json({ error: "Use an uploaded image, or an address that starts with https://." }, { status: 400 });
    const mediaId = mediaIdFromSrc(src);
    const media = mediaId ? adminRepository.getMediaInfo(mediaId) : undefined;
    if (src.startsWith("/media/") && !media) return NextResponse.json({ error: "That upload was not found. Upload the image again." }, { status: 400 });
    next.src = src;
    next.width = media?.width;
    next.height = media?.height;
  }

  if (body.alt !== undefined) {
    if (slot.alt === undefined) return NextResponse.json({ error: "This image has no alt text to edit." }, { status: 400 });
    if (typeof body.alt !== "string" || body.alt.length > ALT_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(body.alt)) return NextResponse.json({ error: `Alt text is plain text of up to ${ALT_MAX_LENGTH} characters.` }, { status: 400 });
    const alt = body.alt.trim();
    if (alt && alt !== slot.alt) next.alt = alt; else delete next.alt;
  }

  if (body.src === undefined && body.alt === undefined) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });

  // The default image with the default alt text is the same as no override at all.
  const isDefault = (next.src === undefined || next.src === slot.src) && next.alt === undefined;
  return NextResponse.json({ slot: describe(slot, adminRepository.setSiteImageOverride(slot.key, isDefault ? null : next)) });
}
