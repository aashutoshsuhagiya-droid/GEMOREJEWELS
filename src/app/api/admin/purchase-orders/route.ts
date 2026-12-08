import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { createPurchaseOrder, listPurchaseOrders } from "@/lib/purchase-order-store";

export const dynamic = "force-dynamic";

// Admin → Purchase orders. GET lists every purchase order, newest number first, with the Deliver to a new one
// starts with. POST { value } creates a draft. Changes to a saved purchase order go to /api/admin/purchase-orders/[id].

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(adminRepository.purchasing(listPurchaseOrders));
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { value?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the purchase order's details." }, { status: 400 });
  const outcome = adminRepository.purchasing(db => createPurchaseOrder(db, body.value, session.email));
  if (outcome.status === 200) return NextResponse.json({ order: outcome.order });
  return NextResponse.json({ error: outcome.error, field: outcome.field }, { status: outcome.status });
}
