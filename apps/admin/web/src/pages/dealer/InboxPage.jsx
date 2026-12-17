import { useState } from "react";
import { Car, Check, ExternalLink, Inbox, Mail, MessageCircle, Phone, RotateCcw, X } from "lucide-react";
import { Alert, Button, Empty, Segmented, useLoad, useToast } from "../../components/ui.jsx";
import { api } from "../../api.js";

// Website inbox: valuations, after-sale requests, car enquiries and £99 reservations sent from the
// ACE Prestige Motors website. Read from the website's own tables; only their status changes here.

const KINDS = [
  { value: "all", label: "All" },
  { value: "valuation", label: "Valuations" },
  { value: "aftersale", label: "After sale" },
  { value: "car", label: "Car enquiries" },
  { value: "reservation", label: "Reservations" },
  { value: "general", label: "General" },
];
const SHOW = [
  { value: "open", label: "New" },
  { value: "done", label: "Handled" },
  { value: "all", label: "Everything" },
];
const TONE = { valuation: "#0E7490", aftersale: "#7C3AED", car: "#B45309", reservation: "#15803D", general: "#475569" };

const CSS = `
  .ib { display: flex; flex-direction: column; gap: 18px; }
  .ib-head { display: flex; gap: 14px; align-items: center; }
  .ib-chip { width: 44px; height: 44px; border-radius: 14px; background: #0E7490; color: #fff; display: grid; place-items: center; flex: none; }
  .ib-head h1 { font-size: 26px; }
  .ib-head p { margin: 2px 0 0; color: var(--muted); font-size: 14px; }
  .ib-bar { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; justify-content: space-between; }
  .ib-kinds { display: flex; gap: 6px; flex-wrap: wrap; }
  .ib-kind { display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--surface); font: 500 13px var(--font, inherit); color: var(--ink); cursor: pointer; }
  .ib-kind.on { background: var(--ink); border-color: var(--ink); color: #fff; }
  .ib-kind b { font-size: 11px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #0E7490; color: #fff; display: inline-grid; place-items: center; }
  .ib-list { display: flex; flex-direction: column; gap: 10px; }
  .ib-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 14px; padding: 16px 18px; border: 1px solid var(--border);
    border-radius: 12px; background: var(--surface); }
  .ib-item.is-done { opacity: .72; }
  @media (max-width: 760px) { .ib-item { grid-template-columns: minmax(0, 1fr); } }
  .ib-top { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .ib-tag { font-size: 11.5px; font-weight: 700; letter-spacing: .03em; padding: 2px 8px; border-radius: 6px; color: #fff; background: var(--tone); }
  .ib-name { font-weight: 600; font-size: 15px; color: var(--ink); }
  .ib-when { font-size: 12.5px; color: var(--muted); }
  .ib-state { font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: var(--panel-2); color: var(--muted); }
  .ib-msg { margin: 8px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14px; color: var(--ink); line-height: 1.5; }
  .ib-pics { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .ib-pics a { display: block; width: 88px; height: 66px; border-radius: 8px; overflow: hidden; border: 1px solid var(--border); background: var(--panel-2); transition: transform .15s; }
  .ib-pics a:hover { transform: translateY(-1px); }
  .ib-pics a:focus-visible { outline: 2px solid #0E7490; outline-offset: 2px; }
  .ib-pics img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .ib-car { display: inline-flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 13px; font-weight: 500; color: #0E7490; }
  .ib-contact { display: flex; gap: 14px; flex-wrap: wrap; margin-top: 10px; font-size: 13px; }
  .ib-contact span { user-select: text; color: var(--muted); }
  .ib-side { display: flex; flex-direction: column; gap: 6px; align-items: stretch; min-width: 170px; }
  .ib-side a.btn { text-decoration: none; }
`;

const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

// UK mobile numbers as wa.me wants them: 07… becomes 447…
const waNumber = (phone) => {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.startsWith("44")) return digits;
  if (digits.startsWith("0")) return "44" + digits.slice(1);
  return digits;
};

