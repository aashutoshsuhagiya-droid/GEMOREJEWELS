import { headers } from "next/headers";
import { CollectionEditor } from "@/components/admin/collections/collection-editor";
import { duplicateCollectionEditorData, newCollectionEditorData } from "@/lib/collection-admin";
import { SITE_ORIGIN } from "@/shared/site-config";

export const dynamic = "force-dynamic";

// /admin/collections/new, and /admin/collections/new?from=<key> for a copy of another collection (Duplicate).
export default async function NewAdminCollectionPage({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  const key = typeof from === "string" ? from.trim() : "";
  // The address shoppers see is the one the admin is open on.
  const siteHost = (await headers()).get("host") || new URL(SITE_ORIGIN).host;
  // The key makes a fresh editor when the browser moves from one copy to another.
  return <CollectionEditor key={key || "new"} data={key ? duplicateCollectionEditorData(key) : newCollectionEditorData()} siteHost={siteHost}/>;
}
