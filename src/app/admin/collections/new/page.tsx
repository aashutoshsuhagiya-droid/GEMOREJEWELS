import { headers } from "next/headers";
import { CollectionEditor } from "@/components/admin/collections/collection-editor";
import { newCollectionEditorData } from "@/lib/collection-admin";
import { SITE_ORIGIN } from "@/shared/site-config";

export const dynamic = "force-dynamic";

export default async function NewAdminCollectionPage() {
  // The address shoppers see is the one the admin is open on.
  const siteHost = (await headers()).get("host") || new URL(SITE_ORIGIN).host;
  return <CollectionEditor data={newCollectionEditorData()} siteHost={siteHost}/>;
}
