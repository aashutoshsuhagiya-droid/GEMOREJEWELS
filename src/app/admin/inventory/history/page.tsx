import { InventoryHistoryScreen } from "@/components/admin/inventory-history-screen";

// ?productId=&metal= opens the history of one row of the inventory list.
export default async function AdminInventoryHistoryPage({ searchParams }: { searchParams: Promise<{ productId?: string | string[]; metal?: string | string[] }> }) {
  const { productId, metal } = await searchParams;
  return <InventoryHistoryScreen initialProductId={typeof productId === "string" ? productId : ""} initialMetal={typeof metal === "string" ? metal : ""}/>;
}
