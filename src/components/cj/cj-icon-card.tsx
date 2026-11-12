"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cjButtonClass } from "./cj-button";
import { CjIcon } from "./cj-icon";
import { CjImage } from "./cj-image";

type CjIconCardProps = { href: string; image: string; title: string; alt?: string; body?: string; action?: string; withContent?: boolean; aspect?: "portrait" | "wide" | "square"; external?: boolean };

export function CjIconCard({ href, image, title, alt = title, body, action = "Explore", withContent = true, aspect = "portrait", external = false }: CjIconCardProps) {
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useReducedMotion();
  return <Link href={href} className={`cj-icon-card cj-icon-card--${aspect}${withContent ? " cj-icon-card--content" : ""}`} target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined} aria-label={withContent ? undefined : external ? `${title} (opens in a new tab)` : title}
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocus={() => setHovered(true)} onBlur={() => setHovered(false)}>
    <motion.div className="cj-icon-card-image" animate={{ scale: hovered && !reducedMotion ? 1.1 : 1 }} transition={{ duration: reducedMotion ? 0 : .6, ease: [.25, .1, .25, 1] }}>
      <CjImage src={image} alt={withContent ? "" : alt} sizes={aspect === "wide" ? "(max-width: 719px) 100vw, (max-width: 1023px) 50vw, 72vw" : "(max-width: 719px) 100vw, (max-width: 1023px) 50vw, 25vw"}/>
    </motion.div>
    {withContent ? <><span className="cj-scrim"/><div className="cj-icon-card-content"><h3 className="cj-h3">{title}</h3>{body ? <p>{body}</p> : null}<span className={cjButtonClass({ variant: "ghost", small: true })}>{action}<CjIcon name="arrow"/></span></div></> : null}
  </Link>;
}
