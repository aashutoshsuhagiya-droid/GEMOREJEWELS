import type { ComponentPropsWithoutRef } from "react";

type CjSectionProps = ComponentPropsWithoutRef<"section"> & {
  background?: "neutral" | "warm" | "brand" | "brand-dark";
  spacious?: boolean;
  contained?: boolean;
};

export function CjSection({ background = "neutral", spacious = false, contained = true, className = "", children, ...props }: CjSectionProps) {
  return <section className={`cj-section cj-section--${background}${spacious ? " cj-section--spacious" : ""} ${className}`} {...props}>
    {contained ? <div className="shell">{children}</div> : children}
  </section>;
}
