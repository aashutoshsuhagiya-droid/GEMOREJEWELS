export function CjPaymentIcons() {
  return <div className="payment-icons" aria-label="Visa, Mastercard, American Express, Google Pay, PhonePe and UPI">
    <svg viewBox="0 0 48 28" role="img" aria-label="Visa"><text x="3" y="20" fontFamily="Arial,sans-serif" fontSize="18" fontWeight="700" fontStyle="italic" fill="currentColor">VISA</text></svg>
    <svg viewBox="0 0 48 28" role="img" aria-label="Mastercard"><circle cx="18" cy="14" r="11" fill="currentColor" opacity=".55"/><circle cx="30" cy="14" r="11" fill="currentColor" opacity=".85"/></svg>
    <svg viewBox="0 0 48 28" role="img" aria-label="American Express"><rect x="2" y="3" width="44" height="22" rx="2" fill="none" stroke="currentColor"/><text x="5" y="19" fontFamily="Arial,sans-serif" fontSize="13" fontWeight="700" fill="currentColor">AMEX</text></svg>
    <svg viewBox="0 0 48 28" role="img" aria-label="Google Pay"><text x="1" y="19" fontFamily="Arial,sans-serif" fontSize="16" fontWeight="500" fill="currentColor">G Pay</text></svg>
    <svg viewBox="0 0 48 28" role="img" aria-label="PhonePe"><circle cx="24" cy="14" r="12" fill="none" stroke="currentColor"/><text x="13" y="19" fontFamily="Arial,sans-serif" fontSize="14" fontWeight="600" fill="currentColor">Pe</text></svg>
    <svg viewBox="0 0 48 28" role="img" aria-label="UPI"><text x="1" y="20" fontFamily="Arial,sans-serif" fontSize="18" fontStyle="italic" fontWeight="700" fill="currentColor">UPI</text><path d="m39 5 7 9-7 9 2-9Z" fill="currentColor"/></svg>
  </div>;
}
