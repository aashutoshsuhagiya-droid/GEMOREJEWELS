"use client";

import { FormEvent, useState } from "react";

export function PrivateStorefrontGate({ storeName }: { storeName: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/storefront/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      if (!response.ok) throw new Error((await response.json() as { error?: string }).error || "That password is not correct.");
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "That password is not correct.");
      setBusy(false);
    }
  }

  return <main className="grid min-h-screen place-items-center bg-[#faf6ef] px-5 py-16"><form onSubmit={enter} className="w-full max-w-md rounded-2xl border border-[#e3e0dc] bg-white p-8 text-center shadow-[0_12px_40px_rgba(35,35,35,0.08)]"><p className="font-serif text-2xl font-semibold tracking-[.04em] text-[#236339]">GEMOIRE</p><p className="mt-1 text-[9px] font-medium uppercase tracking-[.28em] text-[#737373]">JEWELS LLP</p><p className="mt-10 text-[10px] font-semibold uppercase tracking-[.18em] text-[#737373]">Private store</p><h1 className="mt-2 font-serif text-3xl text-[#253e2b]">{storeName}</h1><p className="mt-3 text-sm leading-6 text-[#737373]">Enter the password to preview this store.</p><label className="mt-6 block text-left text-xs font-medium text-[#5f5a55]">Store password<input autoFocus required type="password" value={password} onChange={event => setPassword(event.target.value)} className="mt-1 w-full rounded-lg border border-[#d4d0cc] px-3 py-3 text-base outline-none focus:border-[#236339] focus:ring-2 focus:ring-[#236339]/15" /></label>{error ? <p role="alert" className="mt-3 text-left text-xs text-red-700">{error}</p> : null}<button type="submit" disabled={busy} className="!min-h-0 mt-6 w-full rounded-full bg-[#236339] px-5 py-3 text-sm text-white disabled:opacity-50">{busy ? "Checking..." : "Enter store"}</button></form></main>;
}
