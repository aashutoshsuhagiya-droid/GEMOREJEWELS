import { DraftListScreen } from "@/components/admin/orders/draft-list";
import { draftListData } from "@/lib/draft-order-admin";

export const dynamic = "force-dynamic";

export default function AdminDraftOrdersPage() {
  return <DraftListScreen rows={draftListData().rows}/>;
}
