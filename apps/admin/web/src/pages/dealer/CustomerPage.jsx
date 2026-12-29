import { useRef, useState } from "react";
import {
  ArrowLeft, CalendarDays, Car, Globe, Handshake, KeyRound, Loader2, Mail, MessageCircle, Pencil, Phone, Plus, ReceiptPoundSterling, Save, Send, StickyNote, Trash2, UserPlus,
} from "lucide-react";
import { api } from "../../api.js";
import Drawer from "../../components/Drawer.jsx";
import { Alert, Badge, Button, Card, Field, Input, Textarea, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { money, shortDate, todayIso } from "../../format.js";
import { navigate } from "../../router.js";
import { photoUrl } from "../stock/CarPhotos.jsx";
import { SignaturePreview } from "../UsersPage.jsx";
import { phoneError } from "./CallBacks.jsx";
import { firstName, waNumber } from "./InboxPage.jsx";
import { pounds, when } from "./jobKit.jsx";
import LeadDrawer, { LeadBadge } from "./LeadDrawer.jsx";

const ICONS = { email: Mail, whatsapp: MessageCircle, diary: CalendarDays, note: StickyNote, call: Phone, website: Globe, lead: UserPlus, invoice: ReceiptPoundSterling, handover: KeyRound, collection: KeyRound };

function CarLine({ car, sub, price, badge, onClick }) {
  const inside = (
    <>
      <span className="ck-pic">{car.photo_id ? <img src={photoUrl(car.photo_id)} alt="" loading="lazy" /> : <Car size={28} aria-hidden="true" />}</span>
      <span className="ck-text"><b>{car.make_model || "Car"}</b><span className="muted">{[car.reg, sub].filter(Boolean).join(" · ")}</span>
        <span className="ck-car-foot">{price && <strong className="num">{pounds(price)}</strong>}{badge}</span></span>
    </>
  );
  return onClick ? <button type="button" className="ck-line ck-car" onClick={onClick}>{inside}</button>
    : <a className="ck-line ck-car" href={`/admin/car/${car.id}`}>{inside}</a>;
}

// Asks first, then deletes. ACE does it from the customer's page, the other from its Customers list.
export const deleteCustomer = (c) => window.confirm(`Delete ${c.name}? Their contact details, leads, notes, messages and call backs go for good. ${
  c.invoices.length ? "Their invoices and sold cars are kept for your records. " : ""}This can't be undone.`)
  && api.del(`/admin/api/dealer/people/${c.id}`);

// One customer: everything about them on the left, what's planned and what has happened on the right.
export default function CustomerPage({ customerId }) {
  const { version, refresh } = useApp();
  const load = useLoad(() => api.get(`/admin/api/dealer/people/${customerId}`), [customerId, version]);
  const stock = useLoad(() => api.get("/admin/api/stock"), [version]);
  const [open, setOpen] = useState(null); // "edit" | { lead }
  const [write, setWrite] = useState("note");
  const [run, busy] = useAction();
  const p = load.data;
  const back = <a href="/admin/customers" className="btn btn-ghost btn-sm ck-back"><ArrowLeft size={16} /><span>Customers</span></a>;
  if (!p) {
    return <div className="stack"><div>{back}</div>{load.error ? <Alert tone="error">{load.error.message}</Alert> : <p className="muted"><Loader2 size={18} className="spin" /> Loading</p>}</div>;
  }
  const act = async (fn) => { const res = await run(fn); if (res) { load.reload(); } return res; };
  const tick = (x, done) => act(() => api.patch(`/admin/api/dealer/${x.kind === "call" ? "calls" : "notes"}/${x.id}`, { done }));
  const remove = (x) => window.confirm(x.sent ? "Take this message out of their history? It doesn't unsend it." : "Delete this note?") && act(() => api.del(`/admin/api/dealer/notes/${x.id}`));
  const startCall = () => { setWrite("call"); document.getElementById("ck-write")?.scrollIntoView({ block: "center", behavior: "smooth" }); };
  const latest = p.leads.find((l) => l.open && l.car_id);
  return (
    <div className="stack">
      <div>{back}</div>
      <div className="page-head ck-head">
        <div><h1>{p.name}</h1><p className="muted">{[p.bought ? "Bought from you" : "Not bought yet", p.last_seen && `last seen ${shortDate(p.last_seen)}`].filter(Boolean).join(", ")}</p></div>
        <div className="page-actions">
          <Button variant="danger" icon={Trash2} busy={busy} onClick={async () => { if (await run(() => deleteCustomer(p))) navigate("/admin/customers"); }}>Delete customer</Button>
          <Button icon={Pencil} onClick={() => setOpen("edit")}>Edit</Button>
          <Button icon={Phone} onClick={startCall}>Add call back</Button>
          <Button variant="primary" icon={ReceiptPoundSterling} onClick={() => navigate(`/admin/invoices${latest ? `?car=${latest.car_id}` : ""}`)}>New invoice</Button>
        </div>
      </div>
      <div className="ck-cols is-narrow">
        <div className="stack">
          <Card title="Leads" actions={<Button size="sm" icon={Plus} onClick={() => setOpen({ lead: null })}>Add lead</Button>}>
            {p.leads.length === 0 && <p className="muted">No leads.</p>}
            {p.leads.map((l) => <CarLine key={l.id} car={l.car || { make_model: "No car in particular" }} sub={l.source} price={l.car?.price}
              badge={<><LeadBadge lead={l} /><span className="muted">{shortDate(l.created_at)}</span></>} onClick={() => setOpen({ lead: l })} />)}
          </Card>
          <Card title="Contact details">
            <dl className="ck-facts">
              {[["Phone", p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>], ["Email", p.email && <a href={`mailto:${p.email}`}>{p.email}</a>], ["Address", p.address], ["Best time to call", p.best_time]]
                .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || <span className="muted">Not added</span>}</dd></div>)}
            </dl>
          </Card>
          {p.deal && (
            <Card title={`Money${p.deal.car.make_model ? `, ${p.deal.car.make_model}` : ""}`}>
              <dl className="ck-facts">
                <div><dt>Car price</dt><dd className="num">{p.deal.price ? money(p.deal.price) : "Not set"}</dd></div>
                {p.deal.kind === "invoice" && <>
                  <div><dt>Paid so far</dt><dd className="num">{money(p.deal.paid)}</dd></div>
                  <div className="is-total"><dt>Left to pay</dt><dd className="num">{money(p.deal.owed)}</dd></div>
                </>}
              </dl>
              {p.deal.kind === "reservation" && <p className="small muted ck-gap">Reserved. What they pay shows here once there&rsquo;s an invoice.</p>}
            </Card>
          )}
          <Card title="Cars bought">
            {p.cars.length === 0 && <p className="muted">None yet.</p>}
            {p.cars.map((c) => <CarLine key={c.car_id} car={c.car} price={c.car.price} badge={c.sale_date && <span className="muted">Sold {shortDate(c.sale_date)}</span>} />)}
          </Card>
          <Card title="Invoices">
            {p.invoices.length === 0 && <p className="muted">None yet.</p>}
            {p.invoices.map((i) => (
              <a key={i.id} className="ck-line" href={`/admin/api/invoices/${i.id}/pdf`} target="_blank" rel="noreferrer">
                <span className="ck-text"><b>{i.invoice_no}</b><span className="muted">{shortDate(i.invoice_date)}</span></span>
                {i.void ? <Badge>Void</Badge> : Number(i.owed) > 0 ? <Badge tone="orange">{pounds(i.owed)} owed</Badge> : <Badge tone="green">Paid</Badge>}
                <b className="num">{pounds(i.total)}</b>
              </a>
            ))}
          </Card>
        </div>
        <div className="stack">
          <WriteBox key={p.id} person={p} what={write} setWhat={setWrite} onSaved={load.reload} />
          <h2 className="ck-h2">Planned</h2>
          {p.planned.length === 0 && !p.deal && <p className="muted">Nothing planned.</p>}
          <ul className="ck-time is-planned">
            {p.planned.map((x) => (
              <Entry key={`${x.kind}${x.id}`} kind={x.kind}>
                {x.kind === "diary" || x.kind === "call" ? (
                  <label className="ck-tick"><input type="checkbox" checked={false} disabled={busy} onChange={() => tick(x, true)} />
                    <span><b>{x.title}</b><span className={x.at < `${todayIso()}T00:00` ? "ck-late" : "muted"}>{when(x.at)}{x.by ? ` · ${x.by}` : ""}</span></span></label>
                ) : <><b>{x.title}</b><span className="muted">{when(x.at)}</span></>}
              </Entry>
            ))}
            {p.deal && (
              <li><i><Handshake size={18} aria-hidden="true" /></i><div className="ck-deal">
                {p.deal.car.photo_id && <img src={photoUrl(p.deal.car.photo_id)} alt="" />}
                <div><Badge tone="orange">{p.deal.kind === "invoice" ? "Waiting for payment" : "Deal in progress"}</Badge><b>{p.deal.car.make_model}</b>
                  <span className="muted">{[p.deal.car.reg, p.deal.car.mileage && `${Number(String(p.deal.car.mileage).replace(/,/g, "")).toLocaleString("en-GB")} miles`, p.deal.car.colour].filter(Boolean).join(" · ")}</span></div>
              </div></li>
            )}
          </ul>
          <h2 className="ck-h2">History</h2>
          {p.history.length === 0 && <p className="muted">Nothing yet.</p>}
          <ul className="ck-time">
            {p.history.map((x, i) => (
              <Entry key={`${x.kind}${x.id}${i}`} kind={x.kind} onDelete={x.kind === "note" || x.kind === "diary" || (x.sent && x.sent !== "email") ? () => remove(x) : null} busy={busy}>
                {x.kind === "diary" || x.kind === "call" ? (
                  <label className="ck-tick"><input type="checkbox" checked disabled={busy} onChange={() => tick(x, false)} /><span><b>{x.title}</b><span className="muted">{when(x.at)}{x.by ? ` · ${x.by}` : ""}</span></span></label>
                ) : <><b className={x.kind === "note" || x.kind === "whatsapp" ? "ck-body is-plain" : ""}>{x.title}</b>{x.detail && <span className="ck-body">{x.detail}</span>}
                  <span className="muted">{[x.kind === "note" ? "Note" : SENT[x.sent], when(x.at), x.by, x.amount && pounds(x.amount)].filter(Boolean).join(" · ")}</span></>}
              </Entry>
            ))}
          </ul>
        </div>
      </div>
      {open === "edit" && <EditPerson person={p} onClose={() => setOpen(null)} onSaved={(id) => { setOpen(null); refresh(); navigate(`/admin/customer/${id}`); }} />}
      {open && open !== "edit" && <LeadDrawer lead={open.lead} person={p} carId={open.lead?.car_id} cars={stock.data || []} sources={p.sources} statuses={p.lead_statuses}
        onClose={() => setOpen(null)} onSaved={(res) => {
          setOpen(null);
          // Deleting someone's only lead leaves nothing to show; a changed phone or email moves the page.
          if (!res && p.leads.length === 1 && !p.bought) navigate("/admin/customers");
          else if (res && open.lead && res.customer_id !== customerId && !p.bought && p.leads.length === 1) navigate(`/admin/customer/${res.customer_id}`);
          else load.reload();
        }} />}
    </div>
  );
}

