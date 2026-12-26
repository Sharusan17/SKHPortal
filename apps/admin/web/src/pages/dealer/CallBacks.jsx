import { useState } from "react";
import { CalendarClock, Check, Phone, Plus, Trash2 } from "lucide-react";
import { Alert, Button, Empty, Field, Input, useLoad, useToast } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { shortDate, todayIso } from "../../format.js";

// Call backs (now on the Customers page) and the pieces the Services and MOT page shares with them.

export const AFT_CSS = `
        .dk-aft { display: flex; flex-direction: column; gap: 20px; }
        .dk-aft-head { display: flex; gap: 14px; align-items: center; }
        .dk-aft-chip { width: 44px; height: 44px; border-radius: 14px; background: #B45309; color: #fff;
          display: grid; place-items: center; flex: none; }
        .dk-aft-head h1 { font-size: 26px; }
        .dk-aft-head p { margin: 2px 0 0; color: var(--muted); font-size: 14px; }
        .dk-aft-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; align-items: start; }
        @media (max-width: 960px) { .dk-aft-cols { grid-template-columns: minmax(0, 1fr); } }
        .dk-aft-col { padding: 0; overflow: hidden; min-width: 0; }
        .dk-aft-colhead { display: flex; justify-content: space-between; align-items: center; gap: 10px;
          padding: 14px 18px; background: var(--warn-bg, #FDF5E8); border-bottom: 1px solid rgba(180, 83, 9, .15); }
        .dk-aft-colhead h2 { font-size: 16px; }
        .dk-aft-body { padding: 14px 18px 18px; display: flex; flex-direction: column; gap: 12px; }
        .dk-aft-stack { display: flex; flex-direction: column; gap: 10px; }
        .dk-aft-muted { color: var(--muted); font-size: 13px; margin: 0; }
        .dk-aft-count { font-size: 13px; font-weight: 500; color: var(--muted); }
        .dk-aft-count.is-late { color: var(--red); font-weight: 600; }
        .dk-aft-group { display: flex; flex-direction: column; gap: 8px; }
        .dk-aft-day { font-size: 13px; font-weight: 600; color: var(--ink); margin-top: 4px; }
        .dk-aft-item { display: flex; gap: 12px; align-items: flex-start; padding: 12px; min-width: 0;
          border: 1px solid var(--border); border-radius: 12px; background: var(--surface); }
        .dk-aft-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .dk-aft-t { font-size: 14px; font-weight: 500; color: var(--ink); overflow-wrap: anywhere; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
        .dk-aft-sub { font-size: 12.5px; color: var(--muted); overflow-wrap: anywhere; }
        .dk-aft-late { color: var(--red); font-weight: 600; }
        .dk-aft-tag { font-size: 11px; font-weight: 600; padding: 1px 6px; border-radius: 6px; background: var(--panel-2); color: var(--muted); }
        .dk-aft-plate { display: inline-block; font-size: 11.5px; font-weight: 600; letter-spacing: .04em; padding: 0 6px;
          border: 1px solid var(--ink); border-radius: 4px; color: var(--ink); background: var(--w-card, #fff); }
        .dk-aft-phone { user-select: text; -webkit-user-select: text; color: var(--ink); font-variant-numeric: tabular-nums; }
        .dk-aft-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
        .dk-aft-done .dk-aft-t { text-decoration: line-through; color: var(--muted); }
        .dk-aft-tick { width: 34px; height: 34px; border-radius: 50%; flex: none; display: grid; place-items: center;
          background: var(--panel-2); color: var(--ink); }
        .dk-aft-tick.is-done { background: var(--green-bg); color: var(--green); }
        .dk-aft-tick.is-late { background: var(--red-bg); color: var(--red); }
        .dk-aft-ring { width: 46px; height: 46px; border-radius: 50%; flex: none; display: grid; place-items: center; }
        .dk-aft-ring span { width: 36px; height: 36px; border-radius: 50%; background: var(--surface); display: grid; place-items: center;
          font-size: 12px; font-weight: 600; color: var(--ink); font-variant-numeric: tabular-nums; }
        .dk-aft-ring.is-expired span { color: var(--red); font-size: 10px; }
        .dk-aft-sent { font-size: 12px; font-weight: 600; color: var(--green); white-space: nowrap; flex: none; }
        .dk-aft-form { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 12px; background: var(--panel-2); }
        .dk-aft-formtitle { font-size: 14px; }
        .dk-aft-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        @media (max-width: 600px) { .dk-aft-grid2 { grid-template-columns: minmax(0, 1fr); } }
        .dk-aft-row { display: flex; gap: 8px; justify-content: flex-end; }
        .dk-aft-note { font-size: 12.5px; color: var(--muted); padding: 10px 12px; background: var(--panel-2); border-radius: 10px; margin: 0; }
        @media (max-width: 600px) {
          .dk-aft { min-width: 0; gap: 16px; }
          .dk-aft-head { align-items: flex-start; }
          .dk-aft-head > div { min-width: 0; }
          .dk-aft-head h1 { font-size: 22px; overflow-wrap: anywhere; }
          .dk-aft-colhead { flex-wrap: wrap; padding: 12px 14px; }
          .dk-aft-body { padding: 12px 14px 14px; }
          .dk-aft-item { flex-wrap: wrap; padding: 10px; }
          .dk-aft-main { flex: 1 1 160px; }
          .dk-aft-item > .dk-aft-sent, .dk-aft-item > .badge { flex: none; }
          .dk-aft-note { overflow-wrap: anywhere; }
          .dk-aft-row { flex-wrap: wrap; }
          .dk-aft-row .btn { flex: 1 1 auto; }
        }
        @media (max-width: 900px) {
          .dk-aft .btn, .dk-aft .btn-sm { min-height: 40px; }
          .dk-aft .input { min-height: 40px; min-width: 0; }
        }
      `;

