"use client";

import { useState } from "react";
import { createEnquiry } from "@/shared/lib/api";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { otherWays, waLink } from "@/shared/lib/settings";
import SentPanel from "@/shared/components/SentPanel";

const TOPICS = ["A car in stock", "Part exchange", "Book a viewing", "Something else"];

export default function ContactForm({ heading = true }: { heading?: boolean } = {}) {
  const site = useSite();
  const info = useSettings();
  const [f, setF] = useState({ topic: TOPICS[0], message: "", name: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const summary = () => [`Contact form: ${f.topic}`, f.message, `Name: ${f.name}`, `Phone: ${f.phone}`].filter(Boolean).join("\n");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createEnquiry(site, { name: f.name, email: f.email, phone: f.phone, division: "general", message: summary() });
      setSent(true);
    } catch {
      setError(`Something went wrong. Please try again, ${otherWays(info)}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="ap-card">
        <SentPanel
          title={`Thanks, ${f.name.split(" ")[0] || "we've got it"}`}
          steps={[
            `We ${info.whatsapp ? "call or WhatsApp" : "call"} you on ${f.phone}, usually within the hour during opening times.`,
            "We answer your questions and can send photos or a video.",
            "Book a viewing, or reserve a car online for £99.",
          ]}
          actions={<a className="ap-btn outline" href={site.href("/stock")}>Browse stock</a>}
        >
          Your message is with the team.
        </SentPanel>
      </div>
    );
  }

  return (
    <form className="ap-card" onSubmit={submit}>
      {heading && <h2>Send us a message</h2>}
      {heading && <p>Tell us what you’re after and we’ll get back to you.</p>}
      <div className="ap-grid">
        <label className="ap-field"><span>What’s it about?</span>
          <select value={f.topic} onChange={set("topic")}>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label className="ap-field"><span>Full name</span><input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
      </div>
      <label className="ap-field"><span>Message</span><textarea required value={f.message} onChange={set("message")} placeholder="The car you’re interested in, your part exchange, a good time to call…" /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Phone</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
        <label className="ap-field"><span>Email</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
      </div>
      {error && <p className="ap-error">{error}</p>}
      <div className="ap-actions">
        <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send message"}</button>
        {info.whatsapp && <a className="ap-btn wa" href={waLink(info, summary())} target="_blank" rel="noopener noreferrer">Send on WhatsApp instead</a>}
      </div>
    </form>
  );
}
