import type { CardInput } from "@/services/types";

/**
 * Inline card validation for the mock card fields (what Stripe's Payment Element shows by itself).
 * MOCK TO BE REPLACED together with CardFields: delete this file once the Payment Element is mounted.
 */

function luhn(num: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return num.length >= 13 && sum % 10 === 0;
}

/** Field → message. */
export function validateCard(c: CardInput): Partial<Record<keyof CardInput, string>> {
  const e: Partial<Record<keyof CardInput, string>> = {};
  const n = c.number.replace(/\D/g, "");
  if (!luhn(n)) e.number = "Your card number is invalid.";
  const m = c.expiry.match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12)
    e.expiry = "Your card’s expiry date is incomplete.";
  else {
    const now = new Date();
    const y = 2000 + Number(m[2]);
    if (y < now.getFullYear() || (y === now.getFullYear() && Number(m[1]) < now.getMonth() + 1))
      e.expiry = "Your card’s expiry date is in the past.";
  }
  if (!/^\d{3,4}$/.test(c.cvc)) e.cvc = "Your card’s security code is incomplete.";
  if (c.zip.trim().length < 3) e.zip = "Your ZIP code is incomplete.";
  return e;
}
