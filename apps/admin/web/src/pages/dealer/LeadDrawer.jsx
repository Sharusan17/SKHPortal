import { useState } from "react";
import { CheckCircle2, FileText, Pencil, Save, Trash2, Users } from "lucide-react";
import { api } from "../../api.js";
import Drawer from "../../components/Drawer.jsx";
import { Badge, Button, Field, Input, Select, Textarea, useAction } from "../../components/ui.jsx";
import { navigate } from "../../router.js";
import { phoneError } from "./CallBacks.jsx";
import { Avatar, when } from "./jobKit.jsx";

export const leadTone = (l) => (!l.open && l.status !== "sold" ? "gray" : l.status === "reserved" || l.status === "sold" ? "green" : l.status === "closing" ? "blue" : l.status === "viewing" ? "orange" : "gray");
export const LeadBadge = ({ lead }) => <Badge tone={leadTone(lead)}>{lead.status_label}</Badge>;

// The row opens their page; Edit opens the lead itself (its status, or confirming a website reservation).
export function LeadRow({ lead, onEdit }) {
  return (
    <div className="ck-line ck-lead">
      <a className="ck-leadgo" href={`/admin/customer/${lead.customer_id}`}>
        <Avatar name={lead.name} />
        <span className="ck-text"><b>{lead.name || "No name"}</b><span className="muted">{lead.source} · {when(lead.created_at)}</span></span>
        <LeadBadge lead={lead} />
      </a>
      <Button size="sm" icon={Pencil} aria-label={`Edit the lead from ${lead.name || "no name"}`} onClick={() => onEdit(lead)}>Edit</Button>
    </div>
  );
}

// Add someone interested in a car, or see and change one. A website reservation has a Confirm button:
// the website doesn't take the £99, so someone has to ring and take it first.
export default function LeadDrawer({ lead, carId, cars, person, sources, statuses, onClose, onSaved }) {
  const [run, busy] = useAction();
  const [tried, setTried] = useState(false);
  const [f, setF] = useState({
    name: lead?.name ?? person?.name ?? "", phone: lead?.phone ?? person?.phone ?? "", email: lead?.email ?? person?.email ?? "",
    source: lead?.source || "Phone", status: lead?.status || "active", note: lead?.note || "",
    date: lead?.collect_at?.slice(0, 10) || "", time: lead?.collect_at?.slice(11, 16) || "11:00", car_id: carId ? String(carId) : "",
  });
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));
  const phoneBad = tried ? phoneError(f.phone) : "";
  const pending = lead?.web_type === "reservation" && lead.web_status === "pending";
  const save = async (extra = {}) => {
    setTried(true);
    if (!f.name.trim() || phoneError(f.phone)) return;
    const { date, time, car_id, source, ...rest } = f;
    // Status is only sent when it was changed: sending "reserved" again would confirm a website reservation.
    if (lead && rest.status === lead.status) delete rest.status;
    const body = { ...rest, ...(lead?.web_type ? {} : { source }), collect_at: date ? `${date}T${time || "11:00"}` : null, ...extra };
    const res = await run(() => (lead ? api.patch(`/admin/api/dealer/leads/${lead.id}`, body)
      : api.post("/admin/api/dealer/leads", { ...body, car_id: car_id ? Number(car_id) : null })));
    if (res) { window.dispatchEvent(new Event("inbox-changed")); onSaved(res); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete the lead from ${lead.name}? This can't be undone.`)) return;
    if (await run(() => api.del(`/admin/api/dealer/leads/${lead.id}`))) onSaved(null);
  };
  return (
    <Drawer title={lead ? (lead.web_type === "reservation" ? "Reservation" : "Lead") : "Add lead"} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        {pending && (
          <div className="ck-note">
            <p>{lead.name} asked to reserve this car on your website{lead.ref ? ` (${lead.ref})` : ""}. The website doesn&rsquo;t take the £{lead.amount}: ring them, take it, then confirm.</p>
            <Button variant="primary" size="sm" icon={CheckCircle2} busy={busy} onClick={() => save({ status: "reserved" })} type="button">Confirm reservation</Button>
          </div>
        )}
        {!lead && cars && (
          <Field label="Car"><Select value={f.car_id} onChange={set("car_id")} options={[{ value: "", label: "No car in particular" },
            ...cars.filter((c) => !c.sale_date).map((c) => ({ value: String(c.id), label: [c.reg || "No reg", c.make_model].filter(Boolean).join(" · ") }))]} /></Field>
        )}
        <Field label="Name" error={tried && !f.name.trim() ? "Enter a name" : ""}><Input value={f.name} onChange={set("name")} /></Field>
        <Field label="Phone" error={phoneBad}><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={set("email")} /></Field>
        {!lead?.web_type && <Field label="Came from"><Select options={sources} value={f.source} onChange={set("source")} /></Field>}
        <Field label="Status" hint={f.status === "reserved" && f.status !== lead?.status ? "Your website shows the car as reserved too." : undefined}>
          <Select value={f.status} onChange={set("status")} options={Object.entries(statuses).map(([value, label]) => ({ value, label }))} />
        </Field>
        <div className="ck-two">
          <Field label="Collecting on"><Input type="date" value={f.date} onChange={set("date")} /></Field>
          <Field label="At"><Input type="time" value={f.time} onChange={set("time")} /></Field>
        </div>
        <Field label="Note"><Textarea value={f.note} onChange={set("note")} /></Field>
        {lead && (
          <div className="row">
            <Button size="sm" type="button" icon={Users} onClick={() => navigate(`/admin/customer/${lead.customer_id}`)}>Open customer</Button>
            {lead.car_id && lead.open && <Button size="sm" type="button" icon={FileText} onClick={() => navigate(`/admin/invoices?car=${lead.car_id}`)}>Create Invoice</Button>}
            {!lead.web_type && <Button size="sm" type="button" variant="danger" icon={Trash2} busy={busy} onClick={remove}>Delete lead</Button>}
          </div>
        )}
        <div className="row row-end"><Button type="submit" variant="primary" icon={Save} busy={busy}>{lead ? "Save" : "Add lead"}</Button></div>
      </form>
    </Drawer>
  );
}
