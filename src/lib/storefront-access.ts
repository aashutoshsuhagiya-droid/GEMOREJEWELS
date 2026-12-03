import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sessionSecret } from "@/lib/auth-config";

export const storefrontAccessCookie = "gemoire_storefront_access";
type StorefrontAccess = { orderIds: string[]; issuedAt: string };

// Null when this deployment has no signing key (src/lib/auth-config.ts): then no access cookie is
// written or accepted, and a shopper sees their invoice only through the admin.
function signature(value: string) {
  const secret = sessionSecret();
  return secret ? createHmac("sha256", secret).update(value).digest("base64url") : null;
}

export function encodeStorefrontAccess(orderIds: string[]) {
  const payload = Buffer.from(JSON.stringify({ orderIds: [...new Set(orderIds)].slice(-20), issuedAt: new Date().toISOString() } satisfies StorefrontAccess)).toString("base64url");
  const signed = signature(payload);
  return signed ? `${payload}.${signed}` : null;
}

export function decodeStorefrontAccess(value?: string): StorefrontAccess | null {
  try {
    if (!value) return null;
    const [payload, supplied] = value.split(".");
    if (!payload || !supplied) return null;
    const expected = signature(payload);
    if (!expected) return null;
    const suppliedBytes = Buffer.from(supplied);
    const expectedBytes = Buffer.from(expected);
    if (suppliedBytes.length !== expectedBytes.length || !timingSafeEqual(suppliedBytes, expectedBytes)) return null;
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<StorefrontAccess>;
    if (!Array.isArray(parsed.orderIds) || !parsed.orderIds.every(id => typeof id === "string")) return null;
    return { orderIds: parsed.orderIds.slice(-20), issuedAt: typeof parsed.issuedAt === "string" ? parsed.issuedAt : "" };
  } catch {
    return null;
  }
}

export async function getStorefrontOrderIds() {
  return decodeStorefrontAccess((await cookies()).get(storefrontAccessCookie)?.value)?.orderIds ?? [];
}
