import { redirect } from "next/navigation";
import { DiscountEditor } from "@/components/admin/discounts/discount-editor";
import { newDiscountEditorData } from "@/lib/discount-admin";
import { isDiscountType } from "@/lib/discounts";

export const dynamic = "force-dynamic";

// /admin/discounts/new?type=<amount-off-products | buy-x-get-y | amount-off-order | free-shipping>. A missing or
// unknown type goes back to the list, where the type is chosen.
export default async function NewAdminDiscountPage({ searchParams }: { searchParams: Promise<{ type?: string | string[] }> }) {
  const { type } = await searchParams;
  if (!isDiscountType(type)) redirect("/admin/discounts");
  return <DiscountEditor key={`new-${type}`} data={newDiscountEditorData(type)}/>;
}
