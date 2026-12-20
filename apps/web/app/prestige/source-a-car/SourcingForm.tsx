"use client";

import { useState } from "react";
import { createEnquiry } from "@/lib/api";
import { useAce } from "@/components/AceSettingsProvider";
import { waLink } from "@/lib/ace-settings";
import SentPanel from "@/components/SentPanel";

export type SourcingPrefill = {
  make: string; model: string; budget: string; fuel: string; gearbox: string; year: string; mileage: string; body: string;
};

const BUDGETS = ["Up to £10,000", "Up to £20,000", "Up to £30,000", "Up to £40,000", "Up to £50,000", "Up to £75,000", "Up to £100,000", "£100,000+"];
const YEARS = ["Any year", "2024 or newer", "2022 or newer", "2020 or newer", "2018 or newer", "2015 or newer"];
const MILES = ["Any mileage", "Up to 10,000 miles", "Up to 20,000 miles", "Up to 30,000 miles", "Up to 50,000 miles", "Up to 75,000 miles"];
const FUELS = ["Any fuel", "Petrol", "Diesel", "Hybrid", "Plug-in hybrid", "Electric"];
const GEARBOXES = ["Any gearbox", "Automatic", "Manual"];

// Map what the stock search passes (numbers) onto the form's choices.
function budgetFrom(v: string) {
  const n = Number(v);
  if (!n || n >= 999999) return "";
  return BUDGETS.find((b) => Number(b.replace(/\D/g, "")) >= n) ?? "£100,000+";
}
function yearFrom(v: string) {
  const n = Number(v);
  return n ? YEARS.find((y) => Number(y.slice(0, 4)) <= n && y !== "Any year") ?? "" : "";
}
function milesFrom(v: string) {
  const n = Number(v);
  return n ? MILES.find((m) => Number(m.replace(/\D/g, "")) >= n) ?? "" : "";
}
const oneOf = (list: string[], v: string) => list.find((x) => x.toLowerCase() === v.toLowerCase()) ?? "";

export default function SourcingForm({ prefill }: { prefill: SourcingPrefill }) {
  const ace = useAce();
  const [f, setF] = useState({
    make: prefill.make, model: prefill.model,
    budget: budgetFrom(prefill.budget), year: yearFrom(prefill.year), mileage: milesFrom(prefill.mileage),
    fuel: oneOf(FUELS, prefill.fuel), gearbox: oneOf(GEARBOXES, prefill.gearbox), body: prefill.body,
    colour: "", mustHaves: "", partex: "No", when: "",
    name: "", phone: "", email: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const car = [f.make, f.model].filter(Boolean).join(" ");

  function summary() {
    return [
      "Car sourcing request",
      `Car: ${car || "not given"}`,
      `Budget: ${f.budget}`,
      f.year && f.year !== "Any year" && `Year: ${f.year}`,
      f.mileage && f.mileage !== "Any mileage" && `Mileage: ${f.mileage}`,
      f.fuel && f.fuel !== "Any fuel" && `Fuel: ${f.fuel}`,
      f.gearbox && f.gearbox !== "Any gearbox" && `Gearbox: ${f.gearbox}`,
      f.body && `Body: ${f.body}`,
      f.colour && `Colour: ${f.colour}`,
      f.mustHaves && `Must-haves: ${f.mustHaves}`,
      `Part exchange: ${f.partex}`,
      f.when && `Wanted by: ${f.when}`,
      `Name: ${f.name}`,
      `Phone: ${f.phone}`,
    ].filter(Boolean).join("\n");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createEnquiry({ name: f.name, email: f.email, phone: f.phone, division: "sourcing", message: summary() });
      setSent(true);
    } catch {
      setError(`Something went wrong. Please try again, send it on WhatsApp, or call us on ${ace.phone}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="ap-card">
        <SentPanel
          title="Sourcing request sent"
          steps={[
            `We start searching for ${car ? `your ${car}` : "your car"} straight away.`,
            `We call or message you on ${f.phone} with the cars we find, with photos and history.`,
            "Found the one? A 10% deposit secures it, and you pay the balance on collection.",
          ]}
          actions={<>
            <a className="ap-btn wa" href={waLink(ace, summary())} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
            <a className="ap-btn outline" href="/prestige/stock">Browse stock</a>
          </>}
        >
          Thanks, {f.name.split(" ")[0] || "we've got it"}. Your request is with our team, and there’s nothing to pay until we find the right car.
        </SentPanel>
      </div>
    );
  }

  return (
    <form className="ap-card" onSubmit={submit}>
      <h2>Tell us what you’re looking for</h2>
      <p>The more you tell us, the better we can match it. Only the make, budget and your details are needed.</p>

      <p className="ap-legend">The car</p>
      <div className="ap-grid">
        <label className="ap-field"><span>Make</span><input required placeholder="e.g. Audi" value={f.make} onChange={set("make")} /></label>
        <label className="ap-field"><span>Model (optional)</span><input placeholder="e.g. RS6 Avant" value={f.model} onChange={set("model")} /></label>
        <label className="ap-field"><span>Budget</span>
          <select required value={f.budget} onChange={set("budget")}>
            <option value="" disabled>Choose…</option>
            {BUDGETS.map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="ap-field"><span>Year</span>
          <select value={f.year} onChange={set("year")}>{YEARS.map((y) => <option key={y} value={y === "Any year" ? "" : y}>{y}</option>)}</select>
        </label>
        <label className="ap-field"><span>Mileage</span>
          <select value={f.mileage} onChange={set("mileage")}>{MILES.map((m) => <option key={m} value={m === "Any mileage" ? "" : m}>{m}</option>)}</select>
        </label>
        <label className="ap-field"><span>Fuel</span>
          <select value={f.fuel} onChange={set("fuel")}>{FUELS.map((x) => <option key={x} value={x === "Any fuel" ? "" : x}>{x}</option>)}</select>
        </label>
        <label className="ap-field"><span>Gearbox</span>
          <select value={f.gearbox} onChange={set("gearbox")}>{GEARBOXES.map((x) => <option key={x} value={x === "Any gearbox" ? "" : x}>{x}</option>)}</select>
        </label>
        <label className="ap-field"><span>Colour (optional)</span><input placeholder="e.g. Black or grey" value={f.colour} onChange={set("colour")} /></label>
      </div>
      <label className="ap-field"><span>Must-haves (optional)</span><textarea value={f.mustHaves} onChange={set("mustHaves")} placeholder="Panoramic roof, heated seats, full service history, a particular spec…" /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Car to part exchange?</span>
          <select value={f.partex} onChange={set("partex")}><option>No</option><option>Yes</option></select>
        </label>
        <label className="ap-field"><span>When do you need it? (optional)</span>
          <select value={f.when} onChange={set("when")}>
            <option value="">No rush</option><option>As soon as possible</option><option>Within a month</option><option>Within 3 months</option>
          </select>
        </label>
      </div>

      <p className="ap-legend">Your details</p>
      <label className="ap-field"><span>Full name</span><input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Phone</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
        <label className="ap-field"><span>Email</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
      </div>

      <p className="ap-hint">Nothing to pay to ask. Once we find your car, a 10% deposit secures it and the balance is paid on collection.</p>
      {error && <p className="ap-error">{error}</p>}
      <div className="ap-actions">
        <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Find my car"}</button>
        <a className="ap-btn wa" href={waLink(ace, summary())} target="_blank" rel="noopener noreferrer">Send on WhatsApp instead</a>
      </div>
    </form>
  );
}
