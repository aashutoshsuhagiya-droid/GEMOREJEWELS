import { NextRequest, NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { DiscountsChangedError } from "@/lib/discount-store";
import { CHECKOUT_COOKIE, completeCheckout } from "@/lib/abandoned-checkout-store";
import { decodeStorefrontAccess, encodeStorefrontAccess, storefrontAccessCookie } from "@/lib/storefront-access";

// codes: the discount codes in the bag, in the order they were added. expectedDiscount: the discount total (USD) the
// shopper saw. The order's transaction prices the discounts again with the checkout email; when the bag would now get
// less than that, no order is placed and the answer is 409 with the fresh figures.
type CheckoutBody = {
  customer?: { name?: string; email?: string; address?: string };
  items?: Array<{ key?: string; slug?: string; quantity?: number; usdPrice?: number; metal?: string; carat?: string; ringSize?: string; engraving?: string }>;
  codes?: unknown;
  expectedDiscount?: unknown;
};

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as CheckoutBody;
  const customer = body.customer;
  const items = body.items;
  if (!customer?.email || !Array.isArray(items) || !items.length || items.some(item => !item.slug)) {
    return NextResponse.json({ error: "Please provide contact details and at least one piece." }, { status: 400 });
  }
  try {
    const result = adminRepository.createStorefrontOrder({
      customer: { name: customer.name ?? "", email: customer.email, address: customer.address ?? "" },
      items: items.map(item => ({ key: item.key, slug: item.slug!, quantity: item.quantity ?? 1, usdPrice: item.usdPrice, metal: item.metal, carat: item.carat, ringSize: item.ringSize, engraving: item.engraving })),
      codes: body.codes,
      expectedDiscount: body.expectedDiscount,
    });
    // The checkout this browser started (Admin → Orders → Abandoned checkouts) is completed, and the browser forgets it.
    adminRepository.orders(db => completeCheckout(db, request.cookies.get(CHECKOUT_COOKIE)?.value, result.order));
    const existing = decodeStorefrontAccess(request.cookies.get(storefrontAccessCookie)?.value)?.orderIds ?? [];
    const response = NextResponse.json({ ...result, paymentRequired: result.order.paymentStatus === "Pending" }, { status: 201 });
    const access = encodeStorefrontAccess([...existing, result.order.id]);
    response.cookies.delete(CHECKOUT_COOKIE);
    if (access) response.cookies.set(storefrontAccessCookie, access, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90 });
    return response;
  } catch (error) {
    if (error instanceof DiscountsChangedError) return NextResponse.json({ error: error.message, quote: error.quote }, { status: 409 });
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to place this mock order." }, { status: 400 });
  }
}
