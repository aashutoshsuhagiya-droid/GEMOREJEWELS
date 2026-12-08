import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";

export const dynamic = "force-dynamic";

// Admin → Inventory. GET lists one row per product and metal, or one product's rows with ?productId=.
// POST adjusts one row: { productId, metal, reason, note?, and either amount or newAvailable with seenAvailable }.
// Admin and Staff may both adjust. The rules are in src/lib/inventory.ts and are checked on the server.

export async function GET(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const productId = new URL(request.url).searchParams.get("productId") || undefined;
  return NextResponse.json({ rows: adminRepository.listInventory(productId) });
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as unknown;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the product, the metal, a reason and the change." }, { status: 400 });
  try {
    const outcome = adminRepository.adjustInventory(body as Record<string, unknown>, session.email);
    if (outcome.status === 200) return NextResponse.json({ row: outcome.row });
    return NextResponse.json({ error: outcome.error, ...(outcome.status === 409 ? { row: outcome.row } : {}) }, { status: outcome.status });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The stock could not be changed." }, { status: 500 });
  }
}
