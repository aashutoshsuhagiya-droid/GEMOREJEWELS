import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { siteImageSlots } from "@/lib/site-images";
import { siteVideoLabel, siteVideoSlots, storedVideoSrcProblem, videoIdFromSrc, type SiteVideoSettings, type SiteVideoSlot } from "@/lib/site-videos";
import { usesTemporaryStorage } from "@/lib/sqlite-storage";

export const dynamic = "force-dynamic";

// A spot as the admin screen needs it: the definition, its cover photo, and the video it plays now.
function describe(slot: SiteVideoSlot, settings: SiteVideoSettings) {
  const setting = Object.hasOwn(settings, slot.key) ? settings[slot.key] : undefined;
  const cover = adminRepository.getSiteImageOverrides()[slot.key]?.src ?? siteImageSlots.find(image => image.key === slot.key)?.src ?? "";
  return {
    key: slot.key, label: siteVideoLabel(slot, siteImageSlots), coverLabel: siteImageSlots.find(image => image.key === slot.key)?.label ?? "", where: slot.where,
    width: slot.width, height: slot.height, fit: slot.fit, seconds: slot.seconds, megabytes: slot.megabytes, tip: slot.tip, cover,
    src: setting?.src ?? "", uploaded: Boolean(setting && videoIdFromSrc(setting.src)),
    currentWidth: setting?.width, currentHeight: setting?.height, currentDuration: setting?.duration, currentSize: setting?.size,
  };
}

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const settings = adminRepository.getSiteVideoSettings();
  return NextResponse.json({ slots: siteVideoSlots.map(slot => describe(slot, settings)), temporaryStorage: usesTemporaryStorage() });
}

// { key, src }           play this video (an uploaded /media/<id>.mp4 address, a site path or an https address)
// { key, remove: true }  no video in this spot
export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { key?: unknown; src?: unknown; remove?: unknown } | null;
  const slot = siteVideoSlots.find(candidate => candidate.key === body?.key);
  if (!body || !slot) return NextResponse.json({ error: "Unknown video spot." }, { status: 400 });

  if (body.remove === true) return NextResponse.json({ slot: describe(slot, adminRepository.setSiteVideo(slot.key, null)) });

  const src = typeof body.src === "string" ? body.src.trim() : body.src;
  const problem = storedVideoSrcProblem(src, id => Boolean(adminRepository.getVideo(id)));
  if (problem || typeof src !== "string") return NextResponse.json({ error: problem ?? "Nothing to change." }, { status: 400 });
  const id = videoIdFromSrc(src);
  const stored = id ? adminRepository.getVideo(id) : undefined;
  const setting = stored ? { src, width: stored.width, height: stored.height, duration: stored.duration, size: stored.size } : { src };
  return NextResponse.json({ slot: describe(slot, adminRepository.setSiteVideo(slot.key, setting)) });
}
