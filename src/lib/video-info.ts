// Reads what an uploaded video really is from its bytes: an MP4 whose picture is H.264, its pixel size as the viewer
// sees it and its length. The upload routes trust this, not the Content-Type header or the file name. Also the limits,
// and the byte-range arithmetic the serving route uses.
//
// An MP4 is a sequence of boxes: a 4-byte big-endian size and a 4-byte type, then the content. A size of 1 means the
// real size is in the next 8 bytes, a size of 0 that the box runs to the end of its parent. Boxes can hold boxes.
// The description (moov) may come before or after the video data (mdat). The walker finds it by reading box headers
// only, so the video data is never read. Every size it reads is checked before it is used.
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export const MAX_VIDEO_BYTES = 50_000_000;   // about a minute of 1080p video at a good bitrate
export const VIDEO_PART_BYTES = 2_000_000;   // one upload request, well under the 4.5 MB request limit of a Vercel function
export const MAX_RANGE_BYTES = 4_000_000;    // one answer to a byte-range request, under the 4.5 MB response limit
export const MAX_VIDEO_SECONDS = 180;
export const MAX_VIDEO_SIDE = 4096;
export const MIN_VIDEO_SIDE = 16;
const MAX_MOOV_BYTES = 8_000_000;
const MAX_TOP_LEVEL_BOXES = 1_000;
const MAX_CHILD_BOXES = 4_000;

export type VideoInfo = { codec: string; width: number; height: number; duration: number | null };
export type VideoRefusal = "not-mp4" | "quicktime" | "hevc" | "other-codec" | "no-picture" | "size" | "too-long" | "unreadable";
export type VideoCheck = { ok: true; info: VideoInfo } | { ok: false; reason: VideoRefusal; message: string };

const EXPORT = "Export it as an MP4 with H.264 and upload it again.";
export const VIDEO_REFUSALS: Record<VideoRefusal, string> = {
  "not-mp4": "Upload an MP4 video.",
  quicktime: `This is a QuickTime file. ${EXPORT}`,
  hevc: `This video is HEVC (H.265), which many browsers cannot play. ${EXPORT}`,
  "other-codec": `This video is not H.264, the format every browser plays. ${EXPORT}`,
  "no-picture": "This file has no picture, only sound. Upload an MP4 video.",
  size: `Each side of the picture has to be between ${MIN_VIDEO_SIDE} and ${MAX_VIDEO_SIDE} pixels. Export it at 1080p and upload it again.`,
  "too-long": `This video is longer than ${MAX_VIDEO_SECONDS / 60} minutes. Shorten it and upload it again.`,
  unreadable: `This video could not be read. ${EXPORT}`,
};
const refuse = (reason: VideoRefusal): VideoCheck => ({ ok: false, reason, message: VIDEO_REFUSALS[reason] });

class Unreadable extends Error {}

const ascii = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
const u16 = (bytes: Uint8Array, at: number) => (bytes[at] << 8) | bytes[at + 1];
const u32 = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
const i32 = (bytes: Uint8Array, at: number) => (bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3];
const u64 = (bytes: Uint8Array, at: number) => u32(bytes, at) * 2 ** 32 + u32(bytes, at + 4);

export type BoxHeader = { type: string; start: number; headerSize: number; end: number };

// The header of the box at `offset`, where the bytes run from 0 to `limit` (its parent's end, or the file's size).
// `bytes` holds at least the header; `base` is the position of bytes[0] in the same coordinates.
// Null when there is no room for a header. Throws Unreadable for a size that cannot be right.
export function boxHeader(bytes: Uint8Array, offset: number, limit: number, base = 0): BoxHeader | null {
  if (offset + 8 > limit) return null;
  const at = offset - base;
  if (at < 0 || at + 8 > bytes.length) throw new Unreadable();
  let size = u32(bytes, at);
  const type = ascii(bytes, at + 4);
  let headerSize = 8;
  if (size === 1) {
    if (offset + 16 > limit || at + 16 > bytes.length) throw new Unreadable();
    size = u64(bytes, at + 8);
    headerSize = 16;
  } else if (size === 0) {
    size = limit - offset;
  }
  if (!Number.isSafeInteger(size) || size < headerSize || offset + size > limit) throw new Unreadable();
  return { type, start: offset, headerSize, end: offset + size };
}

