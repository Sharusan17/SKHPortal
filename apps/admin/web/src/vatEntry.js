// Prices typed with or without their VAT, and the VAT worked out at 20%. What is saved is always the
// amount with VAT in it, and the VAT beside it. No React here, so the sums can be run on their own.

export const num = (v) => Number(String(v ?? "").replace(/[£,\s]/g, "")) || 0;
const pence = (v) => Math.round(num(v) * 100);
const pounds = (p) => (p / 100).toFixed(2);

/** The amount with VAT and the VAT at 20%, from a figure typed before VAT or with it in. */
export function withVat(typed, before) {
  const p = pence(typed);
  if (!p) return { amount: String(typed ?? ""), vat: "" };
  return before ? { amount: pounds(p + Math.round(p / 5)), vat: pounds(Math.round(p / 5)) }
    : { amount: String(typed), vat: pounds(Math.round(p / 6)) };
}

/** What the price box shows for a saved amount and VAT. */
export const boxFor = (amount, vat, before) => (before && pence(amount) && pence(vat) ? pounds(pence(amount) - pence(vat)) : String(amount ?? ""));

/** A price changed, its VAT being hand typed (kept) or ours to fill. */
export function priceTyped(typed, { vat, fill, before }) {
  if (fill) return withVat(typed, before);
  return { amount: before && pence(typed) && pence(vat) ? pounds(pence(typed) + pence(vat)) : String(typed ?? ""), vat };
}

/** Whether a saved VAT is the usual 20%, so it can follow the price when that changes. */
export const isUsual = (amount, vat) => (pence(amount) ? Math.abs(pence(vat) - pence(amount) / 6) <= 2 : !pence(vat));

/** Whether an amount was typed without its VAT: the VAT is 20% of it, where a price with VAT in it has a sixth.
 *  Keep in step with vat_left_out in api/core.py. */
export const vatLeftOut = (amount, vat) => num(amount) >= 5 && num(vat) > 0 && Math.abs(num(vat) - num(amount) * 0.2) <= 0.02;
