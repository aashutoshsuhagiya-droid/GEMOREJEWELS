import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { MISSING_DISCOUNT, discountAction, getDiscount, isDiscountAction, updateDiscount } from "@/lib/discount-store";

export const dynamic = "force-dynamic";

// One discount. GET reads it with its status.
// POST { action, seenEditedAt?, value? } with action one of:
//   save        { value, seenEditedAt }   change it; the type and the method stay as they were first saved
//   activate                              start it now if it had not started, and clear its end
//   deactivate                            end it now
//   delete                                always allowed; orders keep their own copy of what they used
// seenEditedAt is the editedAt the page was opened with. When it is out of date the answer is 409 with the stored
// discount, and nothing changes. It is required for save and optional for the other actions.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const discount = adminRepository.discounts(db => getDiscount(db, id));
  if (!discount) return NextResponse.json({ error: MISSING_DISCOUNT }, { status: 404 });
  return NextResponse.json({ discount });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the discount." }, { status: 400 });
  const outcome = adminRepository.discounts(db => body.action === "save"
    ? updateDiscount(db, id, body.value, body.seenEditedAt)
    : isDiscountAction(body.action) ? discountAction(db, id, body.action, body.seenEditedAt) : null);
  if (!outcome) return NextResponse.json({ error: "Choose save, activate, deactivate or delete." }, { status: 400 });
  if (outcome.status === 200) return NextResponse.json(outcome);
  return NextResponse.json({ error: outcome.error, errors: outcome.errors, discount: outcome.discount }, { status: outcome.status });
}
