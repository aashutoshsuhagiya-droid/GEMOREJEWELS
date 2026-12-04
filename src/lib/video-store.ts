import "server-only";

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { adminRepository } from "@/lib/admin-repository";
import { usesTemporaryStorage, videoDirectory } from "@/lib/sqlite-storage";
import { TEMPORARY_STORAGE_NOTICE, isVideoId } from "@/lib/site-videos";
import { MAX_VIDEO_BYTES, VIDEO_PART_BYTES, inspectVideo, rangeAnswer, startsLikeMp4 } from "@/lib/video-info";

// Uploaded videos. A file arrives in parts of VIDEO_PART_BYTES (a Vercel function refuses a request body over 4.5 MB),
// is checked from its own bytes (src/lib/video-info.ts), named by its SHA-256 and kept as a file in the videos folder
// beside the database: a 50 MB file inside SQLite would be carried by every backup and write-ahead log. Unfinished
// uploads sit in a sub-folder, so a finished file never has a half-written neighbour.
//
// An upload id and a video id are only ever put in a path after they match their exact pattern.

const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isUploadId = (id: string) => UPLOAD_ID.test(id);
const UPLOAD_LIFETIME_MS = 24 * 60 * 60 * 1000;

const uploadsFolder = () => path.join(videoDirectory(), "uploads");
function uploadPath(id: string) {
  if (!isUploadId(id)) throw new Error("Not an upload id.");
  return path.join(uploadsFolder(), `${id}.part`);
}
function videoPath(id: string) {
  if (!isVideoId(id)) throw new Error("Not a video id.");
  return path.join(videoDirectory(), id);
}

export type Answer = { status: number; body: Record<string, unknown> };
const answer = (status: number, body: Record<string, unknown>): Answer => ({ status, body });
const NOT_FOUND = "That upload was not found. Start the upload again.";

async function discard(id: string) {
  adminRepository.deleteVideoUpload(id);
  await fsp.rm(uploadPath(id), { force: true });
}

// Uploads that were never finished are dropped after a day.
async function dropStaleUploads() {
  for (const id of adminRepository.staleVideoUploads(new Date(Date.now() - UPLOAD_LIFETIME_MS).toISOString())) if (isUploadId(id)) await discard(id);
}

// 1. Start: the size is declared up front, so every part can be checked against it.
export async function startVideoUpload(size: unknown): Promise<Answer> {
  // A multi-part upload cannot work where each part may reach another server instance with its own temp folder.
  if (usesTemporaryStorage()) return answer(503, { error: TEMPORARY_STORAGE_NOTICE });
  if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) return answer(400, { error: "Send the size of the file in bytes." });
  if (size > MAX_VIDEO_BYTES) return answer(413, { error: `That video is over ${MAX_VIDEO_BYTES / 1_000_000} MB. Export a shorter or smaller copy and upload it again.` });
  await dropStaleUploads();
  const id = randomUUID();
  await fsp.mkdir(uploadsFolder(), { recursive: true });
  await fsp.writeFile(uploadPath(id), new Uint8Array());
  adminRepository.startVideoUpload(id, size);
  return answer(200, { uploadId: id, partBytes: VIDEO_PART_BYTES });
}

// 2. A part, at the offset the browser says. A repeat of the last part is answered as if it had just been stored,
// which makes a retry safe. Anything else out of order is a 409 with the bytes received so far.
export async function receiveVideoPart(id: string, offsetText: string | null, bytes: Uint8Array): Promise<Answer> {
  if (usesTemporaryStorage()) return answer(503, { error: TEMPORARY_STORAGE_NOTICE });
  if (!isUploadId(id)) return answer(404, { error: NOT_FOUND });
  const upload = adminRepository.getVideoUpload(id);
  if (!upload) return answer(404, { error: NOT_FOUND });
  if (!offsetText || !/^\d{1,12}$/.test(offsetText)) return answer(400, { error: "The part has no offset." });
  const offset = Number(offsetText);
  if (bytes.byteLength > VIDEO_PART_BYTES) return answer(413, { error: "That part is too large." });
  if (!bytes.byteLength) return answer(400, { error: "The part was empty." });
  if (offset + bytes.byteLength > upload.size) {
    await discard(id);
    return answer(400, { error: "More arrived than the size given at the start. Upload the video again." });
  }
  if (offset === upload.received) {
    // Nothing that is not an MP4 is kept past its first part.
    if (offset === 0 && !startsLikeMp4(bytes)) {
      await discard(id);
      return answer(400, { error: "Upload an MP4 video." });
    }
    // Written at its offset, so a part that was stored before its record was updated is simply written again.
    const handle = await fsp.open(uploadPath(id), "r+");
    try { await handle.write(bytes, 0, bytes.byteLength, offset); } finally { await handle.close(); }
    adminRepository.setVideoUploadReceived(id, offset + bytes.byteLength);
    return answer(200, { received: offset + bytes.byteLength });
  }
  if (offset + bytes.byteLength === upload.received) return answer(200, { received: upload.received });
  return answer(409, { error: "That part does not follow the last one.", received: upload.received });
}

