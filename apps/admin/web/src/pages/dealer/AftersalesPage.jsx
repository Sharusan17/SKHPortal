import { useState } from "react";
import { Check, FileText, Play, Plus, ReceiptText, RotateCcw, Trash2, Wrench } from "lucide-react";
import { Alert, Badge, Button, Field, Input, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { shortDate, todayIso } from "../../format.js";
import { AFT_CSS, ColumnState, phoneError, useSaver } from "./CallBacks.jsx";
import BusinessProfiles from "./BusinessProfiles.jsx";
import { InvoiceForm, InvoiceList, SINV_CSS, blankInvoice, invoiceFromBooking } from "./ServiceInvoices.jsx";

const STATUS = {
  booked: { label: "Booked", tone: "gray" },
  in: { label: "In workshop", tone: "blue" },
  done: { label: "Done", tone: "green" },
};

// Next moves for a booking, by its current status.
const MOVES = {
  booked: [["in", "Start job", Play], ["done", "Done", Check]],
  in: [["done", "Done", Check], ["booked", "Back to booked", RotateCcw]],
  done: [["booked", "Reopen", RotateCcw]],
};

const DAYS_WINDOW = 60;

// "2026-12-03" -> "Thu 3 Dec"
function dayLabel(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

/* ---------- services (bookings) ---------- */

function BookingForm({ onSave, onCancel }) {
  const blank = { date: todayIso(), time: "", customer: "", phone: "", reg: "", job: "", notes: "" };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!f.date) next.date = "Pick a date";
    if (!f.time) next.time = "Pick a time";
    if (!f.customer.trim()) next.customer = "Enter the customer's name";
    if (!f.job.trim()) next.job = "Say what the job is";
    const pe = phoneError(f.phone);
    if (pe) next.phone = pe;
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    const ok = await onSave({
      date: f.date,
      time: f.time,
      customer_name: f.customer.trim(),
      phone: f.phone.trim(),
      reg: f.reg.trim().toUpperCase(),
      job: f.job.trim(),
      notes: f.notes.trim(),
    });
    setSaving(false);
    if (ok) onCancel();
  }

  return (
    <form className="dk-aft-form" onSubmit={submit} noValidate>
      <b className="dk-aft-formtitle">New booking</b>
      <div className="dk-aft-grid2">
        <Field label="Date" error={errors.date}><Input type="date" value={f.date} onChange={set("date")} /></Field>
        <Field label="Time" error={errors.time}><Input type="time" value={f.time} onChange={set("time")} /></Field>
      </div>
      <Field label="Customer" error={errors.customer}><Input value={f.customer} onChange={set("customer")} /></Field>
      <div className="dk-aft-grid2">
        <Field label="Phone" error={errors.phone}><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Reg"><Input value={f.reg} onChange={set("reg")} style={{ textTransform: "uppercase" }} /></Field>
      </div>
      <Field label="Job" error={errors.job}><Input placeholder="Service, MOT, tyres..." value={f.job} onChange={set("job")} /></Field>
      <Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={set("notes")} /></Field>
      <div className="dk-aft-row">
        <Button size="sm" variant="ghost" onClick={onCancel} type="button">Cancel</Button>
        <Button size="sm" variant="primary" busy={saving} icon={Plus} type="submit">Add booking</Button>
      </div>
    </form>
  );
}

