import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { checkoutState, type AbandonedCheckout, type CheckoutRow, type CheckoutState } from "@/lib/abandoned-checkouts";
import { getCheckout, listCheckouts } from "@/lib/abandoned-checkout-store";

// What the two Abandoned checkouts pages are given by their server pages.

export function checkoutRow(record: AbandonedCheckout, now: number): CheckoutRow {
  return { id: record.id, email: record.email, name: record.name, subtotal: record.subtotal, updatedAt: record.updatedAt, orderId: record.orderId, orderCode: record.orderCode, items: record.lines.reduce((sum, line) => sum + line.quantity, 0), state: checkoutState(record, now) };
}

export function checkoutListData(now = Date.now()) {
  return { rows: adminRepository.orders(db => listCheckouts(db)).map(record => checkoutRow(record, now)), now: new Date(now).toISOString() };
}

export type CheckoutDetailData = { record: AbandonedCheckout; state: CheckoutState; storeName: string; customerOrders: number; recoveryPath: string };

export function checkoutDetailData(id: string, now = Date.now()): CheckoutDetailData | undefined {
  const record = adminRepository.orders(db => getCheckout(db, id));
  if (!record) return undefined;
  const customer = adminRepository.list("customers").find(item => item.email.toLowerCase() === record.email);
  return { record, state: checkoutState(record, now), storeName: adminRepository.getSettings().storeName, customerOrders: customer?.orderCount ?? 0, recoveryPath: `/checkout/recover/${record.token}` };
}
