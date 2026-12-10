"use client";

import Link from "next/link";
import { DISCOUNT_TYPES, DISCOUNT_TYPE_INFO } from "@/lib/discounts";
import { Icon, Sheet, TYPE_ICONS, quietButton } from "./discount-ui";

// "Select discount type": one row per type, each opening its page. Shopify's app rows (Google & YouTube) are left out.
export function TypeDialog({ onClose }: { onClose: () => void }) {
  return <Sheet title="Select discount type" onClose={onClose} wide footer={<button type="button" onClick={onClose} className={quietButton}>Cancel</button>}>
    <ul className="m-0 list-none p-0" aria-label="Discount types">
      {DISCOUNT_TYPES.map(type => <li key={type} className="border-t border-[#eeeae5] first:border-t-0">
        <Link href={`/admin/discounts/new?type=${type}`} className="flex min-h-[64px] items-center gap-3 px-5 py-3 text-left hover:bg-[#f7f6f4] focus-visible:bg-[#f7f6f4] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#236339]">
          <Icon name={TYPE_ICONS[type]} className="h-5 w-5 text-[#303030]"/>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium text-[#1f2b22]">{DISCOUNT_TYPE_INFO[type].name}</span>
            <span className="block text-sm text-[#6d6a66]">{DISCOUNT_TYPE_INFO[type].line}</span>
          </span>
          <Icon name="chevron" className="h-4 w-4 text-[#6d6a66]"/>
        </Link>
      </li>)}
    </ul>
  </Sheet>;
}
