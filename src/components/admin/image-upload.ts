"use client";

import { MAX_IMAGE_SIDE, MAX_UPLOAD_BYTES } from "@/lib/image-info";
import { uploadDimensions } from "@/lib/site-images";

// Shared by every admin screen that takes an image file (Site images, the product editor, the blog editor).
// Before it is sent, a photo is reduced in the browser to the size its spot needs and written as WebP, so a 12 MB
// camera file becomes a few hundred KB and the server only ever stores what the site can use.

export const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
export type ImageTarget = { width: number; height: number };
export type UploadedImage = { src: string; width: number; height: number; size: number; originalWidth: number; originalHeight: number };

const SOURCE_LIMIT_BYTES = 40_000_000;
// A file that is already the right size and this small is stored as it is, with no second round of compression.
const KEEP_ORIGINAL_BYTES = 700_000;

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      // from-image applies the camera's rotation, so a portrait phone photo is not stored on its side.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch { /* try the <img> path below */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));

// "webp" for pictures shown on the site. "jpeg" for share pictures, which other companies' software draws: every
// link preview reads JPEG.
export type ImageFormat = "webp" | "jpeg";

async function prepare(file: File, target: ImageTarget, format: ImageFormat) {
  if (!IMAGE_ACCEPT.split(",").includes(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  if (file.size > SOURCE_LIMIT_BYTES) throw new Error("That file is over 40 MB. Export a smaller copy and try again.");

  let decoded: Decoded;
  try { decoded = await decode(file); } catch { throw new Error("That image could not be read. Try saving it again as a JPG or PNG."); }

  try {
    const original = { width: decoded.width, height: decoded.height };
    if (!original.width || !original.height) throw new Error("That image could not be read. Try saving it again as a JPG or PNG.");
    let size = uploadDimensions(original.width, original.height, target);
    const longest = Math.max(size.width, size.height);
    if (longest > MAX_IMAGE_SIDE) size = { width: Math.max(1, Math.round(size.width * MAX_IMAGE_SIDE / longest)), height: Math.max(1, Math.round(size.height * MAX_IMAGE_SIDE / longest)) };
    const resized = size.width !== original.width || size.height !== original.height;
    // A file that may be kept as it is: already in the format asked for (any for WebP, a JPEG for JPEG).
    const keepable = format === "webp" || file.type === "image/jpeg";
    if (!resized && keepable && file.size <= KEEP_ORIGINAL_BYTES) return { blob: file as Blob, ...size, original };

    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not resize the image.");
    context.imageSmoothingQuality = "high";
    // JPEG has no transparency: a transparent PNG drawn on an empty canvas would come out black, so it gets white.
    if (format === "jpeg") { context.fillStyle = "#ffffff"; context.fillRect(0, 0, size.width, size.height); }
    context.drawImage(decoded.source, 0, 0, size.width, size.height);

    if (format === "jpeg") {
      let jpeg: Blob | null = null;
      for (const quality of [.88, .8, .7, .6]) {
        jpeg = await toBlob(canvas, "image/jpeg", quality);
        if (!jpeg || jpeg.size <= MAX_UPLOAD_BYTES) break;
      }
      if (!jpeg) throw new Error("This browser could not resize the image.");
      if (!resized && keepable && file.size <= jpeg.size) jpeg = file;
      if (jpeg.size > MAX_UPLOAD_BYTES) throw new Error("That image is still over 4 MB after resizing. Save it as a JPG and try again.");
      return { blob: jpeg, ...size, original };
    }

    let best: Blob | null = null;
    for (const quality of [.9, .82, .72]) {
      const blob = await toBlob(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") break;   // a browser that cannot write WebP hands back a PNG
      best = blob;
      if (blob.size <= MAX_UPLOAD_BYTES) break;
    }
    // Fallback for such a browser: JPEG for a photo, PNG where the source may be transparent.
    if (!best) best = file.type === "image/jpeg" ? await toBlob(canvas, "image/jpeg", .88) : await toBlob(canvas, "image/png");
    if (!best) throw new Error("This browser could not resize the image.");
    // Compressing again must never make a correctly sized file bigger.
    if (!resized && file.size <= best.size) best = file;
    if (best.size > MAX_UPLOAD_BYTES) throw new Error("That image is still over 4 MB after resizing. Save it as a JPG and try again.");
    return { blob: best, ...size, original };
  } finally {
    decoded.close();
  }
}

// Resizes the file for a spot of the given size, stores it and answers with its address on the site. The file's own
// name goes along (Admin → Files shows it). With library, it is stored as a file of Admin → Files, in that folder.
// format: WebP, or JPEG for a share picture (the format every link preview reads).
export async function uploadImage(file: File, target: ImageTarget, library?: { folderId: string | null }, format: ImageFormat = "webp"): Promise<UploadedImage> {
  const prepared = await prepare(file, target, format);
  const headers: Record<string, string> = { "Content-Type": prepared.blob.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name.slice(0, 200)) };
  if (library?.folderId) headers["X-Folder-Id"] = encodeURIComponent(library.folderId);
  const response = await fetch(library ? "/api/admin/files" : "/api/admin/media", { method: "POST", credentials: "same-origin", headers, body: prepared.blob });
  const result = await response.json().catch(() => ({})) as Partial<UploadedImage> & { error?: string };
  if (!response.ok || typeof result.src !== "string") throw new Error(result.error || "The image could not be uploaded.");
  return { src: result.src, width: result.width ?? prepared.width, height: result.height ?? prepared.height, size: result.size ?? prepared.blob.size, originalWidth: prepared.original.width, originalHeight: prepared.original.height };
}

// A small copy for an admin preview, so a page of sixty slots does not download sixty full-size photos.
export function previewSrc(src: string, width = 640) {
  if (src.startsWith("https://images.unsplash.com/")) {
    try {
      const url = new URL(src);
      const height = Number(url.searchParams.get("h")), fullWidth = Number(url.searchParams.get("w"));
      if (height && fullWidth) url.searchParams.set("h", String(Math.round(width * height / fullWidth)));
      url.searchParams.set("w", String(width));
      return url.toString();
    } catch { return src; }
  }
  if (src.startsWith("/") && !src.startsWith("//")) return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
  return src;
}
