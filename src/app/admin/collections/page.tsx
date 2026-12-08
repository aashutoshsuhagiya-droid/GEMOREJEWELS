import { CollectionsListScreen } from "@/components/admin/collections/collections-list";
import { collectionListRows } from "@/lib/collection-admin";

export const dynamic = "force-dynamic";

export default function AdminCollectionsPage() {
  return <CollectionsListScreen rows={collectionListRows()}/>;
}
