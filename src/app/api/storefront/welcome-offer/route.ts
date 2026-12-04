import { NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";
import { WELCOME_SOURCE, isValidEmail, isValidPhone } from "@/lib/welcome-offer";
import type { Subscriber } from "@/shared/admin-types";

export const dynamic = "force-dynamic";

// The welcome offer popup posts here twice: { email } for the code, then { subscriberId, phone } to add a number.
// There is deliberately no GET: the code is only ever given in answer to a valid email.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { email?: unknown; subscriberId?: unknown; phone?: unknown };

  // The phone step.
  if (body.subscriberId !== undefined || body.phone !== undefined) {
    if (!isValidPhone(body.phone)) return NextResponse.json({ error: "Enter a valid phone number." }, { status: 400 });
    const subscriber = typeof body.subscriberId === "string" ? adminRepository.get("subscribers", body.subscriberId) : undefined;
    if (!subscriber) return NextResponse.json({ error: "We could not find your sign-up." }, { status: 404 });
    // A number already on the record stays: the id alone must not be enough to replace it.
    if (!subscriber.phone) adminRepository.upsert("subscribers", { ...subscriber, phone: body.phone });
    return NextResponse.json({ ok: true });
  }

  // The email step.
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !isValidEmail(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const { live, discount } = adminRepository.getWelcomeOffer();
  if (!live || !discount) return NextResponse.json({ error: "This offer has ended." }, { status: 409 });
  const existing = adminRepository.list("subscribers").find(subscriber => subscriber.email.toLowerCase() === email);
  const subscriber: Subscriber = existing
    ? { ...existing, unsubscribed: false }
    : { id: `sub-${crypto.randomUUID()}`, email, addedAt: new Date().toISOString(), source: WELCOME_SOURCE, unsubscribed: false };
  adminRepository.upsert("subscribers", subscriber);
  return NextResponse.json({ subscriberId: subscriber.id, code: discount.code, type: discount.type, value: discount.value }, { status: existing ? 200 : 201 });
}
