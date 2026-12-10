"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

// Google Analytics 4 for the storefront, with the measurement ID saved under Admin → SEO → Google. It counts page
// views by itself, including the ones that happen without a full page load. The admin and the sign-in page are never
// counted: Google's own off switch (window["ga-disable-<ID>"]) is set while one of them is open.
export function GoogleAnalytics({ id }: { id: string }) {
  const pathname = usePathname() ?? "";
  const valid = /^G-[A-Z0-9]{6,16}$/.test(id);
  const staff = pathname.startsWith("/admin") || pathname.startsWith("/login");
  useEffect(() => {
    if (valid) (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = staff;
  }, [id, staff, valid]);
  // The ID is written into a script, so it is checked here too, not only when it is saved.
  if (!valid || staff) return null;
  return <>
    <Script id="google-analytics-src" src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive"/>
    <Script id="google-analytics" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`}</Script>
  </>;
}
