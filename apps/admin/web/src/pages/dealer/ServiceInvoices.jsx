import { Fragment, useEffect, useState } from "react";
import { Ban, Banknote, FileText, Pencil, Plus, Trash2, X } from "lucide-react";
import { Alert, Badge, Button, Empty, Field, Input, MoneyInput, Segmented, Select, useAction, useLoad } from "../../components/ui.jsx";
import { api } from "../../api.js";
import { AddressFinder, CarFromReg, WorkshopLookup } from "../../components/VehicleData.jsx";
import { money, shortDate, todayIso } from "../../format.js";

// Service and MOT invoices: the list, and the form to make or change one.

const STATUS = {
  unpaid: { label: "Unpaid", tone: "orange" },
  part_paid: { label: "Part paid", tone: "orange" },
  paid: { label: "Paid", tone: "green" },
  void: { label: "Void", tone: "gray" },
};

const n = (v) => Number(v) || 0;
const blankLine = (over = {}) => ({ desc: "", qty: "1", price: "", vat: true, type: "labour", ...over });
const MOT_LINE = { desc: "MOT test", qty: "1", price: "54.85", vat: false, type: "labour" };
const plate = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const VEHICLE_BLANK = { vin: "", engine_no: "", job_no: "", customer_ref: "" };

// Totals as the server works them out: VAT is 1/6 of the 20% lines.
function sums(lines) {
  let total = 0, vatGross = 0, labour = 0;
  for (const l of lines) {
    const g = n(l.qty) * n(l.price);
    total += g;
    if (l.vat) vatGross += g;
    if ((l.type || "labour") === "labour") labour += l.vat ? (g * 5) / 6 : g;
  }
  const vat = Math.round((vatGross / 6) * 100) / 100;
  labour = Math.round(labour * 100) / 100;
  return { total, vat, net: total - vat, labour, parts: total - vat - labour };
}

// A new invoice, from nothing or from a workshop booking.
export function invoiceFromBooking(b) {
  const mot = /\bmot\b/i.test(b.job || "");
  return {
    kind: mot ? "mot" : "service", invoice_date: todayIso(), customer_name: b.customer_name || "",
    customer_phone: b.phone || "", customer_email: "", customer_address: "", reg: b.reg || "",
    make_model: "", mileage: "", notes: b.notes || "", booking_id: b.id, ...VEHICLE_BLANK,
    items: mot ? [{ ...MOT_LINE }] : [blankLine({ desc: b.job || "" })],
  };
}

// From a car's page: the car and the kind of work are filled in, dated today.
export const invoiceForCar = (car, kind) => ({
  ...blankInvoice(), kind, car_id: car.id, reg: car.reg || "", make_model: car.make_model || "",
  mileage: car.mileage ? String(car.mileage) : "", items: kind === "mot" ? [{ ...MOT_LINE }] : [blankLine({ desc: "Full service" })],
});

export const blankInvoice = () => ({
  kind: "service", invoice_date: todayIso(), customer_name: "", customer_phone: "", customer_email: "",
  customer_address: "", reg: "", make_model: "", mileage: "", notes: "", booking_id: null, items: [blankLine()],
  ...VEHICLE_BLANK,
});

