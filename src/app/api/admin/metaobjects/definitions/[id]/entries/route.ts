import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { saveEntry } from "@/lib/metaobject-store";

export const dynamic = "force-dynamic";

// POST { value } adds an entry to the definition, checked against its fields.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as { value?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the entry." }, { status: 400 });
  const outcome = adminRepository.metaobjects(db => saveEntry(db, id, null, body.value));
  return outcome.status === 200 ? NextResponse.json(outcome) : NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
}
