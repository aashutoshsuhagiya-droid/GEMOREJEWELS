import { InventoryScreen, type InventoryTab } from "@/components/admin/inventory-screen";

// /admin/inventory?status=low and ?status=out open on that tab (the dashboard's two stock alerts link there).
// ?q= fills the search box (the product editor links here with the product's SKU).
export default async function AdminInventoryPage({ searchParams }: { searchParams: Promise<{ status?: string | string[]; q?: string | string[] }> }) {
  const { status, q } = await searchParams;
  const tab: InventoryTab = status === "low" || status === "out" ? status : "all";
  return <InventoryScreen initialTab={tab} initialQuery={typeof q === "string" ? q : ""}/>;
}
