import { DiscountsList } from "@/components/admin/discounts/discounts-list";
import { discountListRows } from "@/lib/discount-admin";

export const dynamic = "force-dynamic";

// Admin → Discounts: the list, and the "Select discount type" dialog that starts a new one.
export default function AdminDiscountsPage() {
  return <DiscountsList rows={discountListRows()}/>;
}
