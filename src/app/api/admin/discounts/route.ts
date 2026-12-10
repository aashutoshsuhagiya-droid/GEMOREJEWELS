import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { createDiscount, listDiscounts } from "@/lib/discount-store";

export const dynamic = "force-dynamic";

// Admin → Discounts. GET lists every discount, newest first, each with its status (the welcome offer screen, the
// dashboard, the Activity page and the settings export read it too). POST { value } creates one. A saved discount
// changes through /api/admin/discounts/[id]. The rules are in src/lib/discounts.ts.

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(adminRepository.discounts(db => listDiscounts(db)));
}

export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { value?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send the discount's details." }, { status: 400 });
  const outcome = adminRepository.discounts(db => createDiscount(db, body.value));
  if (outcome.status === 200) return NextResponse.json({ discount: outcome.discount });
  return NextResponse.json({ error: outcome.error, errors: outcome.errors }, { status: outcome.status });
}
