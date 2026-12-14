"use client";

import { MAX_VIDEO_BYTES, VIDEO_PART_BYTES, VIDEO_REFUSALS } from "@/lib/video-info";

// Shared by every admin screen that takes a video file (Site videos, the product editor). A video cannot be resized in
// the browser the way a photo is, so the file is sent as it is, in parts of 2 MB (a Vercel function refuses a request
// body over 4.5 MB), and checked on the server from its own bytes.

export const VIDEO_ACCEPT = "video/mp4,.mp4,.m4v";
export type UploadedVideo = { src: string; width: number; height: number; duration: number | null; size: number };

async function json(response: Response) {
  return await response.json().catch(() => ({})) as Record<string, unknown>;
}

// A first check in the browser, so an obvious mistake is caught before anything is sent. The server decides.
function precheck(file: File) {
  const name = file.name.toLowerCase();
  if (file.type === "video/quicktime" || name.endsWith(".mov")) throw new Error(VIDEO_REFUSALS.quicktime);
  if (file.type && file.type !== "video/mp4" && !name.endsWith(".mp4") && !name.endsWith(".m4v")) throw new Error(VIDEO_REFUSALS["not-mp4"]);
  if (!file.size) throw new Error("That file is empty.");
  if (file.size > MAX_VIDEO_BYTES) throw new Error(`That video is over ${MAX_VIDEO_BYTES / 1_000_000} MB. Export a shorter or smaller copy and upload it again.`);
}

// Uploads the file and answers with its address and what it is. onProgress gets a number from 0 to 1 after each part.
export async function uploadVideo(file: File, onProgress: (done: number) => void = () => undefined): Promise<UploadedVideo> {
  precheck(file);
  const start = await fetch("/api/admin/video-uploads", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size: file.size }) });
  const started = await json(start);
  if (!start.ok || typeof started.uploadId !== "string") throw new Error(typeof started.error === "string" ? started.error : "The upload could not start.");
  const uploadId = started.uploadId;
  const partBytes = typeof started.partBytes === "number" && started.partBytes > 0 ? Math.min(started.partBytes, VIDEO_PART_BYTES) : VIDEO_PART_BYTES;

  onProgress(0);
  let offset = 0;
  let failures = 0;
  while (offset < file.size) {
    const part = file.slice(offset, Math.min(offset + partBytes, file.size));
    let response: Response | null = null;
    try {
      response = await fetch(`/api/admin/video-uploads/${uploadId}?offset=${offset}`, { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body: part });
    } catch {
      response = null;
    }
    const result = response ? await json(response) : {};
    if (response?.ok && typeof result.received === "number") {
      offset = result.received;
      failures = 0;
      onProgress(offset / file.size);
      continue;
    }
    // Out of step with the server: carry on from what it has.
    if (response?.status === 409 && typeof result.received === "number") {
      failures += result.received === offset ? 1 : 0;
      if (failures > 3) throw new Error("The upload got out of step with the server. Try again.");
      offset = result.received;
      continue;
    }
    // A refusal (not an MP4, too much data) ends the upload; a dropped request is tried again, three times at most.
    if (response && response.status >= 400 && response.status < 500) throw new Error(typeof result.error === "string" ? result.error : "The upload was refused.");
    failures += 1;
    if (failures > 3) throw new Error("The connection dropped during the upload. Try again.");
  }

  const finish = await fetch(`/api/admin/video-uploads/${uploadId}/complete`, { method: "POST", credentials: "same-origin" });
  const done = await json(finish);
  if (!finish.ok || typeof done.src !== "string") throw new Error(typeof done.error === "string" ? done.error : "The video could not be stored.");
  onProgress(1);
  return { src: done.src, width: Number(done.width), height: Number(done.height), duration: typeof done.duration === "number" ? done.duration : null, size: Number(done.size) };
}
