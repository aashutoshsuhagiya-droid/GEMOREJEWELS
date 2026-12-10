import { notFound } from "next/navigation";
import { DiscountEditor } from "@/components/admin/discounts/discount-editor";
import { discountEditorData } from "@/lib/discount-admin";

export const dynamic = "force-dynamic";

// /admin/discounts/<id>: a saved discount.
export default async function AdminDiscountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = discountEditorData(id);
  if (!data) notFound();
  // The key makes a fresh editor when the browser moves from one discount to another.
  return <DiscountEditor key={id} data={data}/>;
}
