"use client";

import type { Metal } from "@/data/products";
import type { MetalOption } from "@/lib/product-options";

// Round colour swatches. The product card passes one per colour (cardMetalOptions), the product page the
// tones of the chosen gold purity.
export function MetalSwatches({ options, value, onChange, label }: { options: readonly MetalOption[]; value: Metal; onChange: (metal: Metal) => void; label: string }) {
  return <div className="metal-swatches" role="group" aria-label={label}>
    {options.map(option => <button
      type="button"
      key={option.name}
      className={`metal-swatch ${option.swatch}${value === option.name ? " active" : ""}`}
      title={option.name}
      aria-label={option.name}
      aria-pressed={value === option.name}
      onClick={() => onChange(option.name)}
    />)}
  </div>;
}
