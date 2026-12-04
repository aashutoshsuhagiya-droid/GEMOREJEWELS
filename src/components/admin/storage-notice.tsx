"use client";

import { useEffect, useState } from "react";
import { TEMPORARY_STORAGE_NOTICE } from "@/lib/site-videos";

// One line, shown on Site images, Site videos and the product editor's video block, only where this server's storage
// is temporary (Vercel without GEMOIRE_DATA_DIR). Pass `temporary` when the screen already knows; otherwise it asks.
export function TemporaryStorageNotice({ temporary, className = "" }: { temporary?: boolean; className?: string }) {
  const [asked, setAsked] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (temporary !== undefined) return;
    let alive = true;
    fetch("/api/admin/storage", { credentials: "same-origin" }).then(response => response.ok ? response.json() : null).then((result: { temporary?: boolean } | null) => { if (alive) setAsked(Boolean(result?.temporary)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [temporary]);
  if (!(temporary ?? asked)) return null;
  return <p role="note" data-storage-notice className={`rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 ${className}`}>{TEMPORARY_STORAGE_NOTICE}</p>;
}
