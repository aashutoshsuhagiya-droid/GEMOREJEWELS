import { AbandonedListScreen } from "@/components/admin/orders/abandoned-checkouts";
import { checkoutListData } from "@/lib/abandoned-checkout-admin";

export const dynamic = "force-dynamic";

export default function AdminAbandonedCheckoutsPage() {
  return <AbandonedListScreen rows={checkoutListData().rows}/>;
}
