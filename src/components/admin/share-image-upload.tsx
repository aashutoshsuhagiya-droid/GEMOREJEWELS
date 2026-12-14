"use client";

import { useState, type ChangeEvent } from "react";
import { SHARE_IMAGE_LABEL, SHARE_IMAGE_SIZE } from "@/lib/site-videos";
import { IMAGE_ACCEPT, uploadImage } from "./image-upload";

// "Upload a photo" for a share picture (an Open Graph image, a collection cover): the picture shown when a link is
// shared. It is resized to 1200 × 630 and stored as a JPEG, the format every link preview reads, and its address is
// handed to the field beside it, which keeps taking a pasted address too.
export function ShareImageUpload({ onUploaded, note }: { onUploaded: (src: string) => void; note?: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "error" } | null>(null);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setBusy(true);
      setMessage(null);
      const uploaded = await uploadImage(file, SHARE_IMAGE_SIZE, undefined, "jpeg");
      onUploaded(uploaded.src);
      setMessage({ text: `Uploaded: ${uploaded.width} × ${uploaded.height} px. Save to publish it.`, tone: "ok" });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "That image could not be uploaded.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return <div data-share-image className="mt-2">
    <label className="block text-xs font-medium">{busy ? "Uploading…" : "Upload a photo"}<input type="file" accept={IMAGE_ACCEPT} disabled={busy} onChange={(event) => void upload(event)} className="mt-1 block w-full text-[11px] text-[#737373] file:mr-3 file:rounded-full file:border file:border-[#d4d0cc] file:bg-white file:px-3 file:py-2 file:text-xs file:text-[#253e2b]"/></label>
    <p className="mt-1 text-[11px] leading-5 text-[#737373]"><strong className="font-semibold text-[#253e2b]">Share picture size: {SHARE_IMAGE_LABEL}</strong>, JPG or PNG. It is stored as a JPEG.{note ? ` ${note}` : ""}</p>
    {message ? <p role="status" className={`text-[11px] leading-5 ${message.tone === "error" ? "text-red-700" : "text-[#1b5730]"}`}>{message.text}</p> : null}
  </div>;
}
