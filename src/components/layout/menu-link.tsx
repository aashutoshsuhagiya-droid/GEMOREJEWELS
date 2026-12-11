import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

// A link from an Admin → Menus item: a page on this site goes through next/link, anything else (another website, an
// email address, a phone number, #section) is a plain link in the same tab, as Shopify's menus are.
export function MenuLink({ href, children, ...rest }: { href: string; children: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  if (href.startsWith("/")) return <Link href={href} {...rest}>{children}</Link>;
  return <a href={href} {...rest}>{children}</a>;
}
