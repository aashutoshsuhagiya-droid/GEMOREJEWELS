import { notFound } from "next/navigation";
import { DraftEditorScreen } from "@/components/admin/orders/draft-editor";
import { draftEditorData } from "@/lib/draft-order-admin";

export const dynamic = "force-dynamic";

// The key starts a fresh editor when the address moves from one draft to another.
export default async function AdminDraftOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = draftEditorData(decodeURIComponent(id));
  if (!data?.draft) notFound();
  return <DraftEditorScreen key={data.draft.id} data={data}/>;
}
