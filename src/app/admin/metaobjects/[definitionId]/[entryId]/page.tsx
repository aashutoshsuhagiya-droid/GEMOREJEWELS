import { notFound } from "next/navigation";
import { EntryEditor } from "@/components/admin/metaobjects/entries";
import { entryEditorData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

export default async function EntryPage({ params }: { params: Promise<{ definitionId: string; entryId: string }> }) {
  const { definitionId, entryId } = await params;
  const data = entryEditorData(definitionId, entryId);
  if (!data) notFound();
  return <EntryEditor key={entryId} data={data}/>;
}
