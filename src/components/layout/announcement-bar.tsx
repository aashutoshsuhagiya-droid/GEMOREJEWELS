"use client";
import Link from "next/link";
import { useState } from "react";
export function AnnouncementBar() { const [visible, setVisible] = useState(true); if (!visible) return null; return <div className="announcement"><p className="announcement-message">Enjoy Up to 50% Off on Fine Jewelry – <Link href="/collections/sale">Shop the Sale Now!</Link></p><button aria-label="Dismiss announcement" onClick={() => setVisible(false)}>×</button></div>; }
