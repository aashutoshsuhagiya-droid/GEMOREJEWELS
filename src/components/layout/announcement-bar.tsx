"use client";

import Link from "next/link";
import { useState } from "react";
import { CjIcon } from "@/components/cj/cj-icon";

export function AnnouncementBar() {
  const [visible, setVisible] = useState(true);
  if (!visible) return null;
  return <div className="announcement"><p>Planning a proposal? <Link href="/faq">See our crafting timeframes <span aria-hidden="true">→</span></Link></p><button type="button" aria-label="Dismiss announcement" onClick={() => setVisible(false)}><CjIcon name="close" size={16}/></button></div>;
}