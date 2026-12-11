import { MenuEditor } from "@/components/admin/menus/menu-editor";
import { newMenuEditorData } from "@/lib/menu-admin";

export const dynamic = "force-dynamic";

// Admin → Menus → Create menu.
export default function NewAdminMenuPage() {
  return <MenuEditor key="new" data={newMenuEditorData()}/>;
}
