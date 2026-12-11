import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { createFolder, deleteFolder, renameFolder } from "@/lib/file-store";

export const dynamic = "force-dynamic";

// The folders of Admin → Files.
// POST { action: "create", name } | { action: "rename", id, name } | { action: "delete", id }
// Deleting a folder keeps its files: they move back to Files, outside any folder.

export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the folder." }, { status: 400 });
  const outcome = adminRepository.files(db => body.action === "create" ? createFolder(db, body.name)
    : body.action === "rename" ? renameFolder(db, body.id, body.name)
      : body.action === "delete" ? deleteFolder(db, body.id) : null);
  if (!outcome) return NextResponse.json({ error: "Choose create, rename or delete." }, { status: 400 });
  return outcome.status === 200 ? NextResponse.json(outcome) : NextResponse.json({ error: outcome.error }, { status: outcome.status });
}
