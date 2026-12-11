import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { completeDraftOrder, priceDraft } from "@/lib/draft-order-admin";
import { createDraft, deleteDraft, updateDraft } from "@/lib/draft-order-store";
import { readDraft } from "@/lib/draft-orders";

export const dynamic = "force-dynamic";

// Admin → Orders → Drafts: POST { action, ... }.
//   price    { value }                what the draft would cost now, or why it cannot be ordered
//   save     { id?, value, editedAt } create (no id) or change a draft; answers with the draft and its price
//   complete { id, editedAt, paid }   "Create order": the draft becomes a real order
//   delete   { id }
// Every rule is checked on the server (src/lib/draft-orders.ts, src/lib/draft-order-store.ts,
// src/lib/draft-order-admin.ts). Admin and Staff may both, as they may both change an order.

type Body = { action?: unknown; id?: unknown; value?: unknown; editedAt?: unknown; paid?: unknown };

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as Body | null;
  const action = typeof body?.action === "string" ? body.action : "";
  try {
    if (action === "price") {
      const read = readDraft(body?.value);
      if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
      return NextResponse.json({ price: priceDraft(read.values) });
    }
    if (action === "save") {
      const answer = body?.id === undefined || body.id === null
        ? adminRepository.orders(db => createDraft(db, body?.value, session.email))
        : adminRepository.orders(db => updateDraft(db, body?.id, body?.value, body?.editedAt));
      if (answer.status !== 200) return NextResponse.json({ error: answer.error, ...(answer.draft ? { draft: answer.draft } : {}) }, { status: answer.status });
      return NextResponse.json({ draft: answer.draft, price: priceDraft(answer.draft) });
    }
    if (action === "complete") {
      const answer = completeDraftOrder(body?.id, body?.editedAt, body?.paid, session.email);
      if (answer.status !== 200) return NextResponse.json({ error: answer.error, ...(answer.draft ? { draft: answer.draft } : {}) }, { status: answer.status });
      return NextResponse.json({ orderId: answer.orderId, orderCode: answer.orderCode });
    }
    if (action === "delete") {
      const answer = adminRepository.orders(db => deleteDraft(db, body?.id));
      if (answer.status !== 200) return NextResponse.json({ error: answer.error }, { status: answer.status });
      return NextResponse.json({ deleted: true });
    }
    return NextResponse.json({ error: "Unknown draft action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The draft could not be changed." }, { status: 500 });
  }
}
