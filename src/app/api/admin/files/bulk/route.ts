import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { deleteFiles, moveFiles } from "@/lib/file-store";
import { FILE_LIMITS } from "@/lib/files";
import { isMediaId } from "@/lib/site-images";

export const dynamic = "force-dynamic";

// The chosen files of Admin → Files at once.
// POST { action: "move", ids, folderId }   folderId: a folder's id, or null for Files outside any folder
// POST { action: "delete", ids }           files the site uses are left, and listed with why

export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === "string" && isMediaId(id)) : [];
  if (!body || !ids.length) return NextResponse.json({ error: "Choose at least one file." }, { status: 400 });
  if (ids.length > FILE_LIMITS.bulk) return NextResponse.json({ error: `Choose up to ${FILE_LIMITS.bulk} files at a time.` }, { status: 400 });
  if (body.action === "move") {
    const outcome = adminRepository.files(db => moveFiles(db, ids, body.folderId));
    return outcome.status === 200 ? NextResponse.json(outcome) : NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }
  if (body.action === "delete") return NextResponse.json(adminRepository.files(db => deleteFiles(db, ids)));
  return NextResponse.json({ error: "Choose move or delete." }, { status: 400 });
}
