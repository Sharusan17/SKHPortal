import { useState } from "react";
import { Copy, EyeOff, Globe, Mail, MessageCircle, Phone, Star } from "lucide-react";
import { Alert, Button, Empty, Segmented, useLoad, useToast } from "../../components/ui.jsx";
import { api } from "../../api.js";
import { firstName, waNumber, when } from "./InboxPage.jsx";

// Reviews customers send from ACE's "Leave us a review" page. Their words can't be changed here: a review is
// only put on the website or hidden.

const SHOW = [{ value: "new", label: "To check" }, { value: "shown", label: "On the website" }, { value: "hidden", label: "Hidden" }];
const TONE = { motors: "#0E7490", autocare: "#1D4ED8" };
const NONE = { new: "No reviews to check", shown: "No reviews on the website yet", hidden: "No hidden reviews" };

function Contact({ r }) {
  const wa = waNumber(r.contact);
  const hi = encodeURIComponent(`Hi ${firstName(r.name)}, thanks for leaving ACE a review. `);
  if (r.contact.includes("@")) return <a className="btn btn-secondary btn-sm" href={`mailto:${r.contact}`}><Mail size={16} /><span>Email</span></a>;
  return (
    <>
      <a className="btn btn-secondary btn-sm" href={`tel:${r.contact}`}><Phone size={16} /><span>Call</span></a>
      {wa && <a className="btn btn-secondary btn-sm" href={`https://wa.me/${wa}?text=${hi}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /><span>WhatsApp</span></a>}
    </>
  );
}

export default function ReviewsTab({ onChange }) {
  const load = useLoad(() => api.get("/admin/api/dealer/reviews"), []);
  const [show, setShow] = useState("new");
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();
  const d = load.data;
  const link = d ? new URL(d.link, window.location.origin).href : "";
  const message = `Hi, thanks for choosing ACE. Would you leave us an honest review? It takes about a minute: ${link}`;

  async function copy(text, done) {
    try {
      await navigator.clipboard.writeText(text);
      toast("success", done);
    } catch {
      toast("error", "Couldn't copy it. Select the text and copy it yourself.");
    }
  }
  async function setStatus(r, status) {
    setBusyId(r.id);
    try {
      toast("success", (await api.post(`/admin/api/dealer/reviews/${r.id}/state`, { status })).message);
      load.reload();
      onChange();
      window.dispatchEvent(new Event("inbox-changed"));
    } catch (e) {
      toast("error", e.message);
    } finally {
      setBusyId(null);
    }
  }

  if (load.error) return <Alert tone="error" title="Couldn't load the reviews">{load.error.message}</Alert>;
  if (!d) return <p className="muted">Loading…</p>;
  if (!d.ready) return <Alert tone="info" title="Reviews aren't ready yet">The website is still being updated. Try again in a few minutes.</Alert>;
  const items = d.items.filter((r) => r.status === show);
  const count = (s) => d.items.filter((r) => r.status === s).length;
  return (
    <>
      <div className="ib-item">
        <div>
          <span className="ib-name">Ask a customer for a review</span>
          <p className="ib-msg">{message}</p>
        </div>
        <div className="ib-side">
          <Button size="sm" variant="primary" icon={Copy} onClick={() => copy(message, "Message copied.")}>Copy message</Button>
          <Button size="sm" icon={Copy} onClick={() => copy(link, "Link copied.")}>Copy link only</Button>
        </div>
      </div>
      <div className="ib-bar">
        <Segmented ariaLabel="Show reviews" value={show} onChange={setShow}
          options={SHOW.map((o) => ({ ...o, label: count(o.value) ? `${o.label} (${count(o.value)})` : o.label }))} />
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Check it's from a real customer, then show it. Hide only spam, rude messages or people who weren't customers:
        hiding honest reviews because of low stars can mislead buyers.
      </p>
      {items.length === 0 && <Empty icon={Star} title={NONE[show]}>{show === "new" ? "Send customers the message above and their reviews appear here." : ""}</Empty>}
      {items.length > 0 && (
        <div className="ib-list">
          {items.map((r) => (
            <article key={r.id} className="ib-item" style={{ "--tone": TONE[r.area] }}>
              <div>
                <div className="ib-top">
                  <span className="ib-tag">{r.label}</span>
                  <span className="ib-name">{r.name}</span>
                  <span role="img" aria-label={`${r.stars} out of 5 stars`}>{"★".repeat(r.stars)}{"☆".repeat(5 - r.stars)}</span>
                  <span className="ib-when">{when(r.created_at)}</span>
                </div>
                <p className="ib-msg">{r.text}</p>
                <div className="ib-contact">{r.service && <span>{r.service}</span>}<span>{r.contact} (private)</span></div>
              </div>
              <div className="ib-side">
                {r.status !== "shown" && <Button size="sm" variant="primary" icon={Globe} busy={busyId === r.id} onClick={() => setStatus(r, "shown")}>Show on website</Button>}
                {r.status !== "hidden" && <Button size="sm" icon={EyeOff} busy={busyId === r.id} onClick={() => setStatus(r, "hidden")}>Hide</Button>}
                <Contact r={r} />
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
