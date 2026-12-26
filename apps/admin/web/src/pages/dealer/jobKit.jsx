import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle, Calendar, Camera, Car, Check, CheckCircle2, Clock, Package, Pencil, Plus, PoundSterling, Send, Trash2, UserPlus, Wallet, X,
} from "lucide-react";
import { api } from "../../api.js";
import Drawer from "../../components/Drawer.jsx";
import { Alert, Button, Field, Input, MoneyInput, Select, Textarea, useAction, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { money, shortDate, todayIso } from "../../format.js";
import { AddExpense } from "../ExpensesPage.jsx";

// Pieces the Jobs page, a car's Overview and a customer's page share (ACE's admin only).

const KIND_COLOURS = {
  MOT: "#7C5CFF", Service: "#3D8BFD", Paint: "#F0548C", "Dent removal": "#5B7CFA", Wheels: "#F2A33A",
  "Interior and trim": "#B067E8", "Parts to fit": "#2FB59A", "Tyres and brakes": "#46B7E8", Windscreen: "#93A1AC",
  Valet: "#29C2B4", "Quality check": "#E8C22E", Urgent: "#FF5C4D",
};
export const kindColour = (kind) => KIND_COLOURS[kind] || "#93A1AC";
export const Kind = ({ kind }) => <span className="ck-kind"><i style={{ background: kindColour(kind) }} />{kind}</span>;

// "2026-12-25T11:20" -> "25 Dec 2026, 11:20"
export const when = (at) => (at ? `${shortDate(at)}${at.length > 10 ? `, ${at.slice(11, 16)}` : ""}` : "");
export const pounds = (v) => (v === null || v === undefined || v === "" ? "" : money(v).replace(/\.00$/, ""));
const initials = (name = "") => name.trim().split(/[\s.@]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
export const Avatar = ({ name }) => <span className="ck-av" aria-hidden="true">{initials(name)}</span>;

const EXPENSE_TYPE = { MOT: "MOT", Valet: "Valeting", "Parts to fit": "Parts" };

// The menu's Jobs count follows this event.
const jobsChanged = () => window.dispatchEvent(new Event("jobs-changed"));

function DueText({ job }) {
  if (job.status === "done") return <span>Done {shortDate(job.done_at)}</span>;
  if (!job.due_on) return <span>No due date</span>;
  return <span className={job.late ? "ck-late" : job.due_today ? "ck-soon" : ""}>{job.due_today ? "Due today" : `Due ${shortDate(job.due_on)}`}</span>;
}

// One job in a list: a tick, its name (opens it), when it's due and its type.
export function JobRow({ job, showCar, onOpen, onChanged }) {
  const [run, busy] = useAction();
  const done = job.status === "done";
  const tick = async () => {
    const res = await run(() => api.patch(`/admin/api/dealer/jobs/${job.id}`, { status: done ? "todo" : "done" }));
    if (res) { jobsChanged(); onChanged(); }
  };
  return (
    <div className={`ck-job ${done ? "is-done" : ""}`}>
      <input type="checkbox" checked={done} disabled={busy} onChange={tick} aria-label={`Done: ${job.title}`} />
      <button type="button" onClick={() => onOpen(job.id)}>
        <b>{job.title}</b>
        <span>{showCar ? [job.reg || "No reg", job.make_model].filter(Boolean).join(" · ") : [done ? "" : job.status_label, job.note].filter(Boolean).join(" · ")}</span>
        {job.parts_note && <span className="ck-soon">{job.parts_note}</span>}
      </button>
      <span className="ck-job-meta">
        {!showCar && job.cost && <b className="num">{pounds(job.cost)}</b>}
        <DueText job={job} />
        <Kind kind={job.kind} />
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- comments

export function Comments({ on, list, onChanged }) {
  const [text, setText] = useState("");
  const [run, busy] = useAction();
  const post = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await run(() => api.post("/admin/api/dealer/notes", { ...on, body: text }))) { setText(""); onChanged(); }
  };
  const remove = async (c) => {
    if (!window.confirm("Delete this comment?")) return;
    if (await run(() => api.del(`/admin/api/dealer/notes/${c.id}`))) onChanged();
  };
  return (
    <div>
      {list.map((c) => (
        <div key={c.id} className="ck-line ck-comment">
          <Avatar name={c.author} />
          <div className="ck-text"><p><b>{c.author || "Someone"}</b> <span className="muted">{when(c.created_at)}</span></p><p className="ck-body">{c.body}</p></div>
          <button type="button" className="icon-btn" aria-label="Delete comment" disabled={busy} onClick={() => remove(c)}><X size={16} /></button>
        </div>
      ))}
      <form className="ck-post" onSubmit={post}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" />
        <Button type="submit" icon={Send} busy={busy} disabled={!text.trim()}>Post</Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- one job

const usePeople = () => useLoad(() => api.get("/admin/api/people").catch(() => []), []).data || [];
function Who({ value, onChange }) {
  const people = usePeople();
  return (
    <>
      <Input value={value} onChange={(e) => onChange(e.target.value)} list="ck-people" placeholder="A name, or a garage" />
      <datalist id="ck-people">{people.map((p) => <option key={p.email || p.name} value={p.name} />)}</datalist>
    </>
  );
}

// ---- what the Add buttons add. The same boxes are used on a new job and a saved one.

const PART_STATUSES = { order: "To order", ordered: "Ordered", arrived: "Arrived", fitted: "Fitted" };
const partStatuses = Object.entries(PART_STATUSES).map(([value, label]) => ({ value, label }));
const BLANK = {
  parts: { name: "", part_no: "", qty: "1", price: "", supplier: "", status: "order" },
  costs: { label: "", amount: "" },
  time: { hours: "", minutes: "", person: "" },
};
const minutesOf = (d) => Math.round((Number(d.hours) || 0) * 60 + (Number(d.minutes) || 0));
export const spent = (m) => [m >= 60 && `${Math.floor(m / 60)}h`, (m % 60 || !m) && `${m % 60}m`].filter(Boolean).join(" ");
const READY = { parts: (d) => !!d.name.trim(), costs: (d) => !!d.amount, time: (d) => minutesOf(d) > 0 };
const STARTED = {
  parts: (d) => !!(d.name.trim() || d.part_no.trim() || d.price || d.supplier.trim()),
  costs: (d) => !!(d.label.trim() || d.amount),
  time: (d) => minutesOf(d) > 0,
};
const toBody = (what, d) => (what === "time" ? { minutes: minutesOf(d), person: d.person } : d);
const FINISH = { parts: "Give the part a name, or clear its boxes.", costs: "Enter how much it costs, or clear its boxes." };

const PartBits = ({ part }) => (
  <span className="ck-text"><b>{part.qty > 1 ? `${part.qty} × ` : ""}{part.name}</b>
    {(part.part_no || part.supplier) && <span className="muted">{[part.part_no, part.supplier].filter(Boolean).join(" · ")}</span>}</span>
);

// Not a <form>: on a new job it sits inside one. Enter in a box still adds it.
function LineForm({ what, value, onChange, busy, onSave, label, statuses }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v?.target ? v.target.value : v });
  const ready = READY[what](value);
  const save = () => ready && !busy && onSave(toBody(what, value));
  return (
    <div className="ck-mini" onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); save(); } }}>
      {what === "parts" && (
        <>
          <Field label="Part"><Input value={value.name} onChange={set("name")} placeholder="e.g. Front brake pads" autoFocus /></Field>
          <div className="ck-two">
            <Field label="Part number"><Input value={value.part_no} onChange={set("part_no")} /></Field>
            <Field label="Supplier"><Input value={value.supplier} onChange={set("supplier")} /></Field>
            <Field label="How many"><Input type="number" min="1" max="999" inputMode="numeric" value={value.qty} onChange={set("qty")} /></Field>
            <Field label="Price each"><MoneyInput value={value.price} onChange={set("price")} /></Field>
          </div>
          <Field label="Part status"><Select value={value.status} onChange={set("status")} options={statuses} /></Field>
        </>
      )}
      {what === "costs" && (
        <>
          <Field label="What for"><Input value={value.label} onChange={set("label")} placeholder="e.g. Labour" autoFocus /></Field>
          <Field label="Cost"><MoneyInput value={value.amount} onChange={set("amount")} /></Field>
        </>
      )}
      {what === "time" && (
        <>
          <div className="ck-two">
            <Field label="Hours"><Input type="number" min="0" max="100" step="any" inputMode="decimal" value={value.hours} onChange={set("hours")} autoFocus /></Field>
            <Field label="Minutes"><Input type="number" min="0" max="59" inputMode="numeric" value={value.minutes} onChange={set("minutes")} /></Field>
          </div>
          <Field label="Who did it"><Who value={value.person} onChange={set("person")} /></Field>
        </>
      )}
      <Button type="button" variant="primary" size="sm" busy={busy} disabled={!ready} onClick={save}>{label}</Button>
    </div>
  );
}

