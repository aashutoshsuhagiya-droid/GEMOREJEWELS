import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { saveDefinition } from "@/lib/metaobject-store";

export const dynamic = "force-dynamic";

// POST { value } adds a definition (src/lib/metaobjects.ts checks it).
export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { value?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the definition." }, { status: 400 });
  const outcome = adminRepository.metaobjects(db => saveDefinition(db, null, body.value));
  return outcome.status === 200 ? NextResponse.json(outcome) : NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
}
