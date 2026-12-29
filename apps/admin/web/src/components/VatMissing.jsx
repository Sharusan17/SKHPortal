import { Plus } from "lucide-react";
import { money } from "../format.js";
import { Alert, Button } from "./ui.jsx";

const num = (v) => Number(String(v ?? "").replace(/[£,\s]/g, "")) || 0;

/** Whether an amount was typed without its VAT: the VAT is 20% of it, where a price with VAT in it has a sixth.
 *  Keep in step with vat_left_out in api/core.py. */
export const vatLeftOut = (amount, vat) => num(amount) >= 5 && num(vat) > 0 && Math.abs(num(vat) - num(amount) * 0.2) <= 0.02;

/** Prices are typed with their VAT in. This says which ones look like they aren't, and puts the VAT on.
 *  rows: [{ name, amount, vat, set }] */
export default function VatMissing({ rows }) {
  const out = rows.filter((r) => vatLeftOut(r.amount, r.vat));
  if (!out.length) return null;
  const right = (r) => num(r.amount) + num(r.vat);
  return (
    <Alert tone="warning" title="Is the VAT missing from these?">
      <div className="stack-sm">
        <span>The VAT is exactly 20%, so it looks like the amount before VAT was typed. It should include the VAT:</span>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {out.map((r) => <li key={r.name}>{r.name}: {money(num(r.amount))} should be <b>{money(right(r))}</b></li>)}
        </ul>
        <span><Button size="sm" icon={Plus} onClick={() => out.forEach((r) => r.set(right(r).toFixed(2)))}>Add the VAT</Button></span>
      </div>
    </Alert>
  );
}
