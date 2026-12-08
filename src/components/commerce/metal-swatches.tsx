"use client";

import type { Metal } from "@/data/products";
import type { MetalOption } from "@/lib/product-options";

// Round colour swatches. The product card passes one per colour (cardMetalOptions), the product page the
// tones of the chosen gold purity. A sold-out tone can still be chosen, so the shopper sees its price: it is
// crossed through and its name says so.
export function MetalSwatches({ options, value, onChange, label, soldOut }: { options: readonly MetalOption[]; value: Metal; onChange: (metal: Metal) => void; label: string; soldOut?: readonly Metal[] }) {
  return <div className="metal-swatches" role="group" aria-label={label}>
    {options.map(option => { const gone = soldOut?.includes(option.name) ?? false; return <button
      type="button"
      key={option.name}
      className={`metal-swatch ${option.swatch}${value === option.name ? " active" : ""}${gone ? " sold-out" : ""}`}
      title={gone ? `${option.name}, sold out` : option.name}
      aria-label={gone ? `${option.name}, sold out` : option.name}
      aria-pressed={value === option.name}
      onClick={() => onChange(option.name)}
    />; })}
  </div>;
}
