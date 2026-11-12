import type { SVGProps } from "react";

export type CjIconName = "search" | "account" | "bag" | "menu" | "close" | "chevron" | "arrow" | "truck" | "ruler" | "shield" | "pencil" | "heart" | "star" | "instagram" | "facebook" | "youtube" | "mail" | "pin" | "phone" | "filter";

export function CjIcon({ name, size = 24, ...props }: SVGProps<SVGSVGElement> & { name: CjIconName; size?: number }) {
  const paths = {
    search: <><circle cx="10.8" cy="10.8" r="7.3"/><path d="m16 16 5 5"/></>,
    account: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
    bag: <><path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></>,
    menu: <path d="M3 6h18M3 12h18M3 18h18"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    chevron: <path d="m8 4 8 8-8 8"/>,
    arrow: <path d="M3 12h18m-7-7 7 7-7 7"/>,
    truck: <><path d="M2 5h13v12H2V5Zm13 5h4l3 4v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></>,
    ruler: <><path d="m3 16 13-13 5 5L8 21l-5-5Z"/><path d="m12 7 3 3m-6 0 2 2m-5 1 3 3"/></>,
    shield: <><path d="m12 2 8 4v5c0 5-3 8-8 11-5-3-8-6-8-11V6l8-4Z"/><path d="m8 12 3 3 5-6"/></>,
    pencil: <path d="m15 4 5 5M3 21l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L4 16l-1 5Z"/>,
    heart: <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.5a5.5 5.5 0 0 0 0-7.8Z"/>,
    star: <path d="m12 2 3 6.2 6.8 1-4.9 4.7 1.2 6.8L12 17.5l-6.1 3.2 1.2-6.8L2.2 9.2l6.8-1L12 2Z"/>,
    instagram: <><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" stroke="none"/></>,
    facebook: <path d="M14 22V12h4l1-4h-5V6c0-1 .5-2 2-2h3V1h-4c-4 0-6 2-6 6v1H6v4h3v10"/>,
    youtube: <><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 6 3-6 3V9Z"/></>,
    mail: <><rect x="2" y="4" width="20" height="16" rx="1"/><path d="m2 5 10 8L22 5"/></>,
    pin: <><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></>,
    phone: <path d="m4 3 4-1 3 6-3 2a15 15 0 0 0 6 6l2-3 6 3-1 4c-1 4-8 0-12-4S0 4 4 3Z"/>,
    filter: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="white"/><circle cx="15" cy="17" r="2" fill="white"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>{paths[name]}</svg>;
}

export function CjStars({ rating = 5 }: { rating?: number }) {
  return <span className="stars" role="img" aria-label={`${rating} out of 5 stars`}>{Array.from({ length: 5 }, (_, index) => <CjIcon key={index} name="star" size={16} fill={index < Math.round(rating) ? "currentColor" : "none"}/>)}</span>;
}
