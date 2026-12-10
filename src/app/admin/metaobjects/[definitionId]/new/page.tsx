import { notFound } from "next/navigation";
import { EntryEditor } from "@/components/admin/metaobjects/entries";
import { entryEditorData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

export default async function NewEntryPage({ params }: { params: Promise<{ definitionId: string }> }) {
  const { definitionId } = await params;
  const data = entryEditorData(definitionId, null);
  if (!data) notFound();
  return <EntryEditor key="new" data={data}/>;
}