export function InvoiceForm({ start, editing, onDone, onCancel }) {
  const [f, setF] = useState(() => ({
    ...VEHICLE_BLANK,
    ...start,
    customer_address: Array.isArray(start.customer_address) ? start.customer_address.join("\n") : start.customer_address || "",
    items: (start.items || []).map((l) => ({ ...l, qty: String(l.qty), price: String(l.price) })),
  }));
  const [run, busy] = useAction();
  const businesses = useLoad(() => api.get("/admin/api/dealer/business-profiles"), []);
  const profiles = businesses.data?.profiles || [];
  const from = profiles.find((p) => p.id === Number(f.business_id)) || profiles.find((p) => p.is_main);
  const styles = businesses.data?.styles || {};
  const template = f.style || from?.style || "workshop";
  const previewUrl = `/admin/api/dealer/service-invoices/preview?business_id=${from?.id ?? ""}&style=${template}`;
  const noVat = !!from && !from.vat_registered;
  // A business without a VAT number can't charge VAT: its lines are all No VAT.
  useEffect(() => {
    if (noVat && f.items.some((l) => l.vat)) setF((x) => ({ ...x, items: x.items.map((l) => ({ ...l, vat: false })) }));
  }, [noVat, f.items]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setLine = (i, patch) => setF({ ...f, items: f.items.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  // Our own cars: picking one fills in the vehicle. The list follows the reg, so a stock car booked in shows as picked.
  const stock = useLoad(() => api.get("/admin/api/stock"), []);
  const cars = (stock.data || []).filter((c) => !c.sale_date && plate(c.reg));
  const picked = plate(f.reg) ? cars.find((c) => plate(c.reg) === plate(f.reg)) : undefined;
  const milesOf = (c) => (c?.mileage ? String(c.mileage) : "");
  const pickCar = (id) => {
    const c = cars.find((x) => String(x.id) === id);
    setF({ ...f, reg: c?.reg || "", make_model: c?.make_model || "", mileage: milesOf(c), vin: "", engine_no: "" });
  };
  // Typing another reg takes out what came from the stock car, so its details can't stay on someone else's invoice.
  const typeReg = (e) => {
    const reg = e.target.value;
    const left = picked && plate(reg) !== plate(picked.reg);
    setF({ ...f, reg,
      make_model: left && f.make_model === picked.make_model ? "" : f.make_model,
      mileage: left && f.mileage === milesOf(picked) ? "" : f.mileage });
  };
  // A new invoice that starts with a stock car's reg (from a booking) gets its mileage too.
  useEffect(() => {
    if (picked && !editing) setF((x) => (x.mileage ? x : { ...x, mileage: milesOf(picked) }));
  }, [picked?.id]);
  const t = sums(f.items);
  const ok = f.customer_name.trim() && f.items.length && f.items.every((l) => l.desc.trim() && n(l.qty) > 0 && l.price !== "");

  const save = async (e) => {
    e.preventDefault();
    // Kept with our own car. Its link stays on an old invoice after the car is sold, unless the reg changes.
    const car_id = picked?.id ?? (plate(f.reg) === plate(start.reg) ? start.car_id ?? null : null);
    const body = { ...f, car_id, business_id: from?.id ?? null, style: template,
      items: f.items.map((l) => ({ ...l, qty: n(l.qty), price: n(l.price).toFixed(2) })) };
    const res = await run(() => (editing
      ? api.patch(`/admin/api/dealer/service-invoices/${editing}`, body)
      : api.post("/admin/api/dealer/service-invoices", body)));
    if (res) onDone(res);
  };

  return (
    <form className="dk-sinv-form" onSubmit={save} noValidate>
      <div className="dk-sinv-form-h">
        <b>{editing ? `Change invoice ${start.invoice_no}` : "New invoice"}</b>
        <button type="button" className="dk-sinv-x" onClick={onCancel} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="dk-sinv-row">
        <Segmented ariaLabel="Kind of invoice" value={f.kind} onChange={(v) => setF({ ...f, kind: v })}
          options={[{ value: "service", label: "Service" }, { value: "mot", label: "MOT" }]} />
        <Field label="Date"><Input type="date" value={f.invoice_date} onChange={set("invoice_date")} /></Field>
        {profiles.length > 1 && (
          <Field label="From" hint={editing ? "Fixed once the invoice is made (it has that business's number)" : undefined}>
            <Select aria-label="Business the invoice is from" value={String(from?.id ?? "")} disabled={!!editing}
              onChange={(v) => setF({ ...f, business_id: Number(v) })}
              options={profiles.map((p) => ({ value: String(p.id), label: `${p.name} (${p.prefix}-)` }))} />
          </Field>
        )}
        {Object.keys(styles).length > 0 && (
          <Field label="Template" hint={<a href={previewUrl} target="_blank" rel="noreferrer">See a sample of this template</a>}>
            <Select aria-label="Invoice template" value={template} onChange={(v) => setF({ ...f, style: v })}
              options={Object.entries(styles).map(([value, label]) => ({
                value, label: value === from?.style ? `${label} (default)` : label }))} />
          </Field>
        )}
      </div>
      {noVat && <p className="small muted">{from.name} isn't VAT registered, so every line is No VAT.</p>}
      <div className="dk-sinv-grid">
        <Field label="Customer"><Input value={f.customer_name} onChange={set("customer_name")} /></Field>
        <Field label="Phone"><Input type="tel" value={f.customer_phone} onChange={set("customer_phone")} /></Field>
        <Field label="Email"><Input type="email" value={f.customer_email} onChange={set("customer_email")} /></Field>
        <Field label="Address"><textarea className="input" rows={2} value={f.customer_address} onChange={set("customer_address")} /></Field>
        <AddressFinder onPick={(lines) => setF((x) => ({ ...x, customer_address: lines.join("\n") }))} />
        <Field label="Customer ref" hint="Optional"><Input value={f.customer_ref} onChange={set("customer_ref")} /></Field>
        <Field label="Job sheet no" hint="Optional"><Input value={f.job_no} onChange={set("job_no")} /></Field>
      </div>
      <div className="dk-sinv-sub">Vehicle details</div>
      <Field label="Car from stock" hint="For a customer's own car, leave this and type the reg below."
        error={stock.error ? "Couldn't load your stock. You can still type the reg." : ""}>
        <Select value={picked ? String(picked.id) : ""} onChange={pickCar} options={[{ value: "", label: "Not a stock car" },
          ...cars.map((c) => ({ value: String(c.id), label: [c.reg, c.make_model].filter(Boolean).join(" · ") }))]} />
      </Field>
      <div className="dk-sinv-grid">
        <Field label="Reg"><Input value={f.reg} onChange={typeReg} style={{ textTransform: "uppercase" }} /></Field>
        <Field label="Make and model"><Input value={f.make_model} onChange={set("make_model")} /></Field>
        <Field label="Mileage"><Input inputMode="numeric" value={f.mileage} onChange={set("mileage")} /></Field>
        <Field label="Chassis no (VIN)" hint="Optional"><Input value={f.vin} onChange={set("vin")} style={{ textTransform: "uppercase" }} /></Field>
        <Field label="Engine no" hint="Optional"><Input value={f.engine_no} onChange={set("engine_no")} style={{ textTransform: "uppercase" }} /></Field>
      </div>
      <CarFromReg reg={f.reg} makeModel={f.make_model} onFill={(v) => setF((x) => ({ ...x, make_model: v }))} />
      <WorkshopLookup reg={f.reg} />
      <div className="dk-sinv-sub">Work carried out</div>

      <div className="dk-sinv-lines">
        <div className="dk-sinv-line dk-sinv-line-h" aria-hidden="true">
          <span>Description</span><span>Type</span><span>Qty</span><span>Price each</span><span>VAT</span><span className="r">Amount</span><span />
        </div>
        {f.items.map((l, i) => (
          <div key={i} className="dk-sinv-line">
            <Input aria-label={`Line ${i + 1} description`} placeholder="Full service, brake pads, MOT test..." value={l.desc}
              onChange={(e) => setLine(i, { desc: e.target.value })} />
            <select className="input" aria-label={`Line ${i + 1} labour or parts`} value={l.type || "labour"}
              onChange={(e) => setLine(i, { type: e.target.value })}>
              <option value="labour">Labour</option>
              <option value="parts">Parts</option>
            </select>
            <Input aria-label={`Line ${i + 1} quantity`} type="number" min="0" step="1" inputMode="decimal" value={l.qty}
              onChange={(e) => setLine(i, { qty: e.target.value })} />
            <MoneyInput aria-label={`Line ${i + 1} price each`} value={l.price} onChange={(v) => setLine(i, { price: v })} />
            <select className="input" aria-label={`Line ${i + 1} VAT`} value={l.vat ? "1" : "0"} disabled={noVat}
              onChange={(e) => setLine(i, { vat: e.target.value === "1" })}>
              <option value="1">20% VAT</option>
              <option value="0">No VAT</option>
            </select>
            <span className="num r dk-sinv-amt">{money(n(l.qty) * n(l.price))}</span>
            <button type="button" className="dk-sinv-x" disabled={f.items.length === 1}
              onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== i) })} aria-label={`Remove line ${i + 1}`}><Trash2 size={16} /></button>
          </div>
        ))}
        <div className="dk-sinv-row">
          <Button size="sm" icon={Plus} type="button" disabled={f.items.length >= 12}
            onClick={() => setF({ ...f, items: [...f.items, blankLine()] })}>Add labour</Button>
          <Button size="sm" variant="ghost" icon={Plus} type="button" disabled={f.items.length >= 12}
            onClick={() => setF({ ...f, items: [...f.items, blankLine({ type: "parts" })] })}>Add part</Button>
          <Button size="sm" variant="ghost" icon={Plus} type="button" disabled={f.items.length >= 12}
            onClick={() => setF({ ...f, items: [...f.items, { ...MOT_LINE }] })}>MOT test, no VAT</Button>
        </div>
        <p className="muted small">Prices are what the customer pays. A 20% VAT line has 1/6 of its price as VAT. The MOT test fee is usually No VAT; check with your accountant if unsure.</p>
      </div>

      <div className="dk-sinv-tot">
        <span>Labour <b className="num">{money(t.labour)}</b></span>
        <span>Parts <b className="num">{money(t.parts)}</b></span>
        <span>Sub-total <b className="num">{money(t.net)}</b></span>
        <span>VAT <b className="num">{money(t.vat)}</b></span>
        <span className="is-big">Total <b className="num">{money(t.total)}</b></span>
      </div>
      {from?.is_main && Number(t.vat) > 0 && (
        <Alert tone="warning" title="This invoice charges VAT under your dealership's VAT number">
          Service and MOT invoices aren't counted in your VAT return, but this {money(t.vat)} is normally still owed to HMRC. Check with your accountant, or set the lines to No VAT if they shouldn't have it.
        </Alert>
      )}

      <Field label="Work notes and advisories" hint="Printed under the work, e.g. replaced oil and filter, brake fluid change"><textarea className="input" rows={3} value={f.notes} onChange={set("notes")} /></Field>

      <div className="dk-sinv-row dk-sinv-end">
        <Button variant="ghost" type="button" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" type="submit" busy={busy} disabled={!ok}>{editing ? "Save invoice" : "Create invoice"}</Button>
      </div>
    </form>
  );
}

