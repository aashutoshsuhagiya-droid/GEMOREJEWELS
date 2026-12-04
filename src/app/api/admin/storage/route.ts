import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { usesTemporaryStorage } from "@/lib/sqlite-storage";

export const dynamic = "force-dynamic";

// Whether this server keeps uploaded files, for the notice on Site images, Site videos and the product editor.
export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ temporary: usesTemporaryStorage() });
}
