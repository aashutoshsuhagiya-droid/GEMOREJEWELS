import { DefinitionEditor } from "@/components/admin/metaobjects/definition-editor";
import { definitionEditorData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

export default function NewDefinitionPage() {
  return <DefinitionEditor key="new" data={definitionEditorData(null)!}/>;
}