function ServicesColumn({ load, showForm, onToggleForm, onSave, onMove, onRemove, onInvoice, invoiceOf }) {
  const list = load.data?.bookings || [];
  const groups = [];
  for (const b of list) {
    const last = groups[groups.length - 1];
    if (last && last.date === b.date) last.items.push(b);
    else groups.push({ date: b.date, items: [b] });
  }
  return (
    <section className="card dk-aft-col">
      <header className="dk-aft-colhead">
        <h2>Services</h2>
        <Button size="sm" icon={showForm ? undefined : Plus} onClick={onToggleForm}>
          {showForm ? "Close" : "Book"}
        </Button>
      </header>
      <div className="dk-aft-body">
        {showForm && <BookingForm onSave={onSave} onCancel={onToggleForm} />}
        {load.error && load.data && <Alert tone="error">{load.error.message}</Alert>}
        <ColumnState load={load} empty={!list.length && "No bookings from today on. Use Book to add one."}>
          {groups.map((g) => (
            <div key={g.date} className="dk-aft-group">
              <div className="dk-aft-day">{dayLabel(g.date)}</div>
              {g.items.map((b) => {
                const st = STATUS[b.status] || STATUS.booked;
                return (
                  <div key={b.id} className="dk-aft-item">
                    <div className="dk-aft-main">
                      <div className="dk-aft-t">{b.job}</div>
                      <div className="dk-aft-sub">
                        {b.time} · {b.customer_name}
                        {b.reg && <> · <span className="dk-aft-plate">{b.reg.toUpperCase()}</span></>}
                      </div>
                      {b.phone && <div className="dk-aft-sub"><span className="dk-aft-phone">{b.phone}</span></div>}
                      {b.notes && <div className="dk-aft-sub">{b.notes}</div>}
                      <div className="dk-aft-actions">
                        {(MOVES[b.status] || []).map(([to, label, Icon]) => (
                          <Button key={to} size="sm" variant="ghost" icon={Icon} onClick={() => onMove(b, to, label)}>
                            {label}
                          </Button>
                        ))}
                        {invoiceOf(b.id)
                          ? <span className="dk-aft-inv"><FileText size={14} /> {invoiceOf(b.id)}</span>
                          : <Button size="sm" variant="ghost" icon={ReceiptText} onClick={() => onInvoice(b)}>Invoice</Button>}
                        <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove booking" onClick={() => onRemove(b)} />
                      </div>
                    </div>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                );
              })}
            </div>
          ))}
        </ColumnState>
      </div>
    </section>
  );
}

/* ---------- MOT reminders ---------- */

// Ring shows days left out of 30: red under 14 days or expired, orange otherwise.
function Ring({ days }) {
  const expired = days < 0;
  const color = expired || days < 14 ? "#A3221B" : "#EA580C";
  const deg = expired ? 360 : Math.min(1, days / 30) * 360;
  return (
    <div className={`dk-aft-ring ${expired ? "is-expired" : ""}`}
      style={{ background: `conic-gradient(${color} ${deg}deg, var(--w-soft, #ECEBE6) 0deg)` }}
      aria-label={expired ? "MOT expired" : `${days} days left`}>
      <span>{expired ? "expired" : `${days}d`}</span>
    </div>
  );
}

function MotsColumn({ load, onRemind }) {
  const list = (load.data?.mots || []).slice().sort((a, b) => a.days - b.days);
  return (
    <section className="card dk-aft-col">
      <header className="dk-aft-colhead">
        <h2>MOT reminders</h2>
        <span className="dk-aft-muted">Next {DAYS_WINDOW} days</span>
      </header>
      <div className="dk-aft-body">
        {load.error && load.data && <Alert tone="error">{load.error.message}</Alert>}
        <ColumnState load={load} empty={!list.length && `No MOTs running out in the next ${DAYS_WINDOW} days.`}>
          {list.map((m) => {
            const stock = m.owner === "stock";
            return (
              <div key={m.car_id} className="dk-aft-item">
                <Ring days={m.days} />
                <div className="dk-aft-main">
                  <div className="dk-aft-t">
                    {stock ? "Stock car" : (m.buyer_name || "Customer")}
                    {stock && <span className="dk-aft-tag">Stock</span>}
                  </div>
                  <div className="dk-aft-sub">
                    <span className="dk-aft-plate">{m.reg}</span> · {m.make_model}
                  </div>
                  <div className={`dk-aft-sub ${m.days < 0 ? "dk-aft-late" : ""}`}>
                    runs out {shortDate(m.mot_expiry)}
                  </div>
                  {!stock && m.buyer_phone && (
                    <div className="dk-aft-sub"><span className="dk-aft-phone">{m.buyer_phone}</span></div>
                  )}
                </div>
                {m.reminded_at ? (
                  <span className="dk-aft-sent">Reminded {shortDate(m.reminded_at)}</span>
                ) : (
                  <Button size="sm" onClick={() => onRemind(m)}>Mark reminded</Button>
                )}
              </div>
            );
          })}
        </ColumnState>
        <p className="dk-aft-note">Send the reminder by text or call, then mark it here.</p>
      </div>
    </section>
  );
}

