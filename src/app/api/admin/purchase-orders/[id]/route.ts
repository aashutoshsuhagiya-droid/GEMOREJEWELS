import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { getPurchaseOrder, purchaseOrderAction } from "@/lib/purchase-order-store";

export const dynamic = "force-dynamic";

// One purchase order. GET reads it with its supplier, totals and product details.
// POST { action, seenUpdatedAt, value?, receive? } with action one of:
//   save       { value }              change a draft, or an ordered purchase order within the rules
//   order      { value? }             mark a draft as ordered, saving the changes sent with it first
//   receive    { receive: { lines: [{ lineId, accept, reject }] } }
//   close                             stop waiting for what is still to come
//   delete                            only a draft
//   duplicate                         a new draft with the same supplier and lines (no seenUpdatedAt needed)
// seenUpdatedAt is the updatedAt the purchase order was loaded with. When it is out of date the answer is 409 with
// the current purchase order, and nothing changes.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const order = adminRepository.purchasing(db => getPurchaseOrder(db, id));
  if (!order) return NextResponse.json({ error: "That purchase order does not exist." }, { status: 404 });
  return NextResponse.json({ order });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the purchase order." }, { status: 400 });
  const outcome = adminRepository.purchasing(db => purchaseOrderAction(db, id, body, session.email));
  if (outcome.status === 200) return NextResponse.json(outcome);
  return NextResponse.json({ error: outcome.error, field: outcome.field, order: outcome.order }, { status: outcome.status });
}