function Message({ m, onState, busy }) {
  const done = !m.open;
  const tone = TONE[m.kind] || TONE.general;
  const first = (m.name || "").split(" ")[0];
  const wa = m.phone ? `https://wa.me/${waNumber(m.phone)}?text=${encodeURIComponent(`Hi ${first}, it's ACE Prestige Motors about your ${m.label.toLowerCase()}.`)}` : null;
  return (
    <article className={`ib-item ${done ? "is-done" : ""}`} style={{ "--tone": tone }}>
      <div>
        <div className="ib-top">
          <span className="ib-tag">{m.label}</span>
          <span className="ib-name">{m.name}</span>
          <span className="ib-when">{when(m.created_at)}</span>
          {m.type === "reservation" && m.status !== "pending" && <span className="ib-state">{m.status === "confirmed" ? "Confirmed" : "Cancelled"}</span>}
          {m.type === "enquiry" && done && <span className="ib-state">Handled</span>}
        </div>
        <p className="ib-msg">{m.message}</p>
        {m.photos?.length > 0 && (
          <div className="ib-pics" aria-label={`${m.photos.length} photos from ${m.name}`}>
            {m.photos.map((id, i) => (
              <a key={id} href={`/admin/api/dealer/inbox/photo/${id}`} target="_blank" rel="noopener noreferrer" title="Open full size">
                <img src={`/admin/api/dealer/inbox/photo/${id}`} alt={`Photo ${i + 1} from ${m.name}`} loading="lazy" />
              </a>
            ))}
          </div>
        )}
        {m.vehicle && (
          <a className="ib-car" href={m.vehicle.url} target="_blank" rel="noopener noreferrer">
            <Car size={14} /> {m.vehicle.name} · £{Number(m.vehicle.price).toLocaleString("en-GB")} <ExternalLink size={12} />
          </a>
        )}
        <div className="ib-contact">
          {m.phone && <span>{m.phone}</span>}
          <span>{m.email}</span>
        </div>
      </div>
      <div className="ib-side">
        {m.phone && <a className="btn btn-secondary btn-sm" href={`tel:${m.phone.replace(/\s/g, "")}`}><Phone size={16} /><span>Call</span></a>}
        {wa && <a className="btn btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /><span>WhatsApp</span></a>}
        <a className="btn btn-secondary btn-sm" href={`mailto:${m.email}`}><Mail size={16} /><span>Email</span></a>
        {m.type === "enquiry" && (done
          ? <Button size="sm" icon={RotateCcw} busy={busy} onClick={() => onState(m, "new")}>Move back to new</Button>
          : <Button size="sm" variant="primary" icon={Check} busy={busy} onClick={() => onState(m, "done")}>Mark handled</Button>)}
        {m.type === "reservation" && m.status === "pending" && (
          <>
            <Button size="sm" variant="primary" icon={Check} busy={busy} onClick={() => onState(m, "confirmed")}>Confirm</Button>
            <Button size="sm" icon={X} busy={busy} onClick={() => onState(m, "cancelled")}>Cancel</Button>
          </>
        )}
        {m.type === "reservation" && m.status !== "pending" && (
          <Button size="sm" icon={RotateCcw} busy={busy} onClick={() => onState(m, "pending")}>Back to pending</Button>
        )}
      </div>
    </article>
  );
}

export default function InboxPage() {
  const [kind, setKind] = useState("all");
  const [show, setShow] = useState("open");
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();
  const data = useLoad(() => api.get("/admin/api/dealer/inbox", { kind, show }), [kind, show]);

  async function setState(m, status) {
    setBusyId(m.id);
    try {
      const out = await api.post(`/admin/api/dealer/inbox/${m.type}/${m.id}/state`, { status });
      toast("success", out.message);
      data.reload();
      window.dispatchEvent(new Event("inbox-changed"));
    } catch (e) {
      toast("error", e.message);
    } finally {
      setBusyId(null);
    }
  }

  const d = data.data;
  const byKind = d?.counts?.by_kind || {};
  return (
    <div className="ib">
      <style>{CSS}</style>
      <div className="ib-head">
        <span className="ib-chip"><Inbox size={22} /></span>
        <div>
          <h1>Website inbox</h1>
          <p>Valuations, after-sale requests, car enquiries and reservations from the ACE website.</p>
        </div>
      </div>

      <div className="ib-bar">
        <div className="ib-kinds" role="tablist" aria-label="Kind of message">
          {KINDS.map((k) => {
            const n = k.value === "all" ? d?.counts?.open : byKind[k.value];
            return (
              <button key={k.value} role="tab" aria-selected={kind === k.value} className={`ib-kind ${kind === k.value ? "on" : ""}`}
                onClick={() => setKind(k.value)}>
                {k.label}{n > 0 && <b>{n}</b>}
              </button>
            );
          })}
        </div>
        <Segmented options={SHOW} value={show} onChange={setShow} ariaLabel="Show" />
      </div>

      {data.error && <Alert tone="error" title="Couldn't load the inbox">{data.error.message}</Alert>}
      {d && !d.ready && (
        <Alert tone="info" title="Website not connected">The website's messages aren't in this database, so there's nothing to show here.</Alert>
      )}
      {d && d.ready && d.items.length === 0 && (
        <Empty icon={Inbox} title={show === "open" ? "No new messages" : "Nothing here"}>
          {show === "open" ? "You're all caught up. New website messages appear here." : "Try another filter."}
        </Empty>
      )}
      {d && d.items.length > 0 && (
        <div className="ib-list">
          {d.items.map((m) => <Message key={`${m.type}-${m.id}`} m={m} onState={setState} busy={busyId === m.id} />)}
        </div>
      )}
    </div>
  );
}
