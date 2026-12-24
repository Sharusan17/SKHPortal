"use client";

import { useState } from "react";
import { createEnquiry } from "@/shared/lib/api";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { otherWays, waLink } from "@/shared/lib/settings";
import SentPanel from "@/shared/components/SentPanel";

const TOPICS = ["Warranty claim", "Book a service or MOT", "Question about my car", "Paperwork or finance"];

export default function AfterSaleForm() {
  const site = useSite();
  const info = useSettings();
  const waWithText = (t: string) => waLink(info, t);
  const [f, setF] = useState({ topic: TOPICS[0], reg: "", bought: "", details: "", name: "", phone: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const summary = () =>
    [
      `Aftersale: ${f.topic}`,
      `Reg: ${f.reg.toUpperCase()}`,
      f.bought && `Bought: ${f.bought}`,
      `Details: ${f.details}`,
      `Name: ${f.name}`,
      `Phone: ${f.phone}`,
    ].filter(Boolean).join("\n");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const message = summary();
    try {
      await createEnquiry(site, { name: f.name, email: f.email, phone: f.phone, division: "aftersale", message });
      setSent(message);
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
          title="Thanks, we’ve got it"
          steps={[
            "The team reads your message.",
            `We call you back on ${f.phone}.`,
            "We book the car in, or sort it over the phone if we can.",
          ]}
          actions={info.whatsapp && <a className="ap-btn wa" href={waWithText(sent)} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>}
        >
          Your message is with the team. {info.whatsapp ? "If you have photos or a video, send them on WhatsApp too." : "If you have photos or a video, keep them handy for when we call."}
        </SentPanel>
      </div>
    );
  }

  return (
    <form className="ap-card" onSubmit={submit}>
      <h2>Help with a car you bought</h2>
      <p>Tell us what you need and we’ll get back to you.</p>
      <div className="ap-grid">
        <label className="ap-field"><span>What do you need?</span>
          <select value={f.topic} onChange={set("topic")}>{TOPICS.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label className="ap-field"><span>Registration</span><input className="upper" required placeholder="AB12 CDE" value={f.reg} onChange={set("reg")} autoComplete="off" /></label>
      </div>
      <label className="ap-field"><span>Roughly when did you buy it? (optional)</span><input placeholder="e.g. March 2026" value={f.bought} onChange={set("bought")} /></label>
      <label className="ap-field"><span>Details</span><textarea required value={f.details} onChange={set("details")} placeholder="What's happening, when it started, any warning lights…" /></label>
      <label className="ap-field"><span>Full name</span><input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Phone</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
        <label className="ap-field"><span>Email</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
      </div>
      {error && <p className="ap-error">{error}</p>}
      <div className="ap-actions">
        <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send to the team"}</button>
        {info.whatsapp && <a className="ap-btn wa" href={waWithText(summary())} target="_blank" rel="noopener noreferrer">Send on WhatsApp instead</a>}
      </div>
    </form>
  );
}
