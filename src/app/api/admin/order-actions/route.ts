import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { orderDetailData, orderRow } from "@/lib/order-admin";
import { confirmShopPayOrderForAdmin } from "@/lib/shop-pay-server";
import { addOrderComment, addOrdersTags, fulfilOrder, markDelivered, saveOrderNote, saveOrderTags, setOrdersArchived, updateTracking, type OrderAnswer, type OrdersAnswer } from "@/lib/order-store";

export const dynamic = "force-dynamic";

// Every change Admin → Orders makes: POST { action, id | ids, ... }. Each action checks what it was sent and the
// order's state on the server (src/lib/order-store.ts, and adminRepository for paying and cancelling). One order's
// actions answer with the page's fresh data; the list's bulk actions answer with the changed rows.
// Admin and Staff may both, as they may both use the older order actions.

type Body = { action?: unknown; id?: unknown; ids?: unknown; tracking?: unknown; note?: unknown; tags?: unknown; comment?: unknown; archived?: unknown; restock?: unknown };

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as Body | null;
  const action = typeof body?.action === "string" ? body.action : "";
  const actor = session.email;

  const one = (answer: OrderAnswer) => {
    if (answer.status !== 200) return NextResponse.json({ error: answer.error }, { status: answer.status });
    return NextResponse.json({ detail: orderDetailData(answer.order.id) });
  };
  const many = (answer: OrdersAnswer) => {
    if (answer.status !== 200) return NextResponse.json({ error: answer.error }, { status: answer.status });
    const customers = new Map(adminRepository.list("customers").map(customer => [customer.id, customer]));
    return NextResponse.json({ rows: answer.orders.map(order => orderRow(order, customers.get(order.customerId))), missing: answer.missing });
  };
  // Paying and cancelling throw their refusals. The order is looked up first, so a wrong id is a 404.
  const older = (id: unknown, work: (id: string) => unknown) => {
    if (typeof id !== "string" || !id) return NextResponse.json({ error: "Choose an order." }, { status: 400 });
    if (!adminRepository.get("orders", id)) return NextResponse.json({ error: "That order no longer exists." }, { status: 404 });
    try { work(id); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "The order could not be changed." }, { status: 409 }); }
    return NextResponse.json({ detail: orderDetailData(id) });
  };

  try {
    if (action === "fulfil") return one(adminRepository.orders(db => fulfilOrder(db, body?.id, body?.tracking, actor)));
    if (action === "tracking") return one(adminRepository.orders(db => updateTracking(db, body?.id, body?.tracking, actor)));
    if (action === "delivered") return one(adminRepository.orders(db => markDelivered(db, body?.id, actor)));
    if (action === "note") return one(adminRepository.orders(db => saveOrderNote(db, body?.id, body?.note)));
    if (action === "tags") return one(adminRepository.orders(db => saveOrderTags(db, body?.id, body?.tags)));
    if (action === "comment") return one(adminRepository.orders(db => addOrderComment(db, body?.id, body?.comment, actor)));
    if (action === "paid") {
      // A Shop Pay order is paid only when Shopify says so: the same check as /api/shop-pay/complete.
      const order = typeof body?.id === "string" ? adminRepository.get("orders", body.id) : undefined;
      if (order?.shopPay && order.paymentStatus !== "Paid") {
        try { await confirmShopPayOrderForAdmin(order); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "The payment could not be checked with Shopify." }, { status: 409 }); }
        return NextResponse.json({ detail: orderDetailData(order.id) });
      }
      return older(body?.id, id => adminRepository.markOrderPaid(id));
    }
    if (action === "cancel") return older(body?.id, id => adminRepository.cancelOrder(id, body?.restock !== false, actor));
    // Archive or unarchive from the order's own page, which is answered with the page's data.
    if (action === "archive-one") {
      const answer = adminRepository.orders(db => setOrdersArchived(db, [body?.id], body?.archived, actor));
      if (answer.status !== 200) return NextResponse.json({ error: answer.error }, { status: answer.status });
      return answer.orders.length ? NextResponse.json({ detail: orderDetailData(answer.orders[0].id) }) : NextResponse.json({ error: "That order no longer exists." }, { status: 404 });
    }
    if (action === "archive") return many(adminRepository.orders(db => setOrdersArchived(db, body?.ids, body?.archived, actor)));
    if (action === "add-tags") return many(adminRepository.orders(db => addOrdersTags(db, body?.ids, body?.tags)));
    return NextResponse.json({ error: "Unknown order action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The order could not be changed." }, { status: 500 });
  }
}