const ADDS = [["parts", "Part", Package], ["costs", "Cost", PoundSterling], ["files", "Photos or files", Camera], ["time", "Time", Clock],
  ["person", "Person", UserPlus], ["due_on", "Due date", Calendar], ["car_id", "Vehicle", Car]];
function AddButtons({ open, onToggle, onFiles, busy, skip = [] }) {
  const { meta } = useApp();
  return (
    <div className="ck-acts">
      {ADDS.filter(([k]) => !skip.includes(k)).map(([k, label, Icon]) => (k === "files" ? (
        <label key={k} className={`btn btn-secondary btn-sm ck-file ${busy ? "is-busy" : ""}`}><Icon size={16} /><span>{label}</span>
          <input type="file" multiple disabled={busy} accept={(meta.receipt_types || []).map((x) => `.${x}`).join(",")}
            onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
        </label>
      ) : <Button key={k} type="button" size="sm" icon={Icon} aria-expanded={open(k)} onClick={() => onToggle(k)}>{label}</Button>))}
    </div>
  );
}
const asForm = (files) => { const fd = new FormData(); files.forEach((f) => fd.append("files", f)); return fd; };
const Remove = ({ what, busy, onClick }) => <button type="button" className="icon-btn" aria-label={`Remove ${what}`} disabled={busy} onClick={onClick}><X size={16} /></button>;

