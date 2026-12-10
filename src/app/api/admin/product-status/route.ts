import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { setProductsStatus } from "@/lib/product-admin";

export const dynamic = "force-dynamic";

// Set as active, Set as draft and Archive on Admin → Products: POST { ids, status }. Only the status of each stored
// product changes (src/lib/product-admin.ts). Admin and Staff may both, as they may both save a product.
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { ids?: unknown; status?: unknown } | null;
  try {
    const outcome = setProductsStatus(body?.ids, body?.status, session.email);
    if (outcome.status !== 200) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    return NextResponse.json({ changed: outcome.changed, missing: outcome.missing });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The products could not be changed." }, { status: 500 });
  }
}
