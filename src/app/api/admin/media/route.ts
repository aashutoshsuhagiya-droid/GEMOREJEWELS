import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { MAX_UPLOAD_BYTES, imageInfo } from "@/lib/image-info";
import { cleanFileName } from "@/lib/files";

export const dynamic = "force-dynamic";

// Stores one uploaded image and answers with its address. The body is the file itself. What the file is comes from
// its bytes (src/lib/image-info.ts), never from the Content-Type header or a file name. The X-File-Name header (the
// name the file had on the computer) is only the name Admin → Files shows.
export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "That image is too large. The limit is 4 MB." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!bytes.byteLength) return NextResponse.json({ error: "No image was received." }, { status: 400 });
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "That image is too large. The limit is 4 MB." }, { status: 413 });

  const info = imageInfo(bytes);
  if (!info) return NextResponse.json({ error: "Upload a JPG, PNG or WebP image." }, { status: 400 });

  const id = `${createHash("sha256").update(bytes).digest("hex").slice(0, 24)}.${info.type}`;
  try {
    let name = "";
    try { name = cleanFileName(decodeURIComponent(request.headers.get("x-file-name") ?? "")); } catch { /* a name that is not URI-encoded is left out */ }
    adminRepository.saveMedia({ id, mime: info.mime, bytes, width: info.width, height: info.height, name });
  } catch {
    return NextResponse.json({ error: "The image could not be stored." }, { status: 500 });
  }
  return NextResponse.json({ src: `/media/${id}`, width: info.width, height: info.height, size: bytes.byteLength });
}
