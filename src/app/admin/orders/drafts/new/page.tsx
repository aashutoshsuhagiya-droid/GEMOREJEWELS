import { DraftEditorScreen } from "@/components/admin/orders/draft-editor";
import { draftEditorData } from "@/lib/draft-order-admin";

export const dynamic = "force-dynamic";

export default function AdminNewDraftOrderPage() {
  return <DraftEditorScreen data={draftEditorData()!}/>;
}
