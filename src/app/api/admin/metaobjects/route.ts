import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { metaobjectLists } from "@/lib/metaobject-store";

export const dynamic = "force-dynamic";

// Admin → Metaobjects: every definition and entry (the product editor's Product details card reads it too).
export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(adminRepository.metaobjects(db => metaobjectLists(db)));
}
