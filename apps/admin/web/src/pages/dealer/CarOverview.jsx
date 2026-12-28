import { useState } from "react";
import {
  Camera, Car, Eye, FileText, Globe, Handshake, Pencil, Plus, PoundSterling, Printer, ReceiptPoundSterling, Save, ShoppingCart, Text, Wallet,
} from "lucide-react";
import { api } from "../../api.js";
import CarHistory, { missingText } from "../../components/CarHistory.jsx";
import Drawer from "../../components/Drawer.jsx";
import { Alert, Badge, Button, Card, Field, Segmented, Textarea, useAction, useLoad } from "../../components/ui.jsx";
import { detailRows } from "../../components/VehicleData.jsx";
import { useApp } from "../../context.js";
import { money, plural, shortDate } from "../../format.js";
import { Comments, JobDrawer, JobForm, JobRow, JobSheet, StateIcon, when } from "./jobKit.jsx";
import LeadDrawer, { LeadRow } from "./LeadDrawer.jsx";

// ACE's car page: who has it reserved, over the tabs, and the Overview tab. CarPanel loads `extra`
// (/api/dealer/cars/<id>) once and hands it to both.

export function ReservedBar({ extra, onChanged }) {
  const [open, setOpen] = useState(false);
  const r = extra?.reservation;
  if (!r) return null;
  const online = r.web_type === "reservation";
  const pending = online && r.web_status === "pending";
  return (
    <>
      <div className="ck-reserved">
        <Handshake size={22} aria-hidden="true" />
        <div>
          <b>Reserved for {r.name || "a customer"}</b>
          <span>
            {pending ? `Asked for on your website on ${shortDate(r.created_at)}. The £${r.amount} still needs taking: ring them, then confirm.`
              : online ? `£${r.amount} website reservation, confirmed.` : `${r.source}, ${shortDate(r.created_at)}.`}
            {r.collect_at ? ` Collecting ${when(r.collect_at)}.` : ""}
          </span>
        </div>
        <Button icon={Eye} onClick={() => setOpen(true)}>View reservation</Button>
      </div>
      {open && <LeadDrawer lead={r} carId={r.car_id} sources={extra.sources} statuses={extra.lead_statuses}
        onClose={() => setOpen(false)} onSaved={() => { setOpen(false); onChanged(); }} />}
    </>
  );
}

const SPEC = new Set(["Version", "Driven wheels", "Body", "Doors", "Seats", "Engine", "Power", "Torque", "MPG, combined", "CO2", "0 to 60 mph", "Top speed", "Electric range", "Battery"]);
const BASIC = new Set(["Gearbox", "Previous keepers", "ULEZ (guide)"]);

