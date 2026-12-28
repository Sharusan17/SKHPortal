import { useState } from "react";
import { Loader2, Plus, Printer, X } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Badge, Button, Card, Input, PageHeader, Segmented, StatCard, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { plural, shortDate } from "../../format.js";
import { JobDrawer, JobForm, JobRow, JobSheet, Kind, kindColour, pounds } from "./jobKit.jsx";

const STAGE_TONE = { Sold: "green", Reserved: "orange" };

// Every job on every car: what's due today, how many of each type, and the full list.
export default function JobsPage() {
  const { version, search } = useApp();
  const [view, setView] = useState("overview");
  const [kind, setKind] = useState("");
  const [show, setShow] = useState("open");
  const [q, setQ] = useState("");
  // a job's id, or "new". ?job=12 opens that one, from an MOT reminder
  const [open, setOpen] = useState(() => Number(new URLSearchParams(window.location.search).get("job")) || null);
  const [printing, setPrinting] = useState(false);
  const load = useLoad(() => api.get("/admin/api/dealer/jobs", { show: view === "list" ? show : "open" }), [version, view, show]);
  const d = load.data;
  if (!d) return load.error ? <Alert tone="error" title="Could not load jobs">{load.error.message}</Alert> : <p className="muted"><Loader2 size={18} className="spin" /> Loading jobs</p>;

  const has = (j, term) => `${j.title} ${j.reg} ${j.reg.replace(/\s/g, "")} ${j.make_model} ${j.person} ${j.kind} ${j.parts.map((p) => `${p.name} ${p.part_no} ${p.supplier}`).join(" ")}`.toLowerCase().includes(term.trim().toLowerCase());
  const list = d.jobs.filter((j) => (!kind || j.kind === kind) && has(j, q) && has(j, search || ""));
  const due = d.jobs.filter((j) => (j.late || j.due_today) && j.status !== "done");
  const pick = (k) => { setKind(k); setShow("open"); setView("list"); window.scrollTo(0, 0); };
  const todo = [["Pre-delivery to finish", d.todo.pdi], ["Appraisals to finish", d.todo.appraisal], ["V5C missing", d.todo.v5c], ["No photos", d.todo.photos],
    ["MOT, service or tax missing", d.todo.history]];
  const shownForPrint = view === "list" ? list : d.jobs;
  return (
    <div className="stack">
      <PageHeader title="Jobs" actions={<>
        <Button icon={Printer} onClick={() => setPrinting(true)}>Print list</Button>
        <Button variant="primary" icon={Plus} onClick={() => setOpen("new")}>Add job</Button>
      </>} />
      <Segmented ariaLabel="View" value={view} onChange={(v) => { setView(v); setKind(""); }}
        options={[{ value: "overview", label: "Overview" }, { value: "list", label: "Job list" }]} />
      {load.error && <Alert tone="error" title="Showing the last loaded jobs">{load.error.message}</Alert>}

      {view === "overview" ? (
        <>
          <div className="figs ck-figs">
            {todo.map(([label, x]) => <StatCard key={label} mood="count" label={label} value={x.count} sub={x.count ? <CarLinks cars={x.cars} /> : "All done"} />)}
            <StatCard mood="count" label="Jobs without a cost" value={d.todo.no_cost} sub={d.todo.no_cost ? "Add when known" : "All added"} />
          </div>
          <h2 className="ck-h2">Open jobs by type</h2>
          <div className="ck-kinds">
            {d.by_kind.map((k) => (
              <button key={k.kind} type="button" style={{ borderTopColor: kindColour(k.kind) }} onClick={() => pick(k.kind)}>
                <b>{k.kind}</b>
                <span><span><strong className={k.stock ? "is-on" : ""}>{k.stock}</strong>In stock</span><span><strong className={k.sold ? "is-on" : ""}>{k.sold}</strong>Sold</span></span>
              </button>
            ))}
          </div>
          <Card title="Due today and overdue">
            {due.length === 0 ? <p className="muted">Nothing due today.</p> : due.map((j) => <JobRow key={j.id} job={j} showCar onOpen={setOpen} onChanged={load.reload} />)}
          </Card>
        </>
      ) : (
        <Card title={kind ? <Kind kind={kind} /> : show === "done" ? "Finished jobs" : "All open jobs"}
          actions={kind && <Button size="sm" icon={X} onClick={() => setKind("")}>Show all types</Button>}>
          <div className="row ck-find">
            <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Reg, car, job, part or person" aria-label="Find a job" />
            <Segmented ariaLabel="Show" value={show} onChange={setShow} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }]} />
          </div>
          {list.length === 0 ? <p className="muted">{d.jobs.length ? "Nothing matches." : show === "done" ? "No finished jobs yet." : "No open jobs."}</p> : (
            <div className="table-wrap">
              <table className="table ck-table">
                <thead><tr><th>Job</th><th>Type</th><th>Car</th><th>Stage</th><th>Status</th><th>Who</th><th>{show === "done" ? "Done" : "Due"}</th><th className="r">Cost</th></tr></thead>
                <tbody>
                  {list.map((j) => (
                    <tr key={j.id}>
                      <td><button type="button" className="ck-link" onClick={() => setOpen(j.id)}>{j.title}</button>{j.parts_note && <small className="ck-soon">{j.parts_note}</small>}</td>
                      <td data-l="Type"><Kind kind={j.kind} /></td>
                      <td data-l="Car"><a href={`/admin/car/${j.car_id}`}><b>{j.reg || "No reg"}</b> <span className="muted">{j.make_model}</span></a></td>
                      <td data-l="Stage"><Badge tone={STAGE_TONE[j.stage]}>{j.stage}</Badge></td>
                      <td data-l="Status">{j.status_label}</td>
                      <td data-l="Who">{j.person || <span className="muted">Nobody yet</span>}</td>
                      <td data-l={show === "done" ? "Done" : "Due"} className={j.late ? "ck-late" : j.due_today ? "ck-soon" : ""}>
                        {j.status === "done" ? shortDate(j.done_at) : j.due_today ? "Today" : shortDate(j.due_on) || <span className="muted">No date</span>}</td>
                      <td data-l="Cost" className="r num">{j.cost ? pounds(j.cost) : <span className="muted">To add</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
      {open === "new" && <JobForm cars={d.cars} kinds={d.kinds} kind={kind} onClose={() => setOpen(null)} onSaved={(j) => { load.reload(); setOpen(j.id); }} />}
      {open && open !== "new" && <JobDrawer key={open} jobId={open} statuses={d.statuses} kinds={d.kinds} onClose={() => setOpen(null)} onChanged={load.reload} />}
      {printing && <JobSheet title={kind && view === "list" ? `${kind} jobs` : "Job list"} sub={plural(shownForPrint.length, "job")} jobs={shownForPrint} showCar onDone={() => setPrinting(false)} />}
    </div>
  );
}

function CarLinks({ cars }) {
  const [all, setAll] = useState(false);
  const shown = all ? cars : cars.slice(0, 3);
  return (
    <>
      {shown.map((c, i) => <span key={c.id}>{i > 0 && ", "}<a href={`/admin/car/${c.id}`}>{c.reg}</a></span>)}
      {cars.length > shown.length && <>, <button type="button" onClick={() => setAll(true)}>{cars.length - shown.length} more</button></>}
    </>
  );
}
