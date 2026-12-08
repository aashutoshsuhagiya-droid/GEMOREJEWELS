import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CollectionEditor } from "@/components/admin/collections/collection-editor";
import { collectionEditorData } from "@/lib/collection-admin";
import { SITE_ORIGIN } from "@/shared/site-config";

export const dynamic = "force-dynamic";

// /admin/collections/<id>: a collection record by its id, or one of the site's built-in pages by its slug while
// that page has no record yet.
export default async function AdminCollectionEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = collectionEditorData(id);
  if (!found) notFound();
  if (found.redirectTo !== undefined) redirect(`/admin/collections/${found.redirectTo}`);
  // The address shoppers see is the one the admin is open on.
  const siteHost = (await headers()).get("host") || new URL(SITE_ORIGIN).host;
  // The key makes a fresh editor when the browser moves from one collection to another.
  return <CollectionEditor key={found.data.collection.id} data={found.data} siteHost={siteHost}/>;
}
