import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { importRedirects } from "@/lib/seo-admin";

export const dynamic = "force-dynamic";

// Import CSV on Admin → SEO → Redirects: POST { rows }, the lines the screen read from the file. Each row is checked
// like a redirect typed into the form; the answer says how many were saved and why the others were not
// (src/lib/seo-admin.ts).
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { rows?: unknown } | null;
  try {
    const outcome = importRedirects(body?.rows);
    if (outcome.status !== 200) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ saved: outcome.saved, refused: outcome.refused, redirects: outcome.redirects });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The redirects could not be imported." }, { status: 500 });
  }
}
