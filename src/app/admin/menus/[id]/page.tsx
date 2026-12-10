import { notFound } from "next/navigation";
import { MenuEditor } from "@/components/admin/menus/menu-editor";
import { menuEditorData } from "@/lib/menu-admin";

export const dynamic = "force-dynamic";

// /admin/menus/<id>: a saved menu.
export default async function AdminMenuPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = menuEditorData(id);
  if (!data) notFound();
  // The key makes a fresh editor when the browser moves from one menu to another.
  return <MenuEditor key={id} data={data}/>;
}