function Facts({ rows }) {
  return <dl className="ck-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}

function VehicleCard({ car, checks, onEdit }) {
  const [tab, setTab] = useState("Basic");
  const all = detailRows(car.vehicle_details);
  const v5c = checks?.find((c) => c.kind === "v5c")?.items.find((i) => i.key === "here")?.state;
  const miles = Number(String(car.mileage ?? "").replace(/,/g, ""));
  const rows = {
    Basic: [["First registered", shortDate(car.first_reg)], ["Mileage", miles ? miles.toLocaleString("en-GB") : car.mileage], ["Colour", car.colour],
      ["Fuel", car.fuel_type], ...all.filter(([k]) => BASIC.has(k)), ["V5C", v5c === "ok" ? <Badge tone="green">Here</Badge> : <Badge tone="orange">Not here yet</Badge>]],
    Spec: all.filter(([k]) => SPEC.has(k)),
    More: [...all.filter(([k]) => !SPEC.has(k) && !BASIC.has(k)), ["Notes", car.notes]],
  }[tab].map(([k, v]) => [k, v || <span className="muted">Not added</span>]);
  return (
    <Card title="Vehicle details" actions={<Button size="sm" icon={Pencil} onClick={onEdit}>Edit</Button>}>
      <div className="ck-sub" role="tablist" aria-label="Vehicle details">
        {["Basic", "Spec", "More"].map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {rows.length ? <Facts rows={rows} /> : <p className="muted">No spec saved yet. Check the reg on the Vehicle tab to fill it in.</p>}
    </Card>
  );
}

function DocumentsCard({ car, onAdd }) {
  const { version } = useApp();
  const docs = useLoad(() => api.get(`/admin/api/cars/${car.id}/documents`), [car.id, version]);
  return (
    <Card title="Documents" actions={<Button size="sm" icon={Plus} onClick={onAdd}>Add</Button>}>
      {docs.error && <Alert tone="error">{docs.error.message}</Alert>}
      {docs.data?.length === 0 && <p className="muted">No documents kept for this car yet.</p>}
      {(docs.data || []).map((d) => (
        <a key={d.id} className="ck-line" href={`/admin/api/documents/${d.id}/file`} target="_blank" rel="noreferrer">
          <FileText size={18} aria-hidden="true" /><span className="ck-text"><b>{d.filename}</b><span className="muted">{d.kind}</span></span>
        </a>
      ))}
    </Card>
  );
}

function CheckDrawer({ carId, list, onClose, onChanged }) {
  const [now, setNow] = useState(list);
  const [note, setNote] = useState(list.note);
  const [run, busy] = useAction();
  const send = async (body) => {
    const res = await run(() => api.patch(`/admin/api/dealer/checks/${carId}/${list.kind}`, body));
    if (res) { setNow(res); onChanged(); }
    return res;
  };
  const tick = (key, state) => {
    setNow((n) => ({ ...n, items: n.items.map((i) => (i.key === key ? { ...i, state } : i)) })); // shows at once
    send({ items: { [key]: state } }).then((res) => { if (!res) setNow(now); });
  };
  return (
    <Drawer title={now.label} onClose={onClose}>
      <div className="stack">
        <p className="muted">{now.items.filter((i) => i.state).length} of {now.total} checked{now.issues ? `, ${plural(now.issues, "problem")}` : ""}. Each tick saves by itself.</p>
        <div>
          {now.items.map((i) => (
            <div key={i.key} className="ck-line ck-check"><span className="ck-text">{i.label}</span>
              <Segmented ariaLabel={i.label} value={i.state} onChange={(v) => tick(i.key, i.state === v ? "" : v)}
                options={[{ value: "ok", label: "OK" }, { value: "issue", label: "Problem" }]} />
            </div>
          ))}
        </div>
        <Field label="Note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="row"><Button icon={Save} busy={busy} disabled={note === now.note} onClick={() => send({ note })}>Save note</Button></div>
      </div>
    </Drawer>
  );
}

const checkText = (c) => (c.complete ? `Done ${shortDate(c.done_at)}${c.by ? ` by ${c.by}` : ""}${c.issues ? `, ${plural(c.issues, "problem")}` : ""}`
  : c.done ? `${c.done} of ${c.total} checked${c.issues ? `, ${plural(c.issues, "problem")}` : ""}` : "Not started");

export function HistoryDrawer({ car, onClose }) {
  return <Drawer title="MOT, services and tax" onClose={onClose}><CarHistory carId={car.id} sold={!!car.sale_date} /></Drawer>;
}

export default function CarOverview({ car, load, money: moneyCard, onTab, history, onHistory }) {
  const [open, setOpen] = useState(null); // { job } | { lead } | { check }
  const [printing, setPrinting] = useState(false);
  const d = load.data;
  const reload = () => load.reload();
  const close = () => setOpen(null);
  const saved = () => { close(); reload(); };
  return (
    <div className="ck-cols">
      <div className="stack">
        <VehicleCard car={car} checks={d?.checks} onEdit={() => onTab("vehicle")} />
        <Card title="Tax and MOT" actions={<Button size="sm" onClick={() => onTab("vehicle")}>{car.checked_at ? "Check again" : "Check the reg"}</Button>}>
          <Facts rows={[["MOT expires", shortDate(car.mot_expiry) || <span className="muted">Not known</span>], ["Road tax due", shortDate(car.tax_due) || <span className="muted">Not known</span>]]} />
          <p className="small muted ck-gap">{car.checked_at ? `Last checked ${shortDate(car.checked_at)}.` : "Not checked yet."}</p>
        </Card>
        {moneyCard}
        <DocumentsCard car={car} onAdd={() => onTab("documents")} />
      </div>
      <div className="stack">
        {load.error && <Alert tone="error" title="Could not load this car's leads and jobs">{load.error.message} <Button size="sm" onClick={reload}>Try again</Button></Alert>}
        {!d && !load.error && <p className="muted">Loading</p>}
        {d && (
          <>
            <Card title="Leads" actions={<Button size="sm" icon={Plus} onClick={() => setOpen({ lead: null })}>Add lead</Button>}>
              {d.leads.length ? d.leads.map((l) => <LeadRow key={l.id} lead={l} onEdit={(lead) => setOpen({ lead })} />) : <p className="muted">Nobody yet. Website enquiries about this car show here too.</p>}
            </Card>
            <Card title="Inspections">
              {history && (
                <div className="ck-line"><StateIcon ok={!!history.first_reg && !history.missing} />
                  <span className="ck-text"><b>MOT, services and tax</b><span className="muted">{missingText(history)}</span></span>
                  <Button size="sm" onClick={onHistory}>{history.missing || !history.first_reg ? "Add them" : "View"}</Button>
                </div>
              )}
              {d.checks.map((c) => (
                <div key={c.kind} className="ck-line"><StateIcon ok={c.complete && !c.issues} />
                  <span className="ck-text"><b>{c.label}</b><span className="muted">{checkText(c)}</span></span>
                  <Button size="sm" onClick={() => setOpen({ check: c })}>{c.complete ? "View" : c.done ? "Carry on" : "Start"}</Button>
                </div>
              ))}
            </Card>
            <Card title="Job card" actions={<><Button size="sm" icon={Printer} onClick={() => setPrinting(true)}>Print</Button>
              <Button size="sm" variant="primary" icon={Plus} onClick={() => setOpen({ job: "new" })}>Add job</Button></>}>
              {d.jobs.length ? d.jobs.map((j) => <JobRow key={j.id} job={j} onOpen={(job) => setOpen({ job })} onChanged={reload} />) : <p className="muted">No jobs on this car.</p>}
            </Card>
            <Card title="Comments"><Comments on={{ car_id: car.id }} list={d.comments} onChanged={reload} /></Card>
            <Card title="History">
              {d.history.length === 0 ? <p className="muted">Nothing yet.</p> : (
                <ul className="ck-history">{d.history.map((h, i) => <li key={i}><span className="muted">{shortDate(h.at)}</span><b>{h.what}</b><span>{h.detail}</span></li>)}</ul>
              )}
            </Card>
          </>
        )}
      </div>
      {open && "lead" in open && <LeadDrawer lead={open.lead} carId={car.id} sources={d.sources} statuses={d.lead_statuses} onClose={close} onSaved={saved} />}
      {open?.check && <CheckDrawer carId={car.id} list={open.check} onClose={close} onChanged={reload} />}
      {open?.job === "new" && <JobForm car={car} kinds={d.kinds} onClose={close} onSaved={saved} />}
      {open?.job && open.job !== "new" && <JobDrawer key={open.job} jobId={open.job} statuses={d.statuses} kinds={d.kinds} onClose={close} onChanged={reload} />}
      {printing && <JobSheet title={`Job card: ${car.reg || "No reg"}`} sub={car.make_model} jobs={d.jobs} onDone={() => setPrinting(false)} />}
    </div>
  );
}

// Every part of the car that can be changed, one tile each: the tab it's on, and the box to go to.
const AREAS = [
  ["Vehicle details", Car, "vehicle"], ["Description", Text, "website", "description"], ["Pricing", PoundSterling, "website", "price"],
  ["Photos", Camera, "photos"], ["Documents", FileText, "documents"], ["Expenses", Wallet, "costs"],
  ["Purchase", ShoppingCart, "purchase"], ["Website", Globe, "website"], ["Sale", ReceiptPoundSterling, "sale"],
];
export function EditMenu({ onPick, onClose }) {
  return (
    <Drawer title="Edit vehicle" onClose={onClose}>
      <p className="muted">Choose what to change.</p>
      <div className="ck-areas">
        {AREAS.map(([name, Icon, tab, at]) => <button key={name} type="button" onClick={() => onPick(tab, at)}><Icon size={26} aria-hidden="true" />{name}</button>)}
      </div>
    </Drawer>
  );
}

// The price at the right of the page's heading.
export function CarPrice({ car, extra }) {
  const price = car.sale_price ?? extra?.price;
  if (price == null) return null;
  return <div className="ck-price"><strong className="num">{money(price).replace(/\.00$/, "")}</strong><span className="muted">{car.sale_date ? "Sold for" : "Website price"}</span></div>;
}