function Entry({ kind, onDelete, busy, children }) {
  const Icon = ICONS[kind] || StickyNote;
  return (
    <li><i><Icon size={18} aria-hidden="true" /></i>
      <div>{children}{onDelete && <button type="button" className="icon-btn" aria-label="Delete note" disabled={busy} onClick={onDelete}><Trash2 size={15} /></button>}</div></li>
  );
}

const WRITE = [["note", "Note", StickyNote], ["diary", "Diary", CalendarDays], ["call", "Call", Phone], ["email", "Email", Mail], ["whatsapp", "WhatsApp", MessageCircle]];
const SENT = { email: "Email sent", email_app: "Opened in an email app", whatsapp: "Opened in WhatsApp" };

function WriteBox({ person, what, setWhat, onSaved }) {
  const [text, setText] = useState("");
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState("17:00");
  const [run, busy] = useAction();
  const save = async (e) => {
    e.preventDefault();
    const due_at = `${date}T${time}`;
    const res = await run(() => (what === "call"
      ? api.post("/admin/api/dealer/calls", { name: person.name, phone: person.phone || undefined, reason: text.trim() || "Follow up", due_at })
      : api.post("/admin/api/dealer/notes", { customer_id: person.id, body: text, ...(what === "diary" ? { due_at } : {}) })));
    if (res) { setText(""); onSaved(); }
  };
  const label = { note: `Write a note about ${person.name}`, diary: "What's happening, e.g. test drive", call: "What the call is about" }[what];
  return (
    <section className="card" id="ck-write">
      <div className="ck-sub" role="tablist" aria-label="Add">
        {WRITE.map(([id, name, Icon]) => <button key={id} type="button" role="tab" aria-selected={what === id} onClick={() => setWhat(id)}><Icon size={16} aria-hidden="true" />{name}</button>)}
      </div>
      {what === "email" || what === "whatsapp" ? <MessageForm key={what} how={what} person={person} onSaved={onSaved} /> : <form className="stack" onSubmit={save}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={label} aria-label={label} />
        {what !== "note" && (
          <div className="ck-two"><Field label="Date"><Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Time"><Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></Field></div>
        )}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <Button type="submit" variant="primary" icon={Save} busy={busy} disabled={what !== "call" && !text.trim()}>{{ note: "Save note", diary: "Add to diary", call: "Add call back" }[what]}</Button>
        </div>
      </form>}
    </section>
  );
}

