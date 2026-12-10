import { NextResponse } from "next/server";
import { adminRepository } from "@/lib/admin-repository";

export const dynamic = "force-dynamic";

type BagLine = { key?: unknown; slug?: unknown; quantity?: unknown; usdPrice?: number; metal?: string; carat?: string; ringSize?: string; engraving?: string };

// The bag's discounts. POST { items, codes, email? }: items as checkout takes them, each with the bag's own line key,
// which comes back unchanged; codes the shopper added, in order; email once checkout knows it. The answer (in USD) has
// each line's discount, the discounts applied, every code sent with "applied" or its reason, and the totals. It never
// holds a code the shopper did not send. The rules are in src/lib/discounts.ts; the prices are the server's own.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { items?: unknown; codes?: unknown; email?: unknown };
  const items = Array.isArray(body.items) ? body.items as BagLine[] : [];
  const lines = items.flatMap(item => item && typeof item.slug === "string" ? [{ key: typeof item.key === "string" ? item.key : undefined, slug: item.slug, quantity: Number(item.quantity) || 1, usdPrice: item.usdPrice, metal: item.metal, carat: item.carat, ringSize: item.ringSize, engraving: item.engraving }] : []);
  try {
    return NextResponse.json(adminRepository.quoteDiscounts({ items: lines, codes: body.codes, email: body.email }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The discounts could not be checked." }, { status: 400 });
  }
}
