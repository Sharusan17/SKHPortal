import { useState } from "react";
import { CalendarDays, ExternalLink, Mail, MessageCircle, Phone, Settings2, Sparkles } from "lucide-react";
import { Alert, Button, Empty, Select, useLoad } from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { api } from "../../api.js";
import { plural } from "../../format.js";
import { navigate } from "../../router.js";
import { AUTOCARE } from "./autocare.js";
import { AUTOCARE_STATUS, replySubject, replyText, useMessageActions, waNumber } from "./InboxPage.jsx";
import "../../ace/inbox.css";
import "../../ace/autocare.css";

// ACE Autocare: the cars customers have asked to book in, from the website's booking form. They are the Website
// inbox's Autocare messages, set out as bookings, so a change here shows there too.

const STAGES = [
  { id: "new", label: "New", empty: "No new bookings", hint: "When someone books on the website, it shows here." },
  { id: "replied", label: "Replied", empty: "Nobody waiting to hear back", hint: "Bookings move here when you reply on WhatsApp or by email." },
  { id: "viewing", label: "Booked in", empty: "No cars booked in", hint: "Agree a time with the customer, then set the booking to Booked in." },
  { id: "closed", label: "Finished", empty: "Nothing finished yet", hint: "Work done and cancelled bookings are kept here." },
];
const stageOf = (m) => (m.status === "done" ? "replied" : ["sold", "lost"].includes(m.status) ? "closed" : m.status);
const ALL = AUTOCARE.reduce((n, g) => n + g.services.length, 0);

// The booking form's message, back into its parts (BookForm.tsx on the website writes it, a line for each).
function read(message) {
  const top = (message || "").split("\nNotes: ")[0]; // the customer's own words come after
  const get = (name) => new RegExp(`^${name}: (.+)$`, "m").exec(top)?.[1] || "";
  const notes = /^Notes: ([\s\S]*?)(?=\nName: |$(?![\s\S]))/m.exec(message || "")?.[1] || "";
  return { reg: get("Reg"), work: get("Work"), day: get("Preferred day"), notes, car: get("Car"), mot: get("Last MOT"), due: get("MOT due"),
    why: [...top.matchAll(/^Suggested: (.+?): (.+)$/gm)].map(([, name, reason]) => ({ name, reason })) };
}
const sentAt = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

