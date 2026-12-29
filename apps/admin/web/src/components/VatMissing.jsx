import { Plus } from "lucide-react";
import { money } from "../format.js";
import { num, vatLeftOut } from "../vatEntry.js";
import { Alert, Button } from "./ui.jsx";

/** Prices are saved with their VAT in. This says which ones look like they aren't, and puts the VAT on.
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
