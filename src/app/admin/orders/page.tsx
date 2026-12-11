import { OrdersListScreen } from "@/components/admin/orders/orders-list";
import { readStatsPeriod } from "@/lib/catalog-index";
import { orderListData } from "@/lib/order-admin";
import { readOrderQuery } from "@/lib/order-index";

export const dynamic = "force-dynamic";

// The view, search, filters, sort, page and stats period come from the address, so a reload or a shared link opens
// the same list (src/lib/order-index.ts reads them).
export default async function AdminOrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <OrdersListScreen data={orderListData()} initialQuery={readOrderQuery(params)} initialDays={readStatsPeriod(params.days)}/>;
}
