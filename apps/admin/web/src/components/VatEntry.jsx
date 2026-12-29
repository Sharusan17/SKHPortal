import { useState } from "react";
import { money } from "../format.js";
import { boxFor, isUsual, num, priceTyped, vatLeftOut, withVat } from "../vatEntry.js";
import { Field, Segmented } from "./ui.jsx";

/** Fills in the VAT as a price is typed, before or with VAT, on a car's price, fee and charges.
 *  rows: { id: { amount, vat, always } } names the form's boxes. The price and fee fill in on a Standard car
 *  only: a Margin car's price has no VAT, and its auction fee often shows none. `always` fills on any car. */
export function useVatEntry(form, setForm, rows) {
  // A saved car whose prices look like they're missing their VAT opens on what was typed, so the warning makes sense.
  const start = () => !Object.values(rows).some((r) => vatLeftOut(form[r.amount], form[r.vat]));
  const [before, setBefore] = useState(start);
  const [by, setBy] = useState({}); // who filled each VAT box since the page opened: "us" or "hand"
  const [typed, setTyped] = useState({}); // the figure as typed, so "17500." isn't tidied halfway

  const standard = form.scheme === "Standard";
  const vatOf = (id) => (id === "price" && !standard ? "" : form[rows[id].vat]);
  const put = (id, next, text) => {
    setForm((f) => ({ ...f, [rows[id].amount]: next.amount, [rows[id].vat]: next.vat }));
    setTyped((t) => ({ ...t, [id]: { ...next, before, text } }));
  };
  const box = (id) => {
    const t = typed[id], amount = form[rows[id].amount], vat = vatOf(id);
    return t && t.before === before && t.amount === amount && num(t.vat) === num(vat) ? t.text : boxFor(amount, vat, before);
  };

  const setPrice = (id) => (text) => {
    const vat = vatOf(id), amount = form[rows[id].amount];
    if (num(text) === num(box(id)) && num(text)) return put(id, priceTyped(text, { vat, before }), text); // only tidied
    const fill = (standard || rows[id].always) && by[id] !== "hand" && (by[id] === "us" || isUsual(amount, vat));
    if (fill) setBy((b) => ({ ...b, [id]: "us" }));
    return put(id, priceTyped(text, { vat, fill, before }), text);
  };
  const setVat = (id) => (vat) => {
    if (num(vat) !== num(vatOf(id)) || !vat) setBy((b) => ({ ...b, [id]: "hand" }));
    const text = box(id);
    put(id, priceTyped(text, { vat, before }), text);
  };
  // The figures on screen stay as typed; the VAT is added for a Standard car and taken off for a Margin one.
  const setScheme = (scheme) => {
    const next = { scheme }, to = scheme === "Standard";
    if (to !== standard) {
      for (const [id, r] of Object.entries(rows)) {
        if (r.always) continue;
        const ours = to ? by[id] !== "hand" && !num(vatOf(id)) : id === "price" || by[id] === "us";
        if (!ours) continue;
        const v = to ? withVat(box(id), before) : { amount: box(id), vat: "" };
        next[r.amount] = v.amount;
        next[r.vat] = v.vat;
        if (to || id === "price") setBy((b) => ({ ...b, [id]: to ? "us" : undefined }));
      }
    }
    setForm((f) => ({ ...f, ...next }));
  };

  const ids = Object.keys(rows);
  const sum = (get) => ids.reduce((n, id) => n + num(get(id)), 0);
  return {
    before, setBefore, box, setPrice, setVat, setScheme,
    label: before ? "before VAT" : "incl. VAT",
    total: sum((id) => form[rows[id].amount]), vat: sum(vatOf),
    reset: (f) => { setBy({}); setTyped({}); setBefore(!Object.values(rows).some((r) => vatLeftOut(f[r.amount], f[r.vat]))); },
  };
}

export function VatSwitch({ entry }) {
  return (
    <Field label="The prices I'm typing are" hint="The VAT fills in at 20%. Change it if the invoice says something else.">
      <Segmented ariaLabel="Prices before or including VAT" value={entry.before ? "before" : "incl"}
        onChange={(v) => entry.setBefore(v === "before")}
        options={[{ value: "before", label: "Before VAT" }, { value: "incl", label: "Including VAT" }]} />
    </Field>
  );
}

export function BillTotal({ entry }) {
  if (!entry.total) return null;
  return (
    <div className="row" style={{ justifyContent: "space-between", gap: 12 }} aria-live="polite">
      <span>Total bill{entry.vat > 0 && <span className="muted small"> with {money(entry.vat)} VAT</span>}</span>
      <strong className="num">{money(entry.total)}</strong>
    </div>
  );
}
