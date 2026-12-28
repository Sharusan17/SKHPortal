import { useEffect, useState } from "react";
import { ArrowRight, Check, FileText, Play, Plus, ReceiptText, RotateCcw, Trash2, Wrench } from "lucide-react";
import { Alert, Badge, Button, Card, Field, Input, PageHeader, Select, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { shortDate, todayIso } from "../../format.js";
import { AFT_CSS, ColumnState, phoneError, useSaver } from "./CallBacks.jsx";
import BusinessProfiles from "./BusinessProfiles.jsx";
import { InvoiceForm, InvoiceList, SINV_CSS, blankInvoice, invoiceForCar, invoiceFromBooking } from "./ServiceInvoices.jsx";
import Drawer from "../../components/Drawer.jsx";
import "../../ace/services.css";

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
  const { version } = useApp();
  const stock = useLoad(() => api.get("/admin/api/stock"), [version]);
  const cars = (stock.data || []).filter((c) => !c.sale_date && c.reg);
  const [car, setCar] = useState("");
  // Our own car: its reg goes in, and "Stock car" where a customer's name would be, unless one is typed.
  const pickCar = (id) => {
    const next = cars.find((c) => String(c.id) === id);
    const last = cars.find((c) => String(c.id) === car);
    setCar(next ? id : "");
    setF((s) => ({ ...s,
      reg: next ? next.reg : s.reg === last?.reg ? "" : s.reg,
      customer: next ? s.customer.trim() || "Stock car" : s.customer === "Stock car" ? "" : s.customer }));
  };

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
      <Field label="Car from stock" hint="For a customer's own car, leave this and type the reg below."
        error={stock.error ? "Couldn't load your stock. You can still type the reg." : ""}>
        <Select value={car} onChange={pickCar} options={[{ value: "", label: "Not a stock car" },
          ...cars.map((c) => ({ value: String(c.id), label: [c.reg, c.make_model].filter(Boolean).join(" · ") }))]} />
      </Field>
      <Field label="Customer" error={errors.customer}><Input value={f.customer} onChange={set("customer")} /></Field>
      <div className="dk-aft-grid2">
        <Field label="Phone" error={errors.phone}><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Reg"><Input value={f.reg} onChange={(e) => { setCar(""); set("reg")(e); }} style={{ textTransform: "uppercase" }} /></Field>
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
                    {m.days < 0 ? "ran out" : "runs out"} {shortDate(m.mot_expiry)}
                  </div>
                  {!stock && m.buyer_phone && (
                    <div className="dk-aft-sub"><span className="dk-aft-phone">{m.buyer_phone}</span></div>
                  )}
                </div>
                {m.job_id ? (
                  <a className="btn btn-secondary btn-sm" href={`/admin/jobs?job=${m.job_id}`}>Open job</a>
                ) : m.reminded_at ? (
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

/* ---------- ACE's layout ---------- */

function AceJobs({ load, onMove, onRemove, onInvoice, invoiceOf }) {
  const list = load.data?.bookings || [];
  if (!load.data) return <Card><ColumnState load={load} /></Card>;
  return (
    <>
      {load.error && <Alert tone="error">{load.error.message}</Alert>}
      <div className="sv-cols">
        {Object.entries(STATUS).map(([key, st]) => {
          const jobs = list.filter((b) => (STATUS[b.status] ? b.status : "booked") === key);
          return (
            <section key={key} className="card">
              <header><h3>{st.label}</h3><b>{jobs.length}</b></header>
              {!jobs.length && <p className="muted">{key === "booked" ? "No bookings from today on. Use New booking to add one." : "Nothing here."}</p>}
              {jobs.map((b) => {
                const [main, ...more] = MOVES[key];
                const inv = invoiceOf(b.id);
                return (
                  <div key={b.id} className="sv-job">
                    <div className="sv-job-top"><b>{b.job}</b><small>{dayLabel(b.date)}, {b.time}</small></div>
                    <p>{b.reg && `${b.reg.toUpperCase()} · `}{b.customer_name}{b.phone && <> · <span className="dk-aft-phone">{b.phone}</span></>}</p>
                    {b.notes && <p>{b.notes}</p>}
                    <div className="sv-acts">
                      {key !== "done" && <Button size="sm" icon={ArrowRight} onClick={() => onMove(b, main[0], main[1])}>{main[1]}</Button>}
                      {inv ? <span className="dk-aft-inv"><FileText size={14} /> {inv}</span>
                        : <Button size="sm" variant={key === "done" ? "secondary" : "ghost"} icon={ReceiptText} onClick={() => onInvoice(b)}>Invoice</Button>}
                      {(key === "done" ? [main] : more).map(([to, label, Icon]) => (
                        <Button key={to} size="sm" variant="ghost" icon={Icon} onClick={() => onMove(b, to, label)}>{label}</Button>
                      ))}
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove booking" onClick={() => onRemove(b)} />
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}

function AceMots({ load, onRemind }) {
  const list = (load.data?.mots || []).slice().sort((a, b) => a.days - b.days);
  return (
    <Card title="MOT reminders" actions={<span className="muted small">Next {DAYS_WINDOW} days</span>}>
      {load.error && load.data && <Alert tone="error">{load.error.message}</Alert>}
      <ColumnState load={load} empty={!list.length && `No MOTs running out in the next ${DAYS_WINDOW} days.`}>
        <table className="table sv-table">
          <thead><tr><th>Reg</th><th>Customer</th><th>Runs out</th><th aria-label="Reminder" /></tr></thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.car_id}>
                <td>{m.reg}<small>{m.make_model}</small></td>
                <td>{m.owner === "stock" ? "Stock car" : (m.buyer_name || "Customer")}
                  {m.owner !== "stock" && m.buyer_phone && <small className="dk-aft-phone">{m.buyer_phone}</small>}</td>
                <td>
                  <Badge tone={m.days < 14 ? "red" : m.days < 31 ? "orange" : "gray"}>{shortDate(m.mot_expiry)}</Badge>
                  <small>{m.days < 0 ? "expired" : m.days === 1 ? "1 day left" : `${m.days} days left`}</small>
                </td>
                <td>{m.job_id ? <a className="btn btn-secondary btn-sm" href={`/admin/jobs?job=${m.job_id}`}>Open job</a>
                  : m.reminded_at ? <Badge tone="green">Reminded {shortDate(m.reminded_at)}</Badge>
                  : <Button size="sm" icon={Check} onClick={() => onRemind(m)}>Mark reminded</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ColumnState>
      <p className="muted small">Send the reminder by text or call, then mark it here.</p>
    </Card>
  );
}

/* ---------- page ---------- */

export default function AftersalesPage() {
  const { version, site } = useApp();
  const ace = site?.business === "ace";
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

  // "Create invoice" on a car's page: ?car=12&kind=service opens the form with that car filled in.
  useEffect(() => {
    const ask = new URLSearchParams(window.location.search);
    const id = Number(ask.get("car"));
    if (!id) return;
    window.history.replaceState({}, "", window.location.pathname);
    save(async () => {
      const car = (await api.get("/admin/api/stock")).find((c) => c.id === id);
      if (!car) throw new Error("That car isn't in the stock book any more.");
      openForm(invoiceForCar(car, ask.get("kind") === "mot" ? "mot" : "service"));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveBooking = (b, to, label) =>
    save(() => api.patch(`/admin/api/dealer/bookings/${b.id}`, { status: to }), `${label}: ${b.customer_name}`);

  const removeBooking = (b) => {
    if (!window.confirm(`Remove the ${b.job} booking for ${b.customer_name}? It cannot be undone.`)) return;
    save(() => api.del(`/admin/api/dealer/bookings/${b.id}`), "Booking removed");
  };

  const remind = (m) =>
    save(() => api.post(`/admin/api/dealer/mots/${m.car_id}/reminded`, {}), `Marked reminded: ${m.reg}`);

  if (ace) {
    const close = () => setShowBook(false);
    return (
      <div className="dk-aft sv">
        <style>{AFT_CSS}</style>
        <style>{SINV_CSS}</style>
        <PageHeader title="Services and MOT" subtitle="Workshop bookings, MOTs running out, and invoices for the work." actions={<>
          <Button size="sm" icon={Plus} onClick={() => setShowBook(true)}>New booking</Button>
          <Button variant="primary" icon={Plus} onClick={() => openForm(blankInvoice())}>New invoice</Button>
        </>} />
        {showBook && (
          <Drawer title="New booking" onClose={close}>
            <BookingForm onCancel={close} onSave={(body) => save(() => api.post("/admin/api/dealer/bookings", body), "Booking added")} />
          </Drawer>
        )}
        {form && (
          <section className="card" id="dk-sinv">
            <InvoiceForm key={form.editing ?? "new"} start={form.start} editing={form.editing}
              onCancel={() => setForm(null)} onDone={() => { setForm(null); invoices.reload(); }} />
          </section>
        )}
        <AceJobs load={bookings} onMove={moveBooking} onRemove={removeBooking}
          onInvoice={(b) => openForm(invoiceFromBooking(b))} invoiceOf={(id) => byBooking[id]} />
        <div className="sv-two">
          <AceMots load={mots} onRemind={remind} />
          <Card title="Service and MOT invoices">
            <InvoiceList table load={invoices} onChanged={invoices.reload} onEdit={(inv) => openForm(inv, inv.id)} />
          </Card>
        </div>
        <BusinessProfiles addOnTop />
      </div>
    );
  }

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

      <BusinessProfiles />
    </div>
  );
}
