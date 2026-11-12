"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
export function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);
  const visible = useInView(ref, { once: true, amount: .15 });
  const reducedMotion = useReducedMotion();
  useEffect(() => setHydrated(true), []);
  return <motion.div ref={ref} initial={false} animate={!hydrated || visible || reducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }} transition={{ duration: reducedMotion ? 0 : .5, delay: reducedMotion ? 0 : delay, ease: "easeOut" }}>{children}</motion.div>;
}
