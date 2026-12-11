import { notFound } from "next/navigation";
import { OrderDetailScreen } from "@/components/admin/orders/order-detail";
import { orderDetailData } from "@/lib/order-admin";

export const dynamic = "force-dynamic";

// One order's page. The key makes the arrows to the next order start a fresh page, not reuse this one's state.
export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = orderDetailData(decodeURIComponent(id));
  if (!detail) notFound();
  return <OrderDetailScreen key={detail.order.id} initial={detail}/>;
}
