import { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, FileText, MinusCircle, Plus, Trash2, Upload } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { plural, ukDate } from "../format.js";
import { navigate } from "../router.js";
import { Alert, Badge, Button, IconButton, Input, useAction, useLoad } from "./ui.jsx";
import "./car-history.css";

// A car's MOTs, services and road tax: one line a year, each taking a dropped file. car_history.py
// works out which years a car of its age should have.

const STATE = { ok: CheckCircle2, none: MinusCircle, later: Clock, missing: AlertTriangle, expired: AlertTriangle };

export const useHistory = (carId) => {
  const { version } = useApp();
  return useLoad(() => (carId ? api.get(`/admin/api/dealer/history/${carId}`) : Promise.resolve(null)), [carId, version]);
};

export const missingText = (h) => (!h.first_reg ? "Needs the first registered date" : h.missing ? `${h.missing} missing or out of date` : "All dealt with");

function Mark({ state }) {
  const Icon = STATE[state];
  return <Icon size={18} className={`ch-mark is-${state}`} aria-hidden="true" />;
}

function Year({ kind, row, busy, onFiles, onNone, onDelete }) {
  const [over, setOver] = useState(false);
  const word = kind === "mot" ? "MOT certificate" : "service record";
  return (
    <li className={`ch-row ${over ? "is-over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(row.year, e.dataTransfer.files); }}>
      <Mark state={row.state} />
      <b className="num">{row.year}</b>
      <span className="ch-text">
        <span className={row.state === "missing" ? "is-missing" : "muted"}>{row.text}</span>
        {row.documents.map((d) => (
          <span key={d.id} className="ch-file">
            <a href={`/admin/api/documents/${d.id}/file`} target="_blank" rel="noreferrer"><FileText size={14} /> {d.filename}</a>
            <IconButton icon={Trash2} label={`Delete ${d.filename}`} disabled={busy} onClick={() => onDelete(d)} />
          </span>
        ))}
        {row.invoices.map((i) => (
          <span key={i.id} className="ch-file">
            <a href={`/admin/api/dealer/service-invoices/${i.id}/pdf`} target="_blank" rel="noreferrer"><FileText size={14} /> {i.invoice_no}</a>
            {kind === "mot" && row.state === "missing" && <span className="muted small">Add the certificate once it passes</span>}
          </span>
        ))}
      </span>
      <span className="ch-acts">
        {row.state === "missing" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onNone([row.year], true)} aria-label={`No ${word} for ${row.year}`}>No record</Button>}
        {row.state === "none" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onNone([row.year], false)} aria-label={`Undo no record for ${row.year}`}>Undo</Button>}
        <label className={`btn btn-secondary btn-sm ch-add ${busy ? "is-busy" : ""}`}>
          <Upload size={14} /> <span>Add file</span>
          <input type="file" multiple disabled={busy} aria-label={`Add the ${row.year} ${word}`}
            onChange={(e) => { onFiles(row.year, e.target.files); e.target.value = ""; }} />
        </label>
      </span>
    </li>
  );
}

export default function CarHistory({ carId, sold = false }) {
  const load = useHistory(carId);
  const { refresh } = useApp();
  const [run, busy] = useAction();
  const [due, setDue] = useState(null); // the road tax date being typed
  const h = load.data;
  if (!h) return load.error ? <Alert tone="error">{load.error.message}</Alert> : <p className="muted">Loading</p>;

  const act = async (fn) => {
    const res = await run(fn);
    if (res) { load.reload(); refresh(); }
    return res;
  };
  const at = `/admin/api/dealer/history/${carId}`;
  const files = (kind) => (year, list) => {
    if (!list?.length || busy) return;
    const fd = new FormData();
    [...list].forEach((f) => fd.append("files", f));
    act(() => api.post(`${at}/${kind}/${year}`, fd));
  };
  const none = (kind) => (years, on) => act(() => api.post(`${at}/${kind}/none`, { years, none: on }));
  const remove = (d) => {
    if (window.confirm(`Delete ${d.filename}? This can't be undone.`)) act(() => api.del(`/admin/api/documents/${d.id}`));
  };
  const tax = async (body) => { if (await act(() => api.post(`${at}/tax`, body))) setDue(null); };
  const taxDate = due ?? h.tax.due ?? "";

  const part = (kind, title, note) => {
    const missing = h[kind].filter((r) => r.state === "missing").map((r) => r.year);
    return (
      <section className="ch-part" aria-label={title}>
        <header>
          <h3>{title}</h3>
          {missing.length > 0 && <Badge tone="orange">{missing.length} missing</Badge>}
          <span className="ch-acts">
            {missing.length > 1 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => none(kind)(missing, true)}>No record for the rest</Button>}
            {!sold && <Button size="sm" icon={Plus} onClick={() => navigate(`/admin/aftersales?car=${carId}&kind=${kind}`)}>Create invoice</Button>}
          </span>
        </header>
        <p className="muted small">{note}</p>
        {h[kind].length > 0 && (
          <ul>{h[kind].map((r) => <Year key={r.year} kind={kind} row={r} busy={busy} onFiles={files(kind)} onNone={none(kind)} onDelete={remove} />)}</ul>
        )}
      </section>
    );
  };
  const firstMot = h.first_reg ? Number(h.first_reg.slice(0, 4)) + 3 : null;
  return (
    <div className="ch">
      {load.error && <Alert tone="error">{load.error.message}</Alert>}
      {!h.first_reg && <Alert tone="info" title="When was it first registered?">Add the date on the car's Vehicle tab, and the years it needs show here.</Alert>}
      {part("mot", "MOT", !firstMot ? "One a year, from three years old."
        : h.mot.length ? `One a year from ${firstMot}, when it turned three. Drop a file on a year to add it.` : `Not due yet. The first is due in ${firstMot}.`)}
      {part("service", "Services", "One a year from its first birthday. An invoice made here counts for the year you make it.")}
      <section className="ch-part" aria-label="Road tax">
        <header><h3>Road tax</h3>{h.tax.state === "missing" && <Badge tone="orange">Missing</Badge>}{h.tax.state === "expired" && <Badge tone="red">Ran out</Badge>}</header>
        <div className="ch-row ch-tax">
          <Mark state={h.tax.state} />
          <span className="ch-text">
            <span className="muted">{h.tax.state === "none" ? "Not taxed (SORN or trade plates)" : h.tax.due ? `${h.tax.state === "expired" ? "Ran out" : "Runs out"} ${ukDate(h.tax.due)}` : "No date saved"}</span>
            <a className="small" href="https://www.gov.uk/check-vehicle-tax" target="_blank" rel="noreferrer">Check it free on GOV.UK</a>
          </span>
          <span className="ch-acts">
            {h.tax.state === "none" ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => tax({ none: false })}>Undo</Button> : (
              <>
                <Input type="date" aria-label="Road tax runs out" value={taxDate} onChange={(e) => setDue(e.target.value)} />
                <Button size="sm" disabled={busy || !due || due === h.tax.due} onClick={() => tax({ due })}>Save</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => tax({ none: true })}>Not taxed</Button>
              </>
            )}
          </span>
        </div>
      </section>
    </div>
  );
}
