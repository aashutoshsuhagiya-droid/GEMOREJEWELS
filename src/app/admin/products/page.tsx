import { ProductsListScreen } from "@/components/admin/products/products-list";
import { readProductQuery, readStatsPeriod } from "@/lib/catalog-index";
import { productListData } from "@/lib/product-admin";

export const dynamic = "force-dynamic";

// The view, search, filters, sort, page and stats period come from the address, so a reload or a shared link opens
// the same list (src/lib/catalog-index.ts reads them).
export default async function AdminProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return <ProductsListScreen data={productListData()} initialQuery={readProductQuery(params)} initialDays={readStatsPeriod(params.days)}/>;
}