function Booking({ m, busy, onState, onReply }) {
  const { site, me } = useApp();
  const us = site?.reply_name;
  const b = read(m.message);
  const [car, ...facts] = b.car.split(", ");
  const work = b.work.split(/, (?=[A-Z])/);
  const phone = waNumber(m.phone);
  const mail = `mailto:${m.email}?subject=${encodeURIComponent(replySubject(m, us))}&body=${encodeURIComponent(replyText(m, us, me?.signature || us).replace(/\n/g, "\r\n"))}`;
  return (
    <article className="acb">
      <header>
        <span className="acb-reg">{b.reg || "No reg"}</span>
        <div><h2>{m.name}</h2><span className="muted">Sent {sentAt(m.created_at)}</span></div>
        <Select className="input acb-status" aria-label={`Status of ${m.name}'s booking`} value={m.status === "done" ? "replied" : m.status}
          disabled={busy} options={AUTOCARE_STATUS} onChange={(v) => onState(m, v)} />
      </header>
      {car && (
        <div className="acb-car">
          <b>{car}</b>
          {facts.length > 0 && <span>{facts.join(" · ")}</span>}
          {b.mot && <span>Last MOT: {b.mot}</span>}
          {b.due && <span>MOT due: {b.due}</span>}
        </div>
      )}
      {b.day && <p className="acb-day"><CalendarDays size={18} aria-hidden="true" /><span><small>They asked for</small>{b.day}</span></p>}
      {b.work ? <ul className="acb-work" aria-label="Work wanted">{work.map((w) => <li key={w}>{w}</li>)}</ul> : <p className="acb-notes">{m.message}</p>}
      {b.why.length > 0 && (
        <details className="acb-why">
          <summary>{plural(b.why.length, "service")} suggested, {b.why.filter((w) => work.includes(w.name)).length} picked</summary>
          <ul>{b.why.map((w) => <li key={w.name}><b>{w.name}{work.includes(w.name) && <em>Picked</em>}</b>{w.reason}</li>)}</ul>
        </details>
      )}
      {b.notes && <p className="acb-notes">{b.notes}</p>}
      {m.photos?.length > 0 && (
        <div className="acb-pics">
          {m.photos.map((id, i) => (
            <a key={id} href={`/admin/api/dealer/inbox/photo/${id}`} target="_blank" rel="noopener noreferrer" title="Open full size">
              <img src={`/admin/api/dealer/inbox/photo/${id}`} alt={`Photo ${i + 1} from ${m.name}`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <footer>
        {m.phone && <a className="btn btn-primary btn-sm" href={`tel:${m.phone.replace(/\s/g, "")}`}><Phone size={16} /><span>{m.phone}</span></a>}
        {phone && (
          <a className="btn btn-secondary btn-sm" href={`https://wa.me/${phone}?text=${encodeURIComponent(replyText(m, us))}`} target="_blank" rel="noopener noreferrer" onClick={() => onReply(m)}>
            <MessageCircle size={16} /><span>WhatsApp</span>
          </a>
        )}
        <a className="btn btn-secondary btn-sm" href={mail} title={m.email} onClick={() => onReply(m)}><Mail size={16} /><span>Email</span></a>
      </footer>
    </article>
  );
}

export default function AutocarePage() {
  const { website_home: home = "/prestige" } = useApp().site || {};
  const [stage, setStage] = useState("new");
  const data = useLoad(() => api.get("/admin/api/dealer/inbox", { kind: "autocare", show: "all" }), []);
  const web = useLoad(() => api.get("/admin/api/dealer/website/settings"), []);
  const { setState, onReply, busyId } = useMessageActions(data);
  const d = data.data;
  const items = d?.items || [];
  const at = STAGES.find((s) => s.id === stage);
  const shown = items.filter((m) => stageOf(m) === stage);
  const settings = web.data?.settings;
  const on = settings?.autocare === "on";
  const offered = ALL - (settings?.autocare_hidden || "").split(",").filter(Boolean).length;
  return (
    <div className="ac-page">
      <section className="ac-head">
        <span className="ac-head-ic"><Sparkles size={24} aria-hidden="true" /></span>
        <div>
          <h1>Autocare</h1>
          <p>Cars customers want booked in, from the website.</p>
        </div>
        {settings && (
          <div className="ac-live">
            <p><b className={on ? "is-on" : ""}>{on ? "Showing on the website" : "Hidden from the website"}</b><span>{offered} of {plural(ALL, "service")} offered</span></p>
            <div>
              {on && <a className="btn btn-secondary btn-sm" href={`${home}/autocare`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /><span>View</span></a>}
              <Button size="sm" icon={Settings2} onClick={() => navigate("/admin/website#autocare")}>{on ? "Change services" : "Switch it on"}</Button>
            </div>
          </div>
        )}
      </section>

      <div className="ibx-bar ac-tabs"><div className="ibx-tabs" role="tablist" aria-label="Stage">
        {STAGES.map((s) => {
          const n = items.filter((m) => stageOf(m) === s.id).length;
          return (
            <button key={s.id} type="button" role="tab" aria-selected={stage === s.id} className={`ibx-tab ${stage === s.id ? "on" : ""}`} onClick={() => setStage(s.id)}>
              {s.label}{n > 0 && s.id !== "closed" && <b>{n}</b>}
            </button>
          );
        })}
      </div></div>

      {data.error && <Alert tone="error" title="Couldn't load the bookings">{data.error.message}</Alert>}
      {d && !d.ready && <Alert tone="info" title="Website not connected">The website's messages aren't in this database, so there are no bookings to show.</Alert>}
      {d?.ready && shown.length === 0 && <Empty icon={CalendarDays} title={at.empty}>{at.hint}</Empty>}
      <div className="acb-grid">
        {shown.map((m) => <Booking key={m.id} m={m} busy={busyId === m.id} onState={setState} onReply={onReply} />)}
      </div>
    </div>
  );
}
