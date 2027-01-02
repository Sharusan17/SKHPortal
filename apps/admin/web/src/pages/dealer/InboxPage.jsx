import { useState } from "react";
import { Car, Check, ExternalLink, Inbox, Mail, MessageCircle, Phone, RotateCcw, X } from "lucide-react";
import { Alert, Button, Empty, Segmented, Select, useLoad, useToast } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import ReviewsTab from "./ReviewsTab.jsx";
import "../../ace/inbox.css";

// Website inbox: valuations, aftersale and sourcing requests, car enquiries and £99 reservations sent from the
// ACE Prestige Motors website. Read from the website's own tables; only their status changes here.
// An enquiry goes new, replied, viewing, then sold or lost. Replying on WhatsApp or by email marks a new one replied.

const KINDS = [
  { value: "all", label: "All" },
  { value: "valuation", label: "Valuations" },
  { value: "aftersale", label: "Aftersale" },
  { value: "sourcing", label: "Sourcing" },
  { value: "autocare", label: "Autocare", ace: true },
  { value: "car", label: "Car enquiries" },
  { value: "reservation", label: "Reservations" },
  { value: "review", label: "Reviews", ace: true },
  { value: "general", label: "General" },
];
const SHOW = [
  { value: "open", label: "Open" },
  { value: "done", label: "Closed" },
  { value: "all", label: "Everything" },
];
const ENQUIRY_STATUS = [
  { value: "new", label: "New" },
  { value: "replied", label: "Replied" },
  { value: "viewing", label: "Viewing" },
  { value: "sold", label: "Sold" },
  { value: "lost", label: "Lost" },
];
// the same statuses, in words that suit a car booked in for work
export const AUTOCARE_STATUS = ENQUIRY_STATUS.map((s) => ({ ...s, label: { viewing: "Booked in", sold: "Work done", lost: "Cancelled" }[s.value] || s.label }));
const TONE = { autocare: "#1D4ED8", valuation: "#0E7490", aftersale: "#7C3AED", sourcing: "#BE185D", car: "#B45309", reservation: "#15803D", general: "#475569" };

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
  .ib-kind.on { background: var(--ink); border-color: var(--ink); color: var(--on-ink, #fff); }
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
  .ib-state.is-new { background: var(--blue-bg); color: var(--blue); }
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
  .ib-side .ib-status { width: 100%; }
  @media (max-width: 700px) {
    .ib-side { flex-flow: row wrap; gap: 8px; }
    .ib-side > * { flex: 1 1 auto; }
    .ib-side .ib-status { flex: 1 1 130px; width: auto; min-width: 0; }
  }
`;

export const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

// UK mobile numbers as wa.me wants them: 07... becomes 447... Empty when it isn't a usable UK number.
export const waNumber = (phone) => {
  let digits = (phone || "").replace(/\D/g, "").replace(/^00/, "").replace(/^440/, "44"); // 0044..., +44 (0)7...
  if (digits.startsWith("0")) digits = "44" + digits.slice(1);
  return /^44\d{9,10}$/.test(digits) ? digits : "";
};

export const firstName = (name) => (name || "").trim().split(" ")[0];

// The pre-written reply, the same words on WhatsApp and in email (email adds the subject line).
export function replyText(m, us = "ACE Prestige Motors", signature = us) {
  const hi = `Hi ${firstName(m.name) || "there"},`;
  const car = m.vehicle?.name || "car";
  const sign = `\n\n${signature}`;
  if (m.type === "reservation") {
    return `${hi} thanks for reserving the ${car} at ${us} (ref ${m.ref}). We'll be in touch shortly to confirm the next steps.${sign}`;
  }
  if (m.kind === "car") {
    return `${hi} thanks for your enquiry about the ${car} at ${us}. Happy to answer any questions, or arrange a time for you to come and see it.${sign}`;
  }
  if (m.kind === "valuation") {
    return `${hi} thanks for asking us to value your car at ${us}. Could you let us know the mileage, the service history and any work that's been done? We'll come back to you with a figure.${sign}`;
  }
  if (m.kind === "sourcing") {
    return `${hi} thanks for asking ${us} to find a car for you. We've started searching and will send you what we find. Is there anything else on your wish list we should know?${sign}`;
  }
  if (m.kind === "autocare") {
    return `${hi} thanks for your booking request with ${us}. We're checking the diary and will confirm the day and price with you.${sign}`;
  }
  if (m.kind === "aftersale") {
    return `${hi} thanks for getting in touch about your car with ${us}. Tell us what you need and we'll sort it out for you.${sign}`;
  }
  return `${hi} thanks for getting in touch with ${us}. How can we help?${sign}`;
}

export function replySubject(m, us = "ACE Prestige Motors") {
  if (m.type === "reservation") return `Your reservation with ${us}`;
  if (m.kind === "car") return `Your enquiry about the ${m.vehicle?.name || "car"}`;
  if (m.kind === "valuation") return `Your car valuation with ${us}`;
  if (m.kind === "sourcing") return `Your car sourcing request with ${us}`;
  if (m.kind === "autocare") return `Your Autocare booking with ${us}`;
  return `Your enquiry with ${us}`;
}

