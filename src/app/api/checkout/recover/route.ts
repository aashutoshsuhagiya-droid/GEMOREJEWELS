import { NextRequest, NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { CHECKOUT_COOKIE, checkoutByToken, markRecoveryOpened } from "@/lib/abandoned-checkout-store";

export const dynamic = "force-dynamic";

// The recovery link's page (/checkout/recover/<token>) asks for the pieces to put back in the bag. They are priced
// again now, and a piece that is no longer offered is left out. The answer has no contact details. This browser now
// carries on with that checkout, so the order it places marks it as recovered.
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!/^[a-f0-9]{32}$/.test(token)) return NextResponse.json({ error: "This link is not complete. Ask us for a new one." }, { status: 404 });
  const found = adminRepository.orders(db => checkoutByToken(db, token));
  if (!found) return NextResponse.json({ error: "This link has expired. Your pieces are still in our collections." }, { status: 404 });
  if (found.orderId) return NextResponse.json({ error: "This checkout was already completed. Thank you for your order." }, { status: 410 });
  const record = adminRepository.orders(db => markRecoveryOpened(db, found));
  const lines = adminRepository.checkoutLines(record.lines.map(line => ({ ...line })));
  const response = NextResponse.json({ lines: lines.map(line => ({ slug: line.slug, name: line.name, image: line.image, usdPrice: line.unit, metal: line.metal, carat: line.carat, ringSize: line.ringSize, engraving: line.engraving, quantity: line.quantity })), codes: record.codes });
  response.cookies.set(CHECKOUT_COOKIE, record.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