// An email or a WhatsApp. Email goes from here once it's set up on Railway; until then it opens their own email app.
function MessageForm({ how, person, onSaved }) {
  const { site, me } = useApp();
  const sign = me?.signature || site?.reply_name || "";
  const made = !!me?.signature_made && !!person.can_email; // put under the email as it's sent, with the logo
  const start = `Hi ${firstName(person.name) || "there"},\n\n${how === "email" && !made ? `\n\n${sign}` : ""}`;
  const [subject, setSubject] = useState("");
  const [text, setText] = useState(start);
  const [run, busy] = useAction();
  const once = useRef(crypto.randomUUID()); // the same email pressed twice is only sent once
  const going = useRef(false);
  const change = (put) => (e) => { once.current = crypto.randomUUID(); put(e.target.value); };
  const phone = waNumber(person.phone);
  const wa = how === "whatsapp";
  const app = !wa && !person.can_email;
  if (wa ? !phone : !person.email) {
    return <p className="muted">{wa ? (person.phone ? "Their phone number isn't a UK one WhatsApp can open. Change it with Edit." : "Add their phone number with Edit to message them.") : "Add their email address with Edit to email them."}</p>;
  }
  const save = async (e) => {
    e.preventDefault();
    if (going.current) return;
    going.current = true;
    // Opened first, while the click still counts: browsers block a window opened later.
    if (wa) window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text.trim())}`, "_blank", "noopener");
    const res = await run(() => api.post(`/admin/api/dealer/people/${person.id}/messages`,
      { how: app ? "email_app" : how, body: text, ...(wa ? {} : { subject, once: once.current }) }));
    going.current = false;
    // Kept first, then opened: a webmail opens in this tab and would stop it being saved.
    if (res && app) {
      const link = Object.assign(document.createElement("a"), {
        href: `mailto:${person.email}?subject=${encodeURIComponent(subject.trim())}&body=${encodeURIComponent(text.trim().replace(/\n/g, "\r\n"))}` });
      document.body.append(link);
      link.click();
      link.remove();
    }
    if (res) { once.current = crypto.randomUUID(); setSubject(""); setText(start); onSaved(); }
  };
  return (
    <form className="stack" onSubmit={save}>
      <p className="small muted">To {wa ? person.phone : person.email}.{" "}
        {wa ? "WhatsApp opens with this ready, and you press send there." : app ? "This opens your own email app with it filled in."
          : person.reply_to ? `Their reply goes to ${person.reply_to}.` : ""}</p>
      {!wa && <Field label="Subject"><Input value={subject} maxLength={200} onChange={change(setSubject)} /></Field>}
      <Field label="Message"><Textarea rows={7} maxLength={4000} value={text} onChange={change(setText)} /></Field>
      {!wa && (made ? <SignaturePreview hint="Added under your message when it's sent." />
        : <p className="small muted">Your signature is added for you.{!me?.signature_made && <> <a href="/admin/users">Change your signature</a></>}</p>)}
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <Button type="submit" variant="primary" icon={wa ? MessageCircle : app ? Mail : Send} busy={busy}
          disabled={!text.trim() || text.trim() === start.trim() || (!wa && !subject.trim())}>{wa ? "Open WhatsApp" : app ? "Open email app" : "Send email"}</Button>
      </div>
    </form>
  );
}

function EditPerson({ person, onClose, onSaved }) {
  const [run, busy] = useAction();
  const [tried, setTried] = useState(false);
  const [f, setF] = useState({ name: person.name, phone: person.phone, email: person.email, address: person.address, best_time: person.best_time });
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    setTried(true);
    if (!f.name.trim() || phoneError(f.phone)) return;
    const res = await run(() => api.patch(`/admin/api/dealer/people/${person.id}`, f));
    if (res) onSaved(res.id);
  };
  return (
    <Drawer title="Contact details" onClose={onClose}>
      <form className="stack" onSubmit={save} noValidate>
        <Field label="Name" error={tried && !f.name.trim() ? "Enter a name" : ""}><Input value={f.name} onChange={set("name")} /></Field>
        <Field label="Phone" error={tried ? phoneError(f.phone) : ""}><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
        <Field label="Address"><Textarea value={f.address} onChange={set("address")} /></Field>
        <Field label="Best time to call"><Input value={f.best_time} onChange={set("best_time")} placeholder="e.g. After 17:00" /></Field>
        <p className="small muted">Invoices keep the details that were printed on them.</p>
        <div className="row row-end"><Button type="submit" variant="primary" icon={Save} busy={busy}>Save</Button></div>
      </form>
    </Drawer>
  );
}