// Add a job (or change its name, type and note). `cars` offers a car to pick; `carId` fixes it.
export function JobForm({ carId, cars, kinds, job, kind, onClose, onSaved }) {
  const [run, busy] = useAction();
  const [tried, setTried] = useState(false);
  const [f, setF] = useState({
    car_id: carId ? String(carId) : "", title: job?.title || "", kind: job?.kind || kind || kinds[0], due_on: job?.due_on || "",
    person: job?.person || "", note: job?.note || "",
  });
  const [lines, setLines] = useState({ parts: [], costs: [], time: [], files: [] });
  const [adding, setAdding] = useState("");
  const [draft, setDraft] = useState(null);
  const [shown, setShown] = useState([]); // Person and Due date, once pressed
  const put = (k, list) => setLines((s) => ({ ...s, [k]: list }));
  const drop = (k, i) => () => put(k, lines[k].filter((_, n) => n !== i));
  const unfinished = !!adding && STARTED[adding](draft) && !READY[adding](draft);
  const toggle = (k) => {
    if (k === "person" || k === "due_on") { setShown((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k])); return; }
    if (adding && STARTED[adding](draft)) { // don't lose what's typed when another box is opened
      if (unfinished) { setTried(true); return; }
      put(adding, [...lines[adding], toBody(adding, draft)]);
    }
    setAdding(adding === k ? "" : k);
    setDraft({ ...BLANK[k], ...(k === "time" ? { person: f.person } : {}) });
  };
  const addLine = (body) => { put(adding, [...lines[adding], body]); setAdding(""); };
  const isOpen = (k) => adding === k || shown.includes(k) || !!f[k];
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v?.target ? v.target.value : v }));
  const save = async (e) => {
    e.preventDefault();
    setTried(true);
    if (!f.title.trim() || !f.car_id && !job || unfinished) return;
    const { car_id, ...rest } = f;
    const { files, ...more } = lines;
    if (adding && READY[adding](draft)) more[adding] = [...more[adding], toBody(adding, draft)]; // typed, but not pressed Add
    const res = await run(() => (job ? api.patch(`/admin/api/dealer/jobs/${job.id}`, rest)
      : api.post("/admin/api/dealer/jobs", { ...rest, ...more, car_id: Number(car_id) })));
    if (!res) return;
    if (files.length) await run(() => api.post(`/admin/api/dealer/jobs/${res.id}/files`, asForm(files)), { quiet: true });
    jobsChanged(); onSaved(res);
  };
  return (
    <Drawer title={job ? "Change job" : "Add job"} onClose={onClose}>
      <form className="stack" onSubmit={save} noValidate>
        {!carId && !job && (
          <Field label="Car" error={tried && !f.car_id ? "Pick a car" : ""}>
            <Select value={f.car_id} onChange={set("car_id")} options={[{ value: "", label: "Choose a car" },
              ...cars.map((c) => ({ value: String(c.id), label: `${[c.reg || "No reg", c.make_model].filter(Boolean).join(" · ")}${c.sold ? " (sold)" : ""}` }))]} />
          </Field>
        )}
        <Field label="What needs doing" error={tried && !f.title.trim() ? "Say what the job is" : ""}>
          <Input value={f.title} onChange={set("title")} placeholder="e.g. Front bumper stone chips" />
        </Field>
        <Field label="Type"><Select options={kinds} value={f.kind} onChange={set("kind")} /></Field>
        {job && <Field label="Due"><Input type="date" value={f.due_on} onChange={set("due_on")} /></Field>}
        {job && <Field label="Who"><Who value={f.person} onChange={set("person")} /></Field>}
        <Field label="Note"><Textarea value={f.note} onChange={set("note")} /></Field>
        {!job && (
          <div>
            <h3 className="ck-h3">Add</h3>
            <AddButtons skip={["car_id"]} busy={busy} open={isOpen} onToggle={toggle} onFiles={(x) => put("files", [...lines.files, ...x])} />
            {adding && <LineForm key={adding} what={adding} value={draft} onChange={setDraft} statuses={partStatuses}
              label={{ parts: "Add part", costs: "Add cost", time: "Add time" }[adding]} onSave={addLine} />}
            {tried && unfinished && <p className="field-error" role="alert">{FINISH[adding]}</p>}
            {(shown.includes("person") || shown.includes("due_on")) && (
              <div className="ck-mini">
                {shown.includes("person") && <Field label="Who"><Who value={f.person} onChange={set("person")} /></Field>}
                {shown.includes("due_on") && <Field label="Due"><Input type="date" value={f.due_on} onChange={set("due_on")} /></Field>}
              </div>
            )}
            <div className="ck-lines">
              {lines.parts.map((p, i) => (
                <div key={`p${i}`} className="ck-line"><PartBits part={p} /><span className="muted">{PART_STATUSES[p.status]}</span>
                  {p.price && <b className="num">{money(Number(p.price) * Number(p.qty))}</b>}<Remove what={p.name} onClick={drop("parts", i)} /></div>
              ))}
              {lines.costs.map((c, i) => (
                <div key={`c${i}`} className="ck-line"><span className="ck-text">{c.label || "Cost"}</span><b className="num">{money(c.amount)}</b><Remove what={c.label || "cost"} onClick={drop("costs", i)} /></div>
              ))}
              {lines.time.map((x, i) => (
                <div key={`t${i}`} className="ck-line"><span className="ck-text">{x.person || "Time"}</span><b className="num">{spent(x.minutes)}</b><Remove what="time" onClick={drop("time", i)} /></div>
              ))}
              {lines.files.map((x, i) => (
                <div key={`f${i}`} className="ck-line"><span className="ck-text">{x.name}</span><Remove what={x.name} onClick={drop("files", i)} /></div>
              ))}
            </div>
            <p className="small muted">Costs and part prices are notes. They count in your profit once you add the real bill.</p>
          </div>
        )}
        <div className="row row-end"><Button type="submit" variant="primary" icon={job ? Check : Plus} busy={busy}>{job ? "Save job" : "Add job"}</Button></div>
      </form>
    </Drawer>
  );
}

