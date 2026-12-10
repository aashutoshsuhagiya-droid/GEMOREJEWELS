import { notFound } from "next/navigation";
import { EntriesList } from "@/components/admin/metaobjects/entries";
import { entriesData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

// A definition's entries.
export default async function DefinitionEntriesPage({ params }: { params: Promise<{ definitionId: string }> }) {
  const { definitionId } = await params;
  const data = entriesData(definitionId);
  if (!data) notFound();
  return <EntriesList data={data}/>;
}
