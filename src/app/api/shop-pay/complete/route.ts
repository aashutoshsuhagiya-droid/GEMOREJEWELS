import type { NextRequest } from "next/server";
import { handleShopPayRoute } from "@/lib/shop-pay-server";

// Shop Pay: see src/lib/shop-pay-server.ts. Answers 404 while Shop Pay is not set up.
export const dynamic = "force-dynamic";

export function POST(request: NextRequest) {
  return handleShopPayRoute("complete", request);
}
