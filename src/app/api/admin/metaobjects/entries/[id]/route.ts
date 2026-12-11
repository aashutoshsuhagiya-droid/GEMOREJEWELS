import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { deleteEntry, getEntry, saveEntry } from "@/lib/metaobject-store";

export const dynamic = "force-dynamic";

// One entry. POST { action: "save", value, seenEditedAt } (409 when the page's copy is out of date) or
// { action: "delete" } (refused while a product or a collection's condition uses it).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the entry." }, { status: 400 });
  const outcome = adminRepository.metaobjects(db => {
    if (body.action === "delete") return deleteEntry(db, id);
    if (body.action !== "save") return null;
    const entry = getEntry(db, id);
    return entry ? saveEntry(db, entry.definitionId, id, body.value, body.seenEditedAt) : { status: 404 as const, error: "That entry does not exist." };
  });
  if (!outcome) return NextResponse.json({ error: "Choose save or delete." }, { status: 400 });
  return outcome.status === 200 ? NextResponse.json(outcome) : NextResponse.json({ error: outcome.error, errors: "errors" in outcome ? outcome.errors : undefined }, { status: outcome.status });
}
