// Reads what an uploaded file really is from its first bytes: the format and the pixel size. The upload route trusts
// this, not the Content-Type header or the file name, so only a real JPEG, PNG or WebP is ever stored and served.
// SVG is refused on purpose: it can carry script, and uploads are served from the site's own origin.
//
// Keep this module free of runtime imports so tests/domain.test.mjs can load it directly.

export type ImageInfo = { type: "jpg" | "png" | "webp"; mime: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number };

export const MAX_UPLOAD_BYTES = 4_000_000;   // under the 4.5 MB request limit of a Vercel function
export const MAX_IMAGE_SIDE = 6000;

const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
const u16be = (bytes: Uint8Array, at: number) => (bytes[at] << 8) | bytes[at + 1];
const u16le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const u24le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
const u32be = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

function png(bytes: Uint8Array): ImageInfo | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value) || ascii(bytes, 12, 4) !== "IHDR") return null;
  return { type: "png", mime: "image/png", width: u32be(bytes, 16), height: u32be(bytes, 20) };
}

function jpeg(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; }                                   // padding
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; } // no length
    const length = u16be(bytes, at + 2);
    if (length < 2) return null;
    // SOF0–SOF15 hold the frame size, apart from DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { type: "jpg", mime: "image/jpeg", height: u16be(bytes, at + 5), width: u16be(bytes, at + 7) };
    }
    at += 2 + length;
  }
  return null;
}

function webp(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 30 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return null;
  const chunk = ascii(bytes, 12, 4);
  const done = (width: number, height: number): ImageInfo => ({ type: "webp", mime: "image/webp", width, height });
  if (chunk === "VP8X") return done(u24le(bytes, 24) + 1, u24le(bytes, 27) + 1);
  if (chunk === "VP8 ") return bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a ? done(u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff) : null;
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
    return done((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  return null;
}

// Null when the bytes are not a JPEG, PNG or WebP with a readable, sane pixel size.
export function imageInfo(bytes: Uint8Array): ImageInfo | null {
  const info = png(bytes) ?? jpeg(bytes) ?? webp(bytes);
  if (!info) return null;
  const sane = (side: number) => Number.isInteger(side) && side >= 1 && side <= MAX_IMAGE_SIDE;
  return sane(info.width) && sane(info.height) ? info : null;
}