export function JobDrawer({ jobId, statuses, kinds, onClose, onChanged }) {
  const { meta, refresh, isAdmin } = useApp();
  const [draft, setDraft] = useState(null);
  const [part, setPart] = useState(null); // the part being changed
  const load = useLoad(() => api.get(`/admin/api/dealer/jobs/${jobId}`), [jobId]);
  const [run, busy] = useAction();
  const [adding, setAdding] = useState("");
  const [view, setView] = useState("job"); // job | edit | expense
  const job = load.data;
  const url = `/admin/api/dealer/jobs/${jobId}`;
  const act = async (fn) => {
    const res = await run(fn);
    if (res) { setAdding(""); setPart(null); load.reload(); jobsChanged(); onChanged(); }
    return res;
  };
  if (!job) return <Drawer title="Job" onClose={onClose}>{load.error ? <Alert tone="error">{load.error.message}</Alert> : <p className="muted">Loading</p>}</Drawer>;
  if (view === "edit") return <JobForm job={job} kinds={kinds} onClose={() => setView("job")} onSaved={() => { setView("job"); load.reload(); onChanged(); }} />;
  if (view === "expense") {
    return (
      <AddExpense meta={meta} cars={[{ id: job.car_id, reg: job.reg, make_model: job.make_model }]} onCancel={() => setView("job")}
        initial={{ description: `${job.title}, ${job.reg || job.make_model}`, amount: job.cost || "", car_id: String(job.car_id), expense_type: EXPENSE_TYPE[job.kind] || "Prep and repairs" }}
        onDone={async (id) => { await act(() => api.patch(url, { txn_id: id })); setView("job"); refresh(); }} />
    );
  }
  const sendFiles = (files) => files.length && act(() => api.post(`${url}/files`, asForm(files)));
  const remove = async () => {
    if (!window.confirm(`Delete "${job.title}"? Its comments and files go too. This can't be undone.`)) return;
    if (await run(() => api.del(url))) { jobsChanged(); onChanged(); onClose(); }
  };
  const done = job.status === "done";
  const toggle = (k) => {
    setPart(null);
    setAdding(adding === k ? "" : k);
    if (BLANK[k]) setDraft({ ...BLANK[k], ...(k === "time" ? { person: job.person } : {}) });
  };
  const change = (p) => {
    setAdding("");
    setPart(part === p.id ? null : p.id);
    setDraft({ name: p.name, part_no: p.part_no, qty: String(p.qty), price: p.price || "", supplier: p.supplier, status: p.status });
  };
  return (
    <Drawer title={job.title} onClose={onClose}>
      <div className="stack">
        <p className="muted ck-under">{[job.reg || "No reg", job.make_model].filter(Boolean).join(" · ")}</p>
        {job.note && <p className="ck-body">{job.note}</p>}
        <div className="ck-tiles">
          <div><span>Type</span><b><Kind kind={job.kind} /></b></div>
          <label><span>Status</span>
            <Select value={job.status} disabled={busy} onChange={(v) => act(() => api.patch(url, { status: v }))}
              options={Object.entries(statuses).map(([value, label]) => ({ value, label }))} />
          </label>
          <div><span>Due</span><b className={job.late ? "ck-late" : job.due_today ? "ck-soon" : ""}>{job.due_on ? (job.due_today ? "Today" : shortDate(job.due_on)) : "No date"}</b></div>
          <div><span>Who</span><b>{job.person || "Nobody yet"}</b></div>
          <div><span>Cost</span><b className="num">{job.cost ? money(job.cost) : "To add"}</b></div>
          <div><span>Stage</span><b>{job.stage}</b></div>
          <div><span>Parts</span><b className={job.parts_note ? "ck-soon" : ""}>{job.parts_note || (job.parts.length ? "All here" : "None")}</b></div>
          <div><span>Time</span><b className="num">{job.minutes ? spent(job.minutes) : "None"}</b></div>
        </div>
        {job.parts.length > 0 && (
          <div>
            <h3 className="ck-h3">Parts</h3>
            {job.parts.map((p) => (
              <div key={p.id}>
                <div className="ck-line ck-part">
                  <PartBits part={p} />
                  <b className="num">{p.total ? money(p.total) : <span className="muted">No price</span>}</b>
                  <Select aria-label={`Status of ${p.name}`} value={p.status} disabled={busy} options={partStatuses}
                    onChange={(v) => act(() => api.patch(`${url}/parts/${p.id}`, { status: v }))} />
                  <button type="button" className="icon-btn" aria-label={`Change ${p.name}`} aria-expanded={part === p.id} onClick={() => change(p)}><Pencil size={16} /></button>
                  <Remove what={p.name} busy={busy} onClick={() => act(() => api.del(`${url}/parts/${p.id}`))} />
                </div>
                {part === p.id && <LineForm what="parts" value={draft} onChange={setDraft} statuses={partStatuses} busy={busy} label="Save part"
                  onSave={(body) => act(() => api.patch(`${url}/parts/${p.id}`, body))} />}
              </div>
            ))}
          </div>
        )}
        {job.costs.length > 0 && (
          <div>
            <h3 className="ck-h3">Costs</h3>
            {job.costs.map((c) => (
              <div key={c.id} className="ck-line"><span className="ck-text">{c.label || "Cost"}</span><b className="num">{money(c.amount)}</b>
                <button type="button" className="icon-btn" aria-label={`Remove ${c.label || "cost"}`} disabled={busy} onClick={() => act(() => api.del(`${url}/costs/${c.id}`))}><X size={16} /></button>
              </div>
            ))}
          </div>
        )}
        {job.time.length > 0 && (
          <div>
            <h3 className="ck-h3">Time</h3>
            {job.time.map((x) => (
              <div key={x.id} className="ck-line"><span className="ck-text"><b>{x.person || "Nobody named"}</b><span className="muted">{shortDate(x.created_at)}</span></span>
                <b className="num">{spent(x.minutes)}</b><Remove what={`${spent(x.minutes)}`} busy={busy} onClick={() => act(() => api.del(`${url}/time/${x.id}`))} /></div>
            ))}
          </div>
        )}
        <p className="small muted">{job.txn_id ? "This job is in your expenses. Parts or costs added since aren't, so change the expense if the total has gone up." : "Costs and part prices are notes. They count in your profit once you add the real bill."}</p>
        <div className="ck-acts">
          <Button variant={done ? "secondary" : "primary"} icon={Check} busy={busy} onClick={() => act(() => api.patch(url, { status: done ? "todo" : "done" }))}>{done ? "Not done yet" : "Mark as done"}</Button>
          {job.txn_id ? <a className="btn btn-secondary" href={`/admin/expense/${job.txn_id}`}><Wallet size={16} /><span>Open expense</span></a>
            // A user's expense waits for approval, so the job couldn't tell it had been added and would offer it again.
            : isAdmin && <Button icon={Wallet} onClick={() => setView("expense")}>Add to expenses</Button>}
        </div>
        <div>
          <h3 className="ck-h3">Add</h3>
          <AddButtons busy={busy} open={(k) => adding === k} onToggle={toggle} onFiles={sendFiles} />
          {BLANK[adding] && <LineForm key={adding} what={adding} value={draft} onChange={setDraft} statuses={partStatuses} busy={busy}
            label={{ parts: "Add part", costs: "Add cost", time: "Add time" }[adding]} onSave={(body) => act(() => api.post(`${url}/${adding}`, body))} />}
          {adding === "car_id" && <MoveCar job={job} busy={busy} onSave={(id) => act(() => api.patch(url, { car_id: id }))} />}
          {(adding === "person" || adding === "due_on") && (
            <OneField key={adding} what={adding} start={job[adding] || ""} busy={busy} onSave={(v) => act(() => api.patch(url, { [adding]: v }))} />
          )}
        </div>
        {job.files.length > 0 && (
          <div>
            <h3 className="ck-h3">Photos and files</h3>
            {job.files.map((f) => (
              <div key={f.id} className="ck-line">
                <a className="ck-text" href={`/admin/api/dealer/jobs/files/${f.id}`} target="_blank" rel="noreferrer">{f.filename}</a>
                <button type="button" className="icon-btn" aria-label={`Remove ${f.filename}`} disabled={busy}
                  onClick={() => window.confirm(`Remove ${f.filename}?`) && act(() => api.del(`/admin/api/dealer/jobs/files/${f.id}`))}><X size={16} /></button>
              </div>
            ))}
          </div>
        )}
        <div><h3 className="ck-h3">Comments</h3><Comments on={{ job_id: job.id }} list={job.comments} onChanged={load.reload} /></div>
        <p className="small muted">Added by {job.created_by || "someone"}, {when(job.created_at)}.{done ? ` Done by ${job.done_by || "someone"}, ${when(job.done_at)}.` : ""}</p>
        <div className="row"><Button size="sm" icon={Pencil} onClick={() => setView("edit")}>Change job</Button>
          <Button size="sm" variant="danger" icon={Trash2} busy={busy} onClick={remove}>Delete job</Button></div>
      </div>
    </Drawer>
  );
}

