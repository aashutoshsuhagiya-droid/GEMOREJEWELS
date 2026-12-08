import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { getPurchaseOrder } from "@/lib/purchase-order-store";
import { PurchaseOrderDocument } from "@/components/admin/purchase-orders/purchase-order-document";

export const dynamic = "force-dynamic";

// The printable purchase order. It is read on the server, so Staff, who cannot read Settings, still get the store's
// name, GSTIN and CIN from Settings → Billing on it. The admin layout has already checked the session.
export default async function AdminPrintPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = adminRepository.purchasing(db => getPurchaseOrder(db, id));
  if (!order) return <section className="mx-auto max-w-[900px]"><p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">That purchase order does not exist.</p><Link href="/admin/purchase-orders" className="mt-3 inline-block text-xs text-[#236339] underline">Purchase orders</Link></section>;
  const settings = adminRepository.getSettings();
  return <PurchaseOrderDocument order={order} store={{ name: settings.storeName, gstin: settings.billing.gstin, cin: settings.billing.cin }}/>;
}
