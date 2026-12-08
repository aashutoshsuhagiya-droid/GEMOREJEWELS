import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { deleteSupplier, listSuppliers, saveSupplier } from "@/lib/purchase-order-store";

export const dynamic = "force-dynamic";

// Suppliers for Admin → Purchase orders. GET lists them with how many purchase orders name each one.
// POST { action: "create", value } | { action: "update", id, value } | { action: "delete", id }.
// Admin and Staff may both use it. The checks are in src/lib/purchase-orders.ts and run here on the server.

export async function GET() {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ suppliers: adminRepository.purchasing(listSuppliers) });
}

export async function POST(request: Request) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as { action?: unknown; id?: unknown; value?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send what to do with the supplier." }, { status: 400 });
  const id = typeof body.id === "string" && body.id ? body.id : undefined;
  const outcome = body.action === "create" ? adminRepository.purchasing(db => saveSupplier(db, undefined, body.value))
    : body.action === "update" && id ? adminRepository.purchasing(db => saveSupplier(db, id, body.value))
    : body.action === "delete" && id ? adminRepository.purchasing(db => deleteSupplier(db, id))
    : { status: 400 as const, error: "Choose to create, update or delete a supplier, and name the supplier to change." };
  if (outcome.status === 200) return NextResponse.json(outcome);
  return NextResponse.json({ error: outcome.error, field: "field" in outcome ? outcome.field : undefined }, { status: outcome.status });
}
