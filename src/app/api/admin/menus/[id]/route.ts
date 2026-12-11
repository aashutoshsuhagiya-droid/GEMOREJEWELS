import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { adminRepository } from "@/lib/admin-repository";
import { MISSING_MENU, deleteMenu, getMenu, updateMenu } from "@/lib/menu-store";

export const dynamic = "force-dynamic";

// One menu. GET reads it with the places it shows in.
// POST { action, seenEditedAt?, value?, place? } with action one of:
//   save    { value, seenEditedAt, place? }   change it, and where it shows ("header", "footer" or "none")
//   delete                                    refused while the menu shows in the header or the footer
// seenEditedAt is the editedAt the page was opened with. When it is out of date the answer is 409 with the stored
// menu, and nothing changes. It is required for save and optional for delete.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const menu = adminRepository.menus(db => getMenu(db, id));
  if (!menu) return NextResponse.json({ error: MISSING_MENU }, { status: 404 });
  return NextResponse.json({ menu });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Send what to do with the menu." }, { status: 400 });
  const outcome = adminRepository.menus(db => body.action === "save"
    ? updateMenu(db, id, body.value, body.seenEditedAt, body.place)
    : body.action === "delete" ? deleteMenu(db, id, body.seenEditedAt) : null);
  if (!outcome) return NextResponse.json({ error: "Choose save or delete." }, { status: 400 });
  if (outcome.status === 200) return NextResponse.json(outcome);
  return NextResponse.json({ error: outcome.error, errors: outcome.errors, menu: outcome.menu }, { status: outcome.status });
}
