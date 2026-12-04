import "server-only";

import { cache } from "react";
import { adminRepository } from "@/lib/admin-repository";
import { collectionSubcategories } from "@/data/collection-subcategories";
import { resolveSiteImages, siteImageSlots, subcategorySlots, type ResolvedSiteImage, type SiteImageSlot } from "@/lib/site-images";

// The fixed slots plus one for every tile in src/data/collection-subcategories.ts.
export function allSiteImageSlots(): SiteImageSlot[] {
  return [...siteImageSlots, ...subcategorySlots(collectionSubcategories)];
}

// Every slot's current image: what the admin set, or the default. Read once per page render.
export const getSiteImages = cache((): Record<string, ResolvedSiteImage> => resolveSiteImages(allSiteImageSlots(), adminRepository.getSiteImageOverrides()));

const EMPTY: ResolvedSiteImage = { src: "", alt: "" };

export function siteImage(key: string): ResolvedSiteImage {
  const images = getSiteImages();
  return Object.hasOwn(images, key) ? images[key] : EMPTY;
}
