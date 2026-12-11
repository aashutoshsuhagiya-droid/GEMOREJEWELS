import { notFound } from "next/navigation";
import { DefinitionEditor } from "@/components/admin/metaobjects/definition-editor";
import { definitionEditorData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

export default async function DefinitionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = definitionEditorData(id);
  if (!data) notFound();
  return <DefinitionEditor key={id} data={data}/>;
}
