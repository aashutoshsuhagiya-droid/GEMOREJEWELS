import { PurchaseOrderReceive } from "@/components/admin/purchase-orders/purchase-order-receive";

export default async function AdminReceivePurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseOrderReceive id={id}/>;
}
