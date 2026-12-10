import { CollectionsListScreen } from "@/components/admin/collections/collections-list";
import { readCollectionQuery } from "@/lib/catalog-index";
import { collectionListRows } from "@/lib/collection-admin";

export const dynamic = "force-dynamic";

// The view, search, sort and page come from the address, so a reload or a shared link opens the same list.
export default async function AdminCollectionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CollectionsListScreen rows={collectionListRows()} initialQuery={readCollectionQuery(await searchParams)}/>;
}
