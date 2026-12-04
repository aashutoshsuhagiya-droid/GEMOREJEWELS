"use client";

import { WELCOME_EVENT, WELCOME_FIRST_SEEN_KEY, WELCOME_STORAGE_KEY, parseVisitor, type WelcomeVisitor } from "@/lib/welcome-offer";

// What this browser remembers about the welcome offer. The popup writes it; the bag and checkout read it.
// Where storage is blocked (private modes, strict settings) the state lives in these variables instead, so the
// popup still works until the page is left.
let localBlocked = false;
let memoryVisitor: string | null = null;
let memoryFirstSeen: number | null = null;

export function readWelcomeVisitor(): WelcomeVisitor {
  if (!localBlocked) {
    try { return parseVisitor(window.localStorage.getItem(WELCOME_STORAGE_KEY)); } catch { localBlocked = true; }
  }
  return parseVisitor(memoryVisitor);
}

// Every write tells the page, so the bag hears a claim made on the page it is on.
export function writeWelcomeVisitor(visitor: WelcomeVisitor) {
  const raw = JSON.stringify(visitor);
  memoryVisitor = raw;
  if (!localBlocked) {
    try { window.localStorage.setItem(WELCOME_STORAGE_KEY, raw); } catch { localBlocked = true; }
  }
  window.dispatchEvent(new Event(WELCOME_EVENT));
}

// When this tab opened its first page. The popup's delay counts from here, across pages and reloads.
export function welcomeFirstSeen(now: number = Date.now()): number {
  if (memoryFirstSeen !== null) return memoryFirstSeen;
  let seen = now;
  try {
    const stored = Number(window.sessionStorage.getItem(WELCOME_FIRST_SEEN_KEY));
    if (Number.isFinite(stored) && stored > 0 && stored <= now) seen = stored;
    else window.sessionStorage.setItem(WELCOME_FIRST_SEEN_KEY, String(now));
  } catch {
    // Without session storage the count starts again on a reload, which only makes the popup later.
  }
  memoryFirstSeen = seen;
  return seen;
}

// The code the bag should apply by itself, if this browser has claimed one and not yet spent it.
export function claimedWelcomeCode(): string | undefined {
  const visitor = readWelcomeVisitor();
  return visitor.status === "claimed" ? visitor.code : undefined;
}

// After an order was placed with the code, or the server said the code is over: stop applying it.
export function markWelcomeCodeUsed() {
  const visitor: WelcomeVisitor = { ...readWelcomeVisitor(), status: "used" };
  delete visitor.code;
  writeWelcomeVisitor(visitor);
}

export function markWelcomeCodeUsedIfItIs(code: string | undefined) {
  if (code && claimedWelcomeCode() === code) markWelcomeCodeUsed();
}