// "2026-12-03T17:00" -> "3 Dec 2026 at 17:00"
function dueLabel(dueAt) {
  return `${shortDate(dueAt)} at ${dueAt.slice(11, 16)}`;
}

// Phone numbers are optional. When given, they need at least 10 digits and only phone characters.
export function phoneError(phone) {
  const p = (phone || "").trim();
  if (!p) return "";
  if (!/^[+()\d\s-]+$/.test(p) || p.replace(/\D/g, "").length < 10) {
    return "Enter a phone number with at least 10 digits";
  }
  return "";
}

// Runs a save and reports the outcome. Returns true when it worked.
export function useSaver() {
  const toast = useToast();
  const { refresh } = useApp();
  return async (fn, successMessage) => {
    try {
      await fn();
      if (successMessage) toast("success", successMessage);
      refresh();
      return true;
    } catch (e) {
      toast("error", e.message);
      return false;
    }
  };
}

export function ColumnState({ load, empty, children }) {
  if (load.loading && !load.data) return <p className="dk-aft-muted">Loading...</p>;
  if (load.error && !load.data) {
    return (
      <div className="dk-aft-stack">
        <Alert tone="error" title="Could not load">{load.error.message}</Alert>
        <div><Button size="sm" onClick={load.reload}>Try again</Button></div>
      </div>
    );
  }
  if (empty) return <Empty icon={CalendarClock}>{empty}</Empty>;
  return children;
}

/* ---------- call backs ---------- */