function MoveCar({ job, busy, onSave }) {
  const cars = useLoad(() => api.get("/admin/api/cars"), []);
  const [id, setId] = useState(String(job.car_id));
  return (
    <form className="ck-mini" onSubmit={(e) => { e.preventDefault(); onSave(Number(id)); }}>
      {cars.error ? <Alert tone="error">{cars.error.message}</Alert> : (
        <Field label="Move this job to">
          <Select value={id} onChange={setId} disabled={!cars.data} options={cars.data
            ? cars.data.map((c) => ({ value: String(c.id), label: [c.reg || "No reg", c.make_model].filter(Boolean).join(" · ") })) : [{ value: id, label: "Loading cars" }]} />
        </Field>
      )}
      <Button type="submit" variant="primary" size="sm" busy={busy} disabled={id === String(job.car_id)}>Move job</Button>
    </form>
  );
}

function OneField({ what, start, busy, onSave }) {
  const [v, setV] = useState(start);
  return (
    <form className="ck-mini" onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
      {what === "person" ? <Field label="Who"><Who value={v} onChange={setV} /></Field>
        : <Field label="Due"><Input type="date" value={v} onChange={(e) => setV(e.target.value)} /></Field>}
      <Button type="submit" variant="primary" size="sm" busy={busy}>Save</Button>
    </form>
  );
}

