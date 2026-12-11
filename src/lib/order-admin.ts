import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { stageAt, type OrderListRow } from "@/lib/order-index";
import type { Customer, Invoice, Order, OrderShipTo } from "@/shared/admin-types";

// What the two Orders pages are given by their server pages: the rows of the list
// (src/components/admin/orders/orders-list.tsx) and one order with what its page shows beside it
// (src/components/admin/orders/order-detail.tsx). The changes are in src/lib/order-store.ts.

export type OrderListData = { rows: OrderListRow[]; now: string };

const pieces = (order: Pick<Order, "items">) => (order.items ?? []).reduce((sum, item) => sum + (Number(item.qty) || 0), 0);

export function orderRow(order: Order, customer: Pick<Customer, "name" | "email"> | undefined): OrderListRow {
  return {
    id: order.id, code: order.code, createdAt: order.createdAt, customerId: order.customerId,
    customerName: customer?.name ?? order.shipTo?.name ?? "Unknown customer", customerEmail: customer?.email ?? "",
    totalUsd: order.totalUsd, status: order.status, paymentStatus: order.paymentStatus, items: pieces(order),
    carrier: order.carrier ?? "", trackingCode: order.trackingCode ?? "", tags: order.tags ?? [], archived: order.archived === true,
    source: order.source ?? "Online Store", shippedAt: stageAt(order, "Shipped"),
  };
}

export function orderListData(now = Date.now()): OrderListData {
  const customers = new Map(adminRepository.list("customers").map(customer => [customer.id, customer]));
  return { rows: adminRepository.listOrders().map(order => orderRow(order, customers.get(order.customerId))), now: new Date(now).toISOString() };
}

export type OrderDetailLine = { productId: string; name: string; slug: string | null; image: string; variant: string; qty: number; unit: number; lineTotal: number };
export type OrderDetailData = {
  order: Order;
  row: OrderListRow;
  lines: OrderDetailLine[];
  customer: { id: string; name: string; email: string; orderCount: number } | null;
  shipTo: OrderShipTo;
  invoice: Pick<Invoice, "id" | "number" | "status"> | null;
  // The orders just before and after this one by date, for the page's arrows.
  newerId: string | null;
  olderId: string | null;
};

export function orderDetailData(id: string): OrderDetailData | undefined {
  const order = adminRepository.get("orders", id);
  if (!order) return undefined;
  const customer = adminRepository.get("customers", order.customerId);
  const lines: OrderDetailLine[] = (order.items ?? []).map(item => {
    const product = adminRepository.get("products", item.productId);
    const qty = Number(item.qty) || 0;
    return {
      productId: item.productId, name: product?.name ?? "A piece that is no longer in the catalogue", slug: product?.slug ?? null,
      image: product?.images?.find(image => image.isPrimary)?.src ?? product?.images?.[0]?.src ?? "",
      variant: item.variant, qty, unit: qty ? Math.round(item.lineTotal / qty * 100) / 100 : item.lineTotal, lineTotal: item.lineTotal,
    };
  });
  const invoice = adminRepository.list("invoices").find(item => item.orderId === order.id);
  const all = adminRepository.listOrders();
  const at = all.findIndex(item => item.id === order.id);
  return {
    order, row: orderRow(order, customer), lines,
    customer: customer ? { id: customer.id, name: customer.name, email: customer.email, orderCount: customer.orderCount } : null,
    shipTo: order.shipTo ?? { name: customer?.name ?? "", address: customer?.address ?? "" },
    invoice: invoice ? { id: invoice.id, number: invoice.number, status: invoice.status } : null,
    newerId: at > 0 ? all[at - 1].id : null,
    olderId: at >= 0 && at < all.length - 1 ? all[at + 1].id : null,
  };
}
