import { NextRequest, NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { readProgress } from "@/lib/abandoned-checkouts";
import { CHECKOUT_COOKIE, saveProgress } from "@/lib/abandoned-checkout-store";

export const dynamic = "force-dynamic";

// The checkout page calls this when the shopper finishes its first step (contact and delivery), so a checkout they
// leave shows in Admin → Orders → Abandoned checkouts. The browser keeps its checkout's id in an httpOnly cookie;
// the answer says nothing about the record.
export async function POST(request: NextRequest) {
  const read = readProgress(await request.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });
  const lines = adminRepository.checkoutLines(read.values.items);
  const record = adminRepository.orders(db => saveProgress(db, request.cookies.get(CHECKOUT_COOKIE)?.value, read.values, lines));
  if (!record) return NextResponse.json({ error: "None of the pieces can be ordered." }, { status: 400 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CHECKOUT_COOKIE, record.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return response;
}
