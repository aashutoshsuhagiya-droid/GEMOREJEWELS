import { MetaobjectsIndex } from "@/components/admin/metaobjects/metaobjects-index";
import { metaobjectsIndexData } from "@/lib/metaobject-admin";

export const dynamic = "force-dynamic";

// Admin → Metaobjects: the product detail lists (src/lib/metaobjects.ts).
export default function AdminMetaobjectsPage() {
  return <MetaobjectsIndex data={metaobjectsIndexData()}/>;
}
