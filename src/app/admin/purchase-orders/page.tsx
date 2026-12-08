import { PurchaseOrdersScreen, type PurchaseOrderTab } from "@/components/admin/purchase-orders/purchase-orders-screen";

// The tab names are checked here, on the server: a function from the client component cannot be called here.
const TABS: readonly PurchaseOrderTab[] = ["all", "draft", "ordered", "received", "closed"];

// /admin/purchase-orders?status=draft|ordered|received|closed opens on that tab.
export default async function AdminPurchaseOrdersPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { status } = await searchParams;
  return <PurchaseOrdersScreen initialTab={TABS.find(tab => tab === status) ?? "all"}/>;
}
