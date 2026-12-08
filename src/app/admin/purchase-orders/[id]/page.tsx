import { PurchaseOrderEditor } from "@/components/admin/purchase-orders/purchase-order-editor";

export default async function AdminPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaseOrderEditor key={id} id={id}/>;
}