/* ---------- page ---------- */

export default function AftersalesPage() {
  const { version, isAdmin } = useApp();
  const save = useSaver();
  const bookings = useLoad(() => api.get("/admin/api/dealer/bookings"), [version]);
  const mots = useLoad(() => api.get("/admin/api/dealer/mots", { days: DAYS_WINDOW }), [version]);
  const [showBook, setShowBook] = useState(false);
  const invoices = useLoad(() => api.get("/admin/api/dealer/service-invoices"), [version]);
  const [form, setForm] = useState(null); // { start, editing } while making or changing an invoice
  const byBooking = {};
  for (const inv of invoices.data?.invoices || []) if (inv.booking_id && !inv.void) byBooking[inv.booking_id] = inv.invoice_no;
  const openForm = (start, editing = null) => {
    setForm({ start, editing });
    setTimeout(() => document.getElementById("dk-sinv")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const moveBooking = (b, to, label) =>
    save(() => api.patch(`/admin/api/dealer/bookings/${b.id}`, { status: to }), `${label}: ${b.customer_name}`);

  const removeBooking = (b) => {
    if (!window.confirm(`Remove the ${b.job} booking for ${b.customer_name}? It cannot be undone.`)) return;
    save(() => api.del(`/admin/api/dealer/bookings/${b.id}`), "Booking removed");
  };

  const remind = (m) =>
    save(() => api.post(`/admin/api/dealer/mots/${m.car_id}/reminded`, {}), `Marked reminded: ${m.reg}`);

  return (
    <div className="dk-aft">
      <style>{AFT_CSS}</style>
      <style>{SINV_CSS + `
        .dk-aft-inv { display: inline-flex; align-items: center; gap: 4px; font-size: 12.5px; font-weight: 500; color: var(--green); padding: 0 6px; }
      `}</style>

      <div className="dk-aft-head">
        <span className="dk-aft-chip" aria-hidden="true"><Wrench size={22} /></span>
        <div>
          <h1>Services and MOT</h1>
          <p>Workshop bookings, MOTs running out, and invoices for the work.</p>
        </div>
      </div>

      <div className="dk-aft-cols">
        <ServicesColumn
          load={bookings}
          showForm={showBook}
          onToggleForm={() => setShowBook((v) => !v)}
          onSave={(body) => save(() => api.post("/admin/api/dealer/bookings", body), "Booking added")}
          onMove={moveBooking}
          onRemove={removeBooking}
          onInvoice={(b) => openForm(invoiceFromBooking(b))}
          invoiceOf={(id) => byBooking[id]}
        />
        <MotsColumn load={mots} onRemind={remind} />
      </div>

      <section className="card dk-sinv" id="dk-sinv">
        <header className="dk-aft-colhead">
          <h2>Service and MOT invoices</h2>
          {!form && <Button size="sm" icon={Plus} onClick={() => openForm(blankInvoice())}>New invoice</Button>}
        </header>
        <div className="dk-sinv-body">
          {form && (
            <InvoiceForm key={form.editing ?? "new"} start={form.start} editing={form.editing}
              onCancel={() => setForm(null)} onDone={() => { setForm(null); invoices.reload(); }} />
          )}
          <InvoiceList load={invoices} onChanged={invoices.reload} onEdit={(inv) => openForm(inv, inv.id)} />
        </div>
      </section>

      {isAdmin && <BusinessProfiles />}
    </div>
  );
}