function CashForm({ inv, onDone, onCancel }) {
  const [f, setF] = useState({ amount: n(inv.owed).toFixed(2), paid_on: todayIso(), method: "Cash" });
  const [run, busy] = useAction();
  const save = async () => {
    const res = await run(() => api.post(`/admin/api/dealer/service-invoices/${inv.id}/payments`, f), { quiet: true });
    if (res) onDone();
  };
  return (
    <div className="dk-sinv-cash">
      <Field label="Amount"><MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field>
      <Field label="Paid on"><Input type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></Field>
      <Field label="How">
        <select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>
          <option>Cash</option><option>Card</option><option>Bank</option><option>Other</option>
        </select>
      </Field>
      <div className="dk-sinv-row">
        <Button size="sm" variant="primary" busy={busy} onClick={save}>Save payment</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
      <p className="muted small dk-sinv-span">This only marks the invoice paid. Service and MOT invoices aren't counted in your VAT, sales or profit. If the money went into the business's bank account, mark that line Exclude on the Bank page.</p>
    </div>
  );
}

export function InvoiceList({ load, onEdit, onChanged, table }) {
  const [cash, setCash] = useState(null);
  const [run, busy] = useAction();
  const list = load.data?.invoices || [];
  const voidIt = async (inv) => {
    if (!window.confirm(`Void invoice ${inv.invoice_no}? The number stays used.`)) return;
    if (await run(() => api.post(`/admin/api/dealer/service-invoices/${inv.id}/void`, {}))) onChanged();
  };
  const unpay = async (p) => {
    if (!window.confirm("Remove this payment?")) return;
    if (await run(() => api.del(`/admin/api/dealer/service-invoices/payments/${p.id}`), { quiet: true })) onChanged();
  };
  if (load.error && !load.data) return <Alert tone="error" title="Could not load the invoices">{load.error.message}</Alert>;
  if (!load.data) return <p className="muted small">Loading...</p>;
  if (!list.length) return <Empty icon={FileText} title="No service or MOT invoices yet">Use New invoice, or Invoice on a booking.</Empty>;
  const actions = (inv) => (
    <div className="dk-sinv-acts">
      <a className="btn btn-sm btn-ghost" href={`/admin/api/dealer/service-invoices/${inv.id}/pdf`} target="_blank" rel="noreferrer">
        <FileText size={15} /> PDF
      </a>
      {!inv.void && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onEdit(inv)}>Change</Button>}
      {!inv.void && inv.status !== "paid" && (
        <Button size="sm" variant="ghost" icon={Banknote} onClick={() => setCash(cash === inv.id ? null : inv.id)}>Mark paid</Button>
      )}
      {!inv.void && !inv.payments.length && (
        <Button size="sm" variant="ghost" icon={Ban} disabled={busy} onClick={() => voidIt(inv)}>Void</Button>
      )}
    </div>
  );
  const payments = (inv) => (
    <>
      {inv.payments.length > 0 && (
        <span className="small muted">
          {inv.payments.map((p) => (
            <span key={p.id} className="dk-sinv-pay">
              {money(p.amount)} {(p.method || "cash").toLowerCase()} {shortDate(p.paid_on)}
              <button type="button" className="dk-sinv-x sm" disabled={busy} onClick={() => unpay(p)} aria-label="Remove payment"><X size={12} /></button>
            </span>
          ))}
        </span>
      )}
      {cash === inv.id && <CashForm inv={inv} onCancel={() => setCash(null)} onDone={() => { setCash(null); onChanged(); }} />}
    </>
  );
  if (table) {
    return (
      <table className="table sv-table sv-inv">
        <thead><tr><th>No</th><th>Reg</th><th>Kind</th><th>Status</th><th className="num">Total</th></tr></thead>
        <tbody>
          {list.map((inv) => {
            const st = STATUS[inv.status] || STATUS.unpaid;
            return (
              <Fragment key={inv.id}>
                <tr className={inv.void ? "is-void" : ""}>
                  <td><b>{inv.invoice_no}</b><small>{shortDate(inv.invoice_date)}</small></td>
                  <td>{inv.reg || "No reg"}<small>{inv.customer_name}</small></td>
                  <td>{inv.kind === "mot" ? "MOT" : "Service"}
                    {inv.style && <small>{inv.style[0].toUpperCase() + inv.style.slice(1)} template</small>}
                    {!inv.main_business && <small>{inv.business_name}</small>}</td>
                  <td><Badge tone={st.tone}>{st.label}</Badge>{inv.status === "part_paid" && <small>{money(inv.owed)} due</small>}</td>
                  <td className="num">{money(inv.total)}</td>
                </tr>
                <tr className="sv-more"><td colSpan={5}>{payments(inv)}{actions(inv)}</td></tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    );
  }
  return (
    <ul className="dk-sinv-list">
      {list.map((inv) => {
        const st = STATUS[inv.status] || STATUS.unpaid;
        return (
          <li key={inv.id} className={`dk-sinv-item ${inv.void ? "is-void" : ""}`}>
            <div className="dk-sinv-main">
              <div className="dk-sinv-top">
                <b>{inv.invoice_no}</b>
                <Badge tone={inv.kind === "mot" ? "blue" : "gray"}>{inv.kind === "mot" ? "MOT" : "Service"}</Badge>
                <span className="muted small">{shortDate(inv.invoice_date)}</span>
                {!inv.main_business && <Badge tone="gray">{inv.business_name}</Badge>}
                {inv.style && <span className="muted small">{inv.style[0].toUpperCase() + inv.style.slice(1)} template</span>}
              </div>
              <span className="small">{inv.customer_name}{inv.reg && <> · <span className="dk-aft-plate">{inv.reg}</span></>}</span>
              {payments(inv)}
            </div>
            <div className="dk-sinv-side">
              <b className="num">{money(inv.total)}</b>
              <Badge tone={st.tone}>{st.label}{inv.status === "part_paid" ? ` · ${money(inv.owed)} due` : ""}</Badge>
              {actions(inv)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export const SINV_CSS = `
  .dk-sinv { padding: 0; overflow: hidden; }
  .dk-sinv-body { padding: 14px 18px 18px; display: flex; flex-direction: column; gap: 12px; }
  .dk-sinv-form { display: flex; flex-direction: column; gap: 12px; padding: 16px; border-radius: 12px; background: var(--panel-2); }
  .dk-sinv-form-h { display: flex; justify-content: space-between; align-items: center; }
  .dk-sinv-row { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; }
  .dk-sinv-end { justify-content: flex-end; }
  .dk-sinv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
  .dk-sinv-lines { display: flex; flex-direction: column; gap: 8px; }
  .dk-sinv-sub { font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); margin: 4px 0 -2px; }
  .dk-sinv-line { display: grid; grid-template-columns: minmax(0, 3fr) 92px 70px minmax(0, 1.2fr) 110px 90px 32px; gap: 8px; align-items: center; }
  .dk-sinv-line-h { font-size: 12px; color: var(--muted); }
  .dk-sinv-line .r, .dk-sinv-amt { text-align: right; }
  .dk-sinv-amt { font-weight: 500; }
  .dk-sinv-tot { display: flex; gap: 18px; justify-content: flex-end; flex-wrap: wrap; font-size: 14px; color: var(--muted); }
  .dk-sinv-tot b { color: var(--ink); margin-left: 6px; }
  .dk-sinv-tot .is-big { font-size: 16px; color: var(--ink); }
  .dk-sinv-x { width: 32px; height: 32px; border-radius: 8px; border: 0; background: transparent; color: var(--muted); display: grid; place-items: center; cursor: pointer; }
  .dk-sinv-x:hover { background: var(--surface); color: var(--ink); }
  .dk-sinv-x:disabled { opacity: .35; cursor: default; }
  .dk-sinv-x.sm { width: 20px; height: 20px; display: inline-grid; vertical-align: middle; }
  .dk-sinv-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .dk-sinv-item { display: flex; gap: 12px; justify-content: space-between; padding: 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
  .dk-sinv-item.is-void { opacity: .6; }
  .dk-sinv-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
  .dk-sinv-top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .dk-sinv-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none; }
  .dk-sinv-side > b { font-size: 16px; }
  .dk-sinv-acts { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .dk-sinv-acts a { display: inline-flex; align-items: center; gap: 6px; text-decoration: none; }
  .dk-sinv-pay { display: inline-flex; align-items: center; gap: 2px; margin-right: 10px; }
  .dk-sinv-cash { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: end; padding: 12px; margin-top: 6px; border-radius: 10px; background: var(--panel-2); }
  .dk-sinv-cash .dk-sinv-span, .dk-sinv-cash .dk-sinv-row { grid-column: 1 / -1; margin: 0; }
  @media (max-width: 700px) {
    .dk-sinv-line { grid-template-columns: minmax(0, 1fr) 92px 70px; }
    .dk-sinv-line > :first-child { grid-column: 1 / -1; }
    .dk-sinv-line-h { display: none; }
    .dk-sinv-item { flex-direction: column; }
    .dk-sinv-side { align-items: flex-start; }
    .dk-sinv-acts { justify-content: flex-start; }
    .dk-sinv-cash { grid-template-columns: minmax(0, 1fr); }
  }
`;
