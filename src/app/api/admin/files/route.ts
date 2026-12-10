import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { MAX_UPLOAD_BYTES, imageInfo } from "@/lib/image-info";
import { addFile, listFiles, listFolders } from "@/lib/file-store";

export const dynamic = "force-dynamic";

// Admin → Files. GET lists every file (newest first) with where the site uses it, and the folders. POST stores one
// uploaded file, by the same rules as /api/admin/media: the session is checked before the body is read, what the file
// is comes from its bytes, and its address is a hash of them. X-File-Name and X-Folder-Id (URI-encoded) name it and
// put it in a folder. A file uploaded here is kept until it is deleted here.

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(adminRepository.files(db => ({ files: listFiles(db), folders: listFolders(db) })));
}

const decoded = (value: string | null) => { try { return decodeURIComponent(value ?? ""); } catch { return ""; } };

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
  const outcome = adminRepository.files(db => addFile(db, { id, mime: info.mime, bytes, width: info.width, height: info.height, name: decoded(request.headers.get("x-file-name")), folderId: decoded(request.headers.get("x-folder-id")) }));
  if ("status" in outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  return NextResponse.json({ file: outcome, src: outcome.src, width: outcome.width, height: outcome.height, size: outcome.size });
}
