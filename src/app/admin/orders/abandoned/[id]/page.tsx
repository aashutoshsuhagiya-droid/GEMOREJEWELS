import { notFound } from "next/navigation";
import { AbandonedDetailScreen } from "@/components/admin/orders/abandoned-checkouts";
import { checkoutDetailData } from "@/lib/abandoned-checkout-admin";

export const dynamic = "force-dynamic";

export default async function AdminAbandonedCheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = checkoutDetailData(decodeURIComponent(id));
  if (!data) notFound();
  return <AbandonedDetailScreen key={data.record.id} data={data}/>;
}
