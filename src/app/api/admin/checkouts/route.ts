import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { deleteCheckout } from "@/lib/abandoned-checkout-store";

export const dynamic = "force-dynamic";

// Admin → Orders → Abandoned checkouts: POST { action: "delete", id } removes a checkout the shopper left (for
// example when they ask for their details to be removed). Admin and Staff may both.
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { action?: unknown; id?: unknown } | null;
  if (body?.action !== "delete" || typeof body.id !== "string" || !body.id) return NextResponse.json({ error: "Choose a checkout to delete." }, { status: 400 });
  const id = body.id;
  if (!adminRepository.orders(db => deleteCheckout(db, id))) return NextResponse.json({ error: "That checkout no longer exists." }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
