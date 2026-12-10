import { MenusList } from "@/components/admin/menus/menus-list";
import { menuListRows } from "@/lib/menu-admin";

export const dynamic = "force-dynamic";

// Admin → Menus: every menu, and where each shows on the storefront (src/lib/menus.ts).
export default function AdminMenusPage() {
  return <MenusList rows={menuListRows()}/>;
}