// 3. Finish: check the whole file, name it by its hash and keep it.
export async function finishVideoUpload(id: string): Promise<Answer> {
  if (usesTemporaryStorage()) return answer(503, { error: TEMPORARY_STORAGE_NOTICE });
  if (!isUploadId(id)) return answer(404, { error: NOT_FOUND });
  const upload = adminRepository.getVideoUpload(id);
  if (!upload) return answer(404, { error: NOT_FOUND });
  if (upload.received !== upload.size) return answer(400, { error: `The upload is not complete: ${upload.received} of ${upload.size} bytes arrived.` });

  const file = uploadPath(id);
  const size = (await fsp.stat(file).catch(() => null))?.size;
  if (size !== upload.size) {
    await discard(id);
    return answer(400, { error: "The upload could not be read back. Upload the video again." });
  }

  const handle = await fsp.open(file, "r");
  let check: Awaited<ReturnType<typeof inspectVideo>>;
  try {
    check = await inspectVideo(async (offset, length) => {
      const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - offset)));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
      return buffer.subarray(0, bytesRead);
    }, size);
  } finally {
    await handle.close();
  }
  if (!check.ok) {
    await discard(id);
    return answer(400, { error: check.message });
  }

  // The hash is worked out by streaming the file: a video is never loaded whole into memory.
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer);
  const videoId = `${hash.digest("hex").slice(0, 24)}.mp4`;

  // Stored videos that nothing points at for a week are removed first, so a file uploaded again is kept.
  for (const old of adminRepository.pruneUnusedVideos()) if (isVideoId(old)) await fsp.rm(videoPath(old), { force: true });

  const target = videoPath(videoId);
  const known = adminRepository.getVideo(videoId);
  if (known && fs.existsSync(target)) await fsp.rm(file, { force: true });
  else await fsp.rename(file, target);
  adminRepository.deleteVideoUpload(id);
  adminRepository.saveVideo({ id: videoId, size, width: check.info.width, height: check.info.height, duration: check.info.duration });
  const stored = adminRepository.getVideo(videoId);
  return answer(200, { src: `/media/${videoId}`, width: stored?.width ?? check.info.width, height: stored?.height ?? check.info.height, duration: stored?.duration ?? check.info.duration, size: stored?.size ?? size });
}

// Serves a stored video. A Range request gets a 206 with at most MAX_RANGE_BYTES (a response that is not streamed
// may not be over 4.5 MB on Vercel); the player asks again for the rest. Without a Range header the whole file is
// streamed from disk.
export async function serveVideo(request: Request, id: string): Promise<Response> {
  const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!isVideoId(id) || !adminRepository.getVideo(id)) return notFound();
  const file = videoPath(id);
  const size = (await fsp.stat(file).catch(() => null))?.size;
  if (size === undefined) return notFound();
  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
  };
  const range = rangeAnswer(request.headers.get("range"), size);
  if (range.kind === "unsatisfiable") return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  if (range.kind === "part") {
    const stream = Readable.toWeb(fs.createReadStream(file, { start: range.start, end: range.end })) as ReadableStream<Uint8Array>;
    return new Response(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${size}`, "Content-Length": String(range.end - range.start + 1) } });
  }
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream<Uint8Array>;
  return new Response(stream, { status: 200, headers: { ...headers, "Content-Length": String(size) } });
}
