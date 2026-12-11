import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { deleteFiles, getFile, updateFile } from "@/lib/file-store";
import { isMediaId } from "@/lib/site-images";

export const dynamic = "force-dynamic";

// One file of Admin → Files. GET reads it with where the site uses it.
// POST { action: "update", name, alt, folderId } changes its name, alt text and folder; its address stays the same.
// POST { action: "delete" } deletes it, unless the site uses it (then 400 with where).

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const file = isMediaId(id) ? adminRepository.files(db => getFile(db, id)) : undefined;
  if (!file) return NextResponse.json({ error: "That file does not exist." }, { status: 404 });
  return NextResponse.json({ file });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!isMediaId(id)) return NextResponse.json({ error: "That file does not exist." }, { status: 404 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the file." }, { status: 400 });
  if (body.action === "update") {
    const outcome = adminRepository.files(db => updateFile(db, id, body));
    if (outcome.status === 200) return NextResponse.json(outcome);
    return NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
  }
  if (body.action === "delete") {
    const outcome = adminRepository.files(db => deleteFiles(db, [id]));
    if (outcome.refused.length) return NextResponse.json({ error: `${outcome.refused[0].name} can't be deleted. ${outcome.refused[0].reason}` }, { status: 400 });
    if (!outcome.deleted.length) return NextResponse.json({ error: "That file does not exist." }, { status: 404 });
    return NextResponse.json({ deleted: true });
  }
  return NextResponse.json({ error: "Choose update or delete." }, { status: 400 });
}
