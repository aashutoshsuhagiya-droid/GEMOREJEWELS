import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { sessionSecret } from "@/lib/auth-config";

export const privateStorefrontAccessCookie = "gemoire_private_storefront_access";

function signature(value: string, password: string) {
  const secret = sessionSecret();
  return secret ? createHmac("sha256", secret).update(`private.${password}.${value}`).digest("base64url") : null;
}

export function encodePrivateStorefrontAccess(password: string) {
  const payload = Buffer.from(JSON.stringify({ issuedAt: new Date().toISOString() })).toString("base64url");
  const signed = signature(payload, password);
  return signed ? `${payload}.${signed}` : null;
}

export async function hasPrivateStorefrontAccess(password: string) {
  try {
    if (!password) return false;
    const value = (await cookies()).get(privateStorefrontAccessCookie)?.value;
    if (!value) return false;
    const [payload, supplied] = value.split(".");
    const expected = signature(payload, password);
    if (!payload || !supplied || !expected) return false;
    const suppliedBytes = Buffer.from(supplied);
    const expectedBytes = Buffer.from(expected);
    return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
  } catch {
    return false;
  }
}
