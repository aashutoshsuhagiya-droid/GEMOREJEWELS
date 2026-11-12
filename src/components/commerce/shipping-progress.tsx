import { formatAud } from "@/data/products";

export function ShippingProgress({ subtotal, threshold, shippingFree = false }: { subtotal: number; threshold: number; shippingFree?: boolean }) {
  const remaining = Math.max(0, threshold - subtotal);
  const progress = shippingFree || threshold <= 0 ? 100 : Math.min(100, Math.round(subtotal / threshold * 100));
  return <div className="shipping-progress"><p>{remaining && !shippingFree ? `You're ${formatAud(remaining)} from free express delivery` : "Your order includes free express delivery"}</p><div className="progress-bar" role="progressbar" aria-label="Progress towards free delivery" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }}/></div></div>;
}