// ---------------------------------------------------------------- printing

// Prints a plain black and white job sheet, whatever the screen's colours. Mounted only while printing.
export function JobSheet({ title, sub, jobs, showCar, onDone }) {
  const { business } = useApp();
  useEffect(() => {
    const end = () => onDone();
    window.addEventListener("afterprint", end);
    const t = setTimeout(() => window.print(), 60);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", end); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div className="print-sheet">
      <p>{business.trading_name || business.company_name}</p>
      <h1>{title}</h1>
      <p>{sub ? `${sub}. ` : ""}Printed {shortDate(todayIso())}</p>
      <table>
        <thead><tr><th>Done</th>{showCar && <th>Car</th>}<th>Job</th><th>Type</th><th>Who</th><th>Due</th></tr></thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={j.id}><td className="tick">{j.status === "done" ? "✓" : ""}</td>{showCar && <td><b>{j.reg}</b><br />{j.make_model}</td>}
              <td><b>{j.title}</b>{j.note && <><br />{j.note}</>}
                {j.parts.length > 0 && <ul>{j.parts.map((p) => <li key={p.id}>{[`${p.qty} × ${p.name}`, p.part_no, p.supplier].filter(Boolean).join(", ")} ({PART_STATUSES[p.status].toLowerCase()})</li>)}</ul>}</td><td>{j.kind}</td><td>{j.person}</td><td>{j.due_on ? shortDate(j.due_on) : ""}</td></tr>
          ))}
          {jobs.length === 0 && <tr><td colSpan={showCar ? 6 : 5}>No jobs.</td></tr>}
        </tbody>
      </table>
      <p className="sign">Checked by:</p>
    </div>, document.body);
}

export const StateIcon = ({ ok }) => (ok ? <CheckCircle2 size={21} className="ck-ok" aria-hidden="true" /> : <AlertTriangle size={21} className="ck-soon" aria-hidden="true" />);
