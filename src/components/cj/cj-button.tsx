import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";

type Appearance = { variant?: "primary" | "inverted" | "secondary" | "ghost" | "outline"; small?: boolean; className?: string };
type CjButtonProps = Appearance & (ComponentPropsWithoutRef<"button"> & { href?: never } | ComponentPropsWithoutRef<typeof Link> & { href: string });

export function cjButtonClass({ variant = "primary", small = false, className = "" }: Appearance = {}) {
  return `cj-button cj-button--${variant}${small ? " cj-button--small" : ""} ${className}`.trim();
}

export function CjButton({ variant, small, className, ...props }: CjButtonProps) {
  const classes = cjButtonClass({ variant, small, className });
  if ("href" in props && props.href !== undefined) return <Link {...props} className={classes}/>;
  return <button type="button" {...props as ComponentPropsWithoutRef<"button">} className={classes}/>;
}
