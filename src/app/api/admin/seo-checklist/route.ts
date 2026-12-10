import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { seoChecklist } from "@/lib/seo-admin";

export const dynamic = "force-dynamic";

// The Checklist tab of Admin → SEO: every page a search engine can list, with what its search listing still needs
// (src/lib/seo-admin.ts, src/lib/seo-rules.ts).
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(seoChecklist());
}
