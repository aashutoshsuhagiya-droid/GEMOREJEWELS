import "server-only";

import { adminRepository } from "@/lib/admin-repository";
import { draftPieces, draftProblem, type DraftInput, type DraftListRow, type DraftOrder } from "@/lib/draft-orders";
import { COMPLETED_DRAFT, MISSING_DRAFT, STALE_DRAFT, completeDraft, getDraft, listDrafts } from "@/lib/draft-order-store";

// What the Drafts pages are given by their server pages, what a draft would cost, and "Create order": the draft
// becomes a real order through adminRepository.createStorefrontOrder, the code a checkout order goes through, so it
// is priced, checked against the stock, counted and invoiced in the same way.

export type DraftCatalog = ReturnType<typeof adminRepository.draftCatalog>;
export type DraftQuote = ReturnType<typeof adminRepository.quoteOrder>;
export type DraftPrice = { quote: DraftQuote | null; error: string | null };
export type DraftCustomerChoice = { id: string; name: string; email: string; address: string };

// A draft's lines as checkout reads a bag. A product that was deleted, archived or set to draft stops the order.
function bagLines(input: Pick<DraftInput, "lines">) {
  return input.lines.map((line, index) => {
    const product = adminRepository.get("products", line.productId);
    if (!product || product.status !== "active") throw new Error(`${product?.name ?? "A product on this draft"} is no longer for sale. Remove its line.`);
    return { key: String(index), slug: product.slug, quantity: line.quantity, metal: line.metal || undefined, carat: line.carat || undefined, ringSize: line.ringSize || undefined, engraving: line.engraving || undefined };
  });
}

// What the draft's order would come to now. A refusal (sold out, a size no longer offered, no ring size) is the
// error, in checkout's own words.
export function priceDraft(input: DraftInput): DraftPrice {
  if (!input.lines.length) return { quote: null, error: null };
  try {
    return { quote: adminRepository.quoteOrder({ items: bagLines(input), codes: input.codes, email: input.customer.email || undefined }), error: null };
  } catch (error) {
    return { quote: null, error: error instanceof Error ? error.message : "This draft could not be priced." };
  }
}

export function draftRow(draft: DraftOrder): DraftListRow {
  const order = draft.orderId ? adminRepository.get("orders", draft.orderId) : undefined;
  return {
    id: draft.id, code: draft.code, status: draft.status, customerName: draft.customer.name, customerEmail: draft.customer.email, items: draftPieces(draft), editedAt: draft.editedAt,
    orderId: draft.orderId ?? "", orderCode: draft.orderCode ?? "",
    // A completed draft shows what its order came to; an open one what it would come to now.
    totalUsd: draft.status === "completed" ? order?.totalUsd ?? null : priceDraft(draft).quote?.totalUsd ?? null,
  };
}

export const draftListData = () => ({ rows: adminRepository.orders(db => listDrafts(db)).map(draftRow) });

export type DraftEditorData = { draft: DraftOrder | null; price: DraftPrice; catalog: DraftCatalog; customers: DraftCustomerChoice[] };

export function draftEditorData(id?: string): DraftEditorData | undefined {
  const draft = id ? adminRepository.orders(db => getDraft(db, id)) : undefined;
  if (id && !draft) return undefined;
  return {
    draft: draft ?? null,
    price: draft && draft.status === "open" ? priceDraft(draft) : { quote: null, error: null },
    catalog: adminRepository.draftCatalog(),
    customers: adminRepository.list("customers").map(customer => ({ id: customer.id, name: customer.name, email: customer.email, address: customer.address === "Address supplied at checkout" ? "" : customer.address })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })),
  };
}

export type CompleteAnswer = { status: 200; orderId: string; orderCode: string } | { status: 400 | 404 | 409; error: string; draft?: DraftOrder };

// "Create order". paid: the money was already collected (the order is Paid and gets its invoice); otherwise the
// order waits as Payment pending. The order and the draft's new state are written together or not at all.
export function completeDraftOrder(id: unknown, seenEditedAt: unknown, paid: unknown, actor: string): CompleteAnswer {
  if (typeof id !== "string" || !id) return { status: 400, error: "Choose a draft." };
  if (typeof paid !== "boolean") return { status: 400, error: "Say whether the payment was already collected." };
  return adminRepository.orders(db => db.transaction((): CompleteAnswer => {
    const draft = getDraft(db, id);
    if (!draft) return { status: 404, error: MISSING_DRAFT };
    if (draft.status !== "open") return { status: 409, error: COMPLETED_DRAFT, draft };
    if (seenEditedAt !== draft.editedAt) return { status: 409, error: STALE_DRAFT, draft };
    const problem = draftProblem(draft);
    if (problem) return { status: 400, error: problem };
    // A customer who already has a record keeps their name and address when the draft leaves them empty.
    const known = adminRepository.list("customers").find(customer => customer.email.toLowerCase() === draft.customer.email);
    let placed: ReturnType<typeof adminRepository.createStorefrontOrder>;
    try {
      placed = adminRepository.createStorefrontOrder({
        customer: { name: draft.customer.name || known?.name || "", email: draft.customer.email, address: draft.customer.address || (known?.address === "Address supplied at checkout" ? "" : known?.address ?? ""), phone: draft.customer.phone },
        items: bagLines(draft), codes: draft.codes,
        admin: { actor, paid, note: draft.note, tags: draft.tags },
      });
    } catch (error) {
      return { status: 409, error: error instanceof Error ? error.message : "The order could not be created." };
    }
    completeDraft(db, draft, placed.order);
    return { status: 200, orderId: placed.order.id, orderCode: placed.order.code };
  }).immediate());
}
