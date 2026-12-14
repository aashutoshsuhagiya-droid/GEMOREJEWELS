import "server-only";

import { cache } from "react";
import { adminRepository } from "@/lib/admin-repository";
import { resolveSiteVideos, siteVideoSlots } from "@/lib/site-videos";

// Every video spot's current address ("" for a spot without a video), read once per page render.
export const getSiteVideos = cache((): Record<string, string> => resolveSiteVideos(siteVideoSlots, adminRepository.getSiteVideoSettings()));

export function siteVideo(key: string): string {
  const videos = getSiteVideos();
  return Object.hasOwn(videos, key) ? videos[key] : "";
}