// The child boxes of [start, end) within bytes that hold all of it.
function children(bytes: Uint8Array, start: number, end: number): BoxHeader[] {
  const found: BoxHeader[] = [];
  for (let offset = start; offset < end;) {
    const header = boxHeader(bytes, offset, end);
    if (!header) break;
    found.push(header);
    if (found.length > MAX_CHILD_BOXES) throw new Unreadable();
    offset = header.end;
  }
  return found;
}

// The first box of each type along a path, under the box `parent`.
function find(bytes: Uint8Array, parent: BoxHeader, path: string[]): BoxHeader | undefined {
  let current: BoxHeader | undefined = parent;
  for (const type of path) {
    if (!current) return undefined;
    current = children(bytes, current.start + current.headerSize, current.end).find(box => box.type === type);
  }
  return current;
}

const content = (box: BoxHeader) => box.start + box.headerSize;
const need = (bytes: Uint8Array, box: BoxHeader, length: number) => { if (content(box) + length > box.end || content(box) + length > bytes.length) throw new Unreadable(); };

// The picture track's codec, size and the length, from the bytes of a whole moov box (header included).
export function readMoov(bytes: Uint8Array): Omit<VideoInfo, "codec"> & { codec: string | null } {
  const moov = boxHeader(bytes, 0, bytes.length);
  if (!moov || moov.type !== "moov") throw new Unreadable();

  // Length: mvhd's duration over its timescale. Version 1 has 64-bit times. A fragmented file says 0: unknown.
  let duration: number | null = null;
  const mvhd = find(bytes, moov, ["mvhd"]);
  if (mvhd) {
    const at = content(mvhd);
    const version = bytes[at];
    need(bytes, mvhd, version === 1 ? 32 : 20);
    const timescale = version === 1 ? u32(bytes, at + 20) : u32(bytes, at + 12);
    const units = version === 1 ? u64(bytes, at + 24) : u32(bytes, at + 16);
    const unknown = version === 1 ? units >= 2 ** 53 : units === 0xffffffff;
    if (timescale > 0 && units > 0 && !unknown) duration = units / timescale;
  }

  for (const trak of children(bytes, content(moov), moov.end).filter(box => box.type === "trak")) {
    const hdlr = find(bytes, trak, ["mdia", "hdlr"]);
    if (!hdlr) continue;
    need(bytes, hdlr, 12);
    if (ascii(bytes, content(hdlr) + 8) !== "vide") continue;

    const stsd = find(bytes, trak, ["mdia", "minf", "stbl", "stsd"]);
    let codec: string | null = null;
    let entryWidth = 0, entryHeight = 0;
    if (stsd) {
      need(bytes, stsd, 16);
      const entry = boxHeader(bytes, content(stsd) + 8, stsd.end);
      if (entry) {
        codec = entry.type;
        // A visual sample entry: 6 reserved, data reference index, 16 bytes of other fields, then width and height.
        if (entry.end - content(entry) >= 28 && content(entry) + 28 <= bytes.length) { entryWidth = u16(bytes, content(entry) + 24); entryHeight = u16(bytes, content(entry) + 26); }
      }
    }

    // tkhd: the size the track is shown at (16.16 fixed point) and its matrix. An upright phone video is stored on
    // its side with a matrix that turns it by 90° or 270°: then the viewer sees width and height swapped.
    let width = entryWidth, height = entryHeight, turned = false;
    const tkhd = find(bytes, trak, ["tkhd"]);
    if (tkhd) {
      const version = bytes[content(tkhd)];
      const matrixAt = content(tkhd) + (version === 1 ? 52 : 40);
      need(bytes, tkhd, (version === 1 ? 52 : 40) + 44);
      const [a, b, c, d] = [i32(bytes, matrixAt), i32(bytes, matrixAt + 4), i32(bytes, matrixAt + 12), i32(bytes, matrixAt + 16)];
      turned = a === 0 && d === 0 && b !== 0 && c !== 0;
      const shownWidth = u32(bytes, matrixAt + 36) / 65536, shownHeight = u32(bytes, matrixAt + 40) / 65536;
      if (shownWidth >= 1 && shownHeight >= 1) { width = Math.round(shownWidth); height = Math.round(shownHeight); }
    }
    if (turned) [width, height] = [height, width];
    return { codec, width, height, duration };
  }
  return { codec: null, width: 0, height: 0, duration };
}