function CallForm({ onSave, onCancel }) {
  const [f, setF] = useState({ who: "", phone: "", reason: "", date: todayIso(), time: "17:00" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const next = {};
    if (!f.who.trim()) next.who = "Enter who to call";
    const pe = phoneError(f.phone);
    if (pe) next.phone = pe;
    if (!f.date) next.date = "Pick a date";
    if (!f.time) next.time = "Pick a time";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    const ok = await onSave({
      name: f.who.trim(),
      phone: f.phone.trim(),
      reason: f.reason.trim(),
      due_at: `${f.date}T${f.time}`,
    });
    setSaving(false);
    if (ok) onCancel();
  }

  return (
    <form className="dk-aft-form" onSubmit={submit} noValidate>
      <b className="dk-aft-formtitle">Add a call back</b>
      <Field label="Who" error={errors.who}><Input value={f.who} onChange={set("who")} /></Field>
      <Field label="Phone" error={errors.phone}><Input type="tel" value={f.phone} onChange={set("phone")} /></Field>
      <Field label="What about"><Input value={f.reason} onChange={set("reason")} /></Field>
      <div className="dk-aft-grid2">
        <Field label="Date" error={errors.date}><Input type="date" value={f.date} onChange={set("date")} /></Field>
        <Field label="Time" error={errors.time}><Input type="time" value={f.time} onChange={set("time")} /></Field>
      </div>
      <div className="dk-aft-row">
        <Button size="sm" variant="ghost" onClick={onCancel} type="button">Cancel</Button>
        <Button size="sm" variant="primary" busy={saving} icon={Plus} type="submit">Add call back</Button>
      </div>
    </form>
  );
}

function CallsColumn({ load, onSave, onDone, onRemove }) {
  const all = load.data?.calls || [];
  // Open calls first, soonest first; done ones after.
  const list = all.slice().sort((a, b) => Number(a.done) - Number(b.done) || (a.due_at < b.due_at ? -1 : 1));
  const open = all.filter((c) => !c.done).length;
  const late = all.some((c) => !c.done && c.late);
  const [showForm, setShowForm] = useState(false);
  return (
    <section className="card dk-aft-col">
      <header className="dk-aft-colhead">
        <h2>Call backs</h2>
        <span className={`dk-aft-count ${late ? "is-late" : ""}`}>{open} to do</span>
      </header>
      <div className="dk-aft-body">
        {load.error && load.data && <Alert tone="error">{load.error.message}</Alert>}
        <ColumnState load={load} empty={!list.length && "No call backs. Add one below."}>
          {list.map((c) => (
            <div key={c.id} className={`dk-aft-item ${c.done ? "dk-aft-done" : ""}`}>
              <span className={`dk-aft-tick ${c.done ? "is-done" : c.late ? "is-late" : ""}`} aria-hidden="true">
                {c.done ? <Check size={16} /> : <Phone size={16} />}
              </span>
              <div className="dk-aft-main">
                <div className="dk-aft-t">{c.name}</div>
                {c.phone && <div className="dk-aft-sub"><span className="dk-aft-phone">{c.phone}</span></div>}
                {c.reason && <div className="dk-aft-sub">{c.reason}</div>}
                {c.done ? (
                  <div className="dk-aft-sub">Done</div>
                ) : (
                  <div className={`dk-aft-sub ${c.late ? "dk-aft-late" : ""}`}>
                    {dueLabel(c.due_at)}{c.late ? " · overdue" : ""}
                  </div>
                )}
                <div className="dk-aft-actions">
                  {!c.done && <Button size="sm" variant="ghost" icon={Check} onClick={() => onDone(c)}>Done</Button>}
                  <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove call back" onClick={() => onRemove(c)} />
                </div>
              </div>
            </div>
          ))}
        </ColumnState>
        {showForm
          ? <CallForm onSave={onSave} onCancel={() => setShowForm(false)} />
          : <Button size="sm" icon={Plus} onClick={() => setShowForm(true)}>Add a call back</Button>}
      </div>
    </section>
  );
}

// ACE: the same call backs as a table card. The page holds whether the form is open, so its
// own "Add a call back" button can open it too.
function CallsTable({ load, onSave, onDone, onRemove, showForm, setShowForm }) {
  const all = load.data?.calls || [];
  const list = all.slice().sort((a, b) => Number(a.done) - Number(b.done) || (a.due_at < b.due_at ? -1 : 1));
  const open = all.filter((c) => !c.done).length;
  const late = all.some((c) => !c.done && c.late);
  return (
    <section className="card ace-cb" id="call-backs">
      <header className="ace-cb-head">
        <h2>Call backs</h2>
        <span className={`ace-cb-count ${late ? "is-late" : ""}`}>{open} to do</span>
        <Button size="sm" icon={Plus} onClick={() => setShowForm((v) => !v)}>Add a call back</Button>
      </header>
      {load.error && load.data && <Alert tone="error">{load.error.message}</Alert>}
      {showForm && <CallForm onSave={onSave} onCancel={() => setShowForm(false)} />}
      <ColumnState load={load} empty={!list.length && "No call backs. Add one above."}>
        <div className="ace-cb-row head" aria-hidden="true"><span>Who</span><span>What about</span><span>When</span><span /></div>
        {list.map((c) => (
          <div key={c.id} className={`ace-cb-row ${c.done ? "is-done" : ""}`}>
            <div className="ace-cb-who">
              <b>{c.name}</b>
              {c.phone && <span className="ace-cb-phone">{c.phone}</span>}
            </div>
            <div className="ace-cb-what">{c.reason}</div>
            <div className={`ace-cb-when ${!c.done && c.late ? "is-late" : ""}`}>
              {c.done ? "Done" : dueLabel(c.due_at)}
              {!c.done && c.late && <span className="ace-cb-tag">Overdue</span>}
            </div>
            <div className="ace-cb-acts">
              {!c.done && <Button size="sm" variant="ghost" icon={Check} onClick={() => onDone(c)}>Done</Button>}
              <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove call back" onClick={() => onRemove(c)} />
            </div>
          </div>
        ))}
      </ColumnState>
    </section>
  );
}

// The call backs list with its own loading and saving, for any page.
export function CallBacksPanel({ showForm, setShowForm }) {
  const { version, site } = useApp();
  const save = useSaver();
  const calls = useLoad(() => api.get("/admin/api/dealer/calls"), [version]);
  const markCallDone = (c) =>
    save(() => api.patch(`/admin/api/dealer/calls/${c.id}`, { done: true }), `Call with ${c.name} ticked off`);
  const removeCall = (c) => {
    if (!window.confirm(`Remove the call back for ${c.name}? It cannot be undone.`)) return;
    save(() => api.del(`/admin/api/dealer/calls/${c.id}`), "Call back removed");
  };
  const addCall = (body) => save(() => api.post("/admin/api/dealer/calls", body), "Call back added");
  const Panel = site?.business === "ace" ? CallsTable : CallsColumn;
  return <Panel load={calls} onSave={addCall} onDone={markCallDone} onRemove={removeCall}
    showForm={showForm} setShowForm={setShowForm} />;
}