function Message({ m, onState, onReply, busy }) {
  const done = !m.open;
  const tone = TONE[m.kind] || TONE.general;
  const { site, me } = useApp();
  const us = site?.reply_name;
  const text = replyText(m, us);
  const phone = waNumber(m.phone);
  const wa = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null;
  const mail = `mailto:${m.email}?subject=${encodeURIComponent(replySubject(m, us))}&body=${encodeURIComponent(replyText(m, us, me?.signature || us).replace(/\n/g, "\r\n"))}`;
  const statusValue = m.status === "done" ? "replied" : m.status; // legacy "done" reads as replied
  return (
    <article className={`ib-item ${done ? "is-done" : ""}`} style={{ "--tone": tone }}>
      <div>
        <div className="ib-top">
          <span className="ib-tag">{m.label}</span>
          <span className="ib-name">{m.name}</span>
          <span className="ib-when">{when(m.created_at)}</span>
          {m.status_label && <span className={`ib-state ${m.status === "new" || m.status === "pending" ? "is-new" : ""}`}>{m.status_label}</span>}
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
            <Car size={14} /> {m.vehicle.name}{m.vehicle.price > 0 && ` · £${Number(m.vehicle.price).toLocaleString("en-GB")}`} <ExternalLink size={12} />
          </a>
        )}
        <div className="ib-contact">
          {m.phone && <span>{m.phone}</span>}
          <span>{m.email}</span>
        </div>
      </div>
      <div className="ib-side">
        {m.phone && <a className="btn btn-secondary btn-sm" href={`tel:${m.phone.replace(/\s/g, "")}`}><Phone size={16} /><span>Call</span></a>}
        {wa && (
          <a className="btn btn-secondary btn-sm" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => onReply(m)}>
            <MessageCircle size={16} /><span>Reply on WhatsApp</span>
          </a>
        )}
        <a className="btn btn-secondary btn-sm" href={mail} onClick={() => onReply(m)}>
          <Mail size={16} /><span>Reply by email</span>
        </a>
        {m.type === "enquiry" && (
          <Select className="input ib-status" aria-label={`Status of ${m.name}'s message`} value={statusValue}
            disabled={busy} options={m.kind === "autocare" ? AUTOCARE_STATUS : ENQUIRY_STATUS} onChange={(v) => onState(m, v)} />
        )}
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

// Changing a message's status, here and on the Autocare page.
export function useMessageActions(data) {
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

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

  // Replying (the WhatsApp or email link) marks a new enquiry replied. Quiet: the reply itself is the feedback.
  async function onReply(m) {
    if (m.type !== "enquiry" || m.status !== "new") return;
    try {
      await api.post(`/admin/api/dealer/inbox/enquiry/${m.id}/state`, { status: "replied" });
      data.reload();
      window.dispatchEvent(new Event("inbox-changed"));
    } catch (e) {
      toast("error", e.message);
    }
  }

  return { setState, onReply, busyId };
}

export default function InboxPage() {
  const ace = useApp().site?.business === "ace"; // ACE: the kinds are tabs, SKH keeps its round buttons
  const [kind, setKind] = useState(() => (ace && new URLSearchParams(window.location.search).get("kind") === "review" ? "review" : "all"));
  const [show, setShow] = useState("open");
  const reviews = kind === "review"; // kept apart from the messages, but counted with them
  const data = useLoad(() => api.get("/admin/api/dealer/inbox", { kind: reviews ? "all" : kind, show }), [kind, show]);
  const { setState, onReply, busyId } = useMessageActions(data);

  const d = data.data;
  const byKind = d?.counts?.by_kind || {};
  return (
    <div className="ib">
      <style>{CSS}</style>
      <div className="ib-head">
        <span className="ib-chip"><Inbox size={22} /></span>
        <div>
          <h1>Website inbox</h1>
          <p>Valuations, aftersale and sourcing requests, car enquiries and reservations from the website.</p>
        </div>
      </div>

      <div className={ace ? "ib-bar ibx-bar" : "ib-bar"}>
        <div className={ace ? "ibx-tabs" : "ib-kinds"} role="tablist" aria-label="Kind of message">
          {KINDS.filter((k) => ace || !k.ace).map((k) => {
            const n = k.value === "all" ? (d?.counts?.open || 0) - (byKind.review || 0) : byKind[k.value];
            return (
              <button key={k.value} role="tab" aria-selected={kind === k.value} className={`${ace ? "ibx-tab" : "ib-kind"} ${kind === k.value ? "on" : ""}`}
                onClick={() => setKind(k.value)}>
                {k.label}{n > 0 && <b title="New or waiting">{n}</b>}
              </button>
            );
          })}
        </div>
        {!reviews && <Segmented options={SHOW} value={show} onChange={setShow} ariaLabel="Show" />}
      </div>

      {data.error && <Alert tone="error" title="Couldn't load the inbox">{data.error.message}</Alert>}
      {reviews && <ReviewsTab onChange={data.reload} />}
      {!reviews && d && !d.ready && (
        <Alert tone="info" title="Website not connected">The website's messages aren't in this database, so there's nothing to show here.</Alert>
      )}
      {!reviews && d && d.ready && d.items.length === 0 && (
        <Empty icon={Inbox} title={show === "open" ? "No open messages" : "Nothing here"}>
          {show === "open" ? "You're all caught up. New website messages appear here." : "Try another filter."}
        </Empty>
      )}
      {!reviews && d && d.items.length > 0 && (
        <div className="ib-list">
          {d.items.map((m) => (
            <Message key={`${m.type}-${m.id}`} m={m} onState={setState} onReply={onReply} busy={busyId === m.id} />
          ))}
        </div>
      )}
    </div>
  );
}