// The verdict on what the description says.
export function checkVideo(info: { codec: string | null; width: number; height: number; duration: number | null }): VideoCheck {
  if (!info.codec) return refuse("no-picture");
  if (info.codec === "hvc1" || info.codec === "hev1") return refuse("hevc");
  if (info.codec !== "avc1" && info.codec !== "avc3") return refuse("other-codec");
  if ([info.width, info.height].some(side => !Number.isFinite(side) || side < MIN_VIDEO_SIDE || side > MAX_VIDEO_SIDE)) return refuse("size");
  if (info.duration !== null && info.duration > MAX_VIDEO_SECONDS) return refuse("too-long");
  return { ok: true, info: { codec: info.codec, width: info.width, height: info.height, duration: info.duration } };
}

// True when the bytes start with an ftyp box: the least a file must have to be kept past its first part.
export function startsLikeMp4(bytes: Uint8Array) {
  return bytes.length >= 12 && ascii(bytes, 4) === "ftyp" && u32(bytes, 0) >= 12;
}

// Reads a whole file through `read(offset, length)`, which answers with the bytes there (fewer at the end of the
// file). Only box headers, ftyp and moov are read.
export async function inspectVideo(read: (offset: number, length: number) => Promise<Uint8Array> | Uint8Array, size: number): Promise<VideoCheck> {
  try {
    const first = await read(0, 16);
    if (first.length < 12 || ascii(first, 4) !== "ftyp") return refuse("not-mp4");
    const ftyp = boxHeader(first, 0, size);
    if (!ftyp) return refuse("not-mp4");
    if (ascii(first, 8) === "qt  ") return refuse("quicktime");

    let offset = ftyp.end;
    for (let count = 0; offset < size; count += 1) {
      if (count > MAX_TOP_LEVEL_BOXES) return refuse("unreadable");
      const header = boxHeader(await read(offset, 16), offset, size, offset);
      if (!header) break;
      if (header.type === "moov") {
        const length = header.end - header.start;
        if (length > MAX_MOOV_BYTES) return refuse("unreadable");
        const bytes = await read(offset, length);
        if (bytes.length !== length) return refuse("unreadable");
        return checkVideo(readMoov(bytes));
      }
      offset = header.end;
    }
    return refuse("unreadable");
  } catch (error) {
    if (error instanceof Unreadable || error instanceof RangeError) return refuse("unreadable");
    throw error;
  }
}

// The same for bytes held in memory.
export const inspectVideoBytes = (bytes: Uint8Array) => inspectVideo((offset, length) => bytes.subarray(offset, offset + length), bytes.length);

// ── Serving by byte range ──

export type RangeAnswer = { kind: "whole" } | { kind: "part"; start: number; end: number } | { kind: "unsatisfiable" };

// What to send for a Range header on a file of `size` bytes. One range only: several ranges, or a header that cannot
// be parsed, is answered as if there were none. At most MAX_RANGE_BYTES are sent, even when more were asked for; the
// player asks again for the rest. `end` is inclusive, as in Content-Range.
export function rangeAnswer(header: string | null | undefined, size: number): RangeAnswer {
  const match = header ? /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header.trim()) : null;
  if (!match || (!match[1] && !match[2])) return { kind: "whole" };
  let start: number, end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (suffix === 0 || size === 0) return { kind: "unsatisfiable" };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (match[2] && end < start) return { kind: "whole" };
    if (start >= size) return { kind: "unsatisfiable" };
    end = Math.min(end, size - 1);
  }
  return { kind: "part", start, end: Math.min(end, start + MAX_RANGE_BYTES - 1) };
}
