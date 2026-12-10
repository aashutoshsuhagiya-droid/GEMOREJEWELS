import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { altTextProducts, saveAltTexts } from "@/lib/seo-admin";

export const dynamic = "force-dynamic";

// The Alt text tab of Admin → SEO. GET lists every product with its photos. POST { items } saves the alt text of the
// named photos and changes nothing else on the products (src/lib/seo-admin.ts). Admin and Staff may both, as they may
// both save a product.
export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ products: altTextProducts() });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { items?: unknown } | null;
  try {
    const outcome = saveAltTexts(body?.items, session.email);
    if (outcome.status !== 200) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ changed: outcome.changed, missing: outcome.missing, products: altTextProducts() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The alt text could not be saved." }, { status: 500 });
  }
}
