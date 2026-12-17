"use client";

import { useState } from "react";
import { createEnquiry } from "@/lib/api";
import { ACE_PHONE, waWithText } from "@/lib/ace";

type CarOption = { id: string; slug: string; label: string };
type Mode = "sell" | "partex";

export default function ValuationForm({ cars, preselect }: { cars: CarOption[]; preselect: string }) {
  const initialCar = cars.find((c) => c.slug === preselect);
  const [mode, setMode] = useState<Mode>(initialCar ? "partex" : "sell");
  const [f, setF] = useState({
    reg: "", mileage: "", makeModel: "", notes: "", finance: "No",
    target: initialCar?.id ?? "", targetText: "",
    name: "", phone: "", email: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [k]: e.target.value }));

  const targetLabel = cars.find((c) => c.id === f.target)?.label ?? f.targetText;

  function summary() {
    const lines = [
      mode === "sell" ? "Valuation request: SELL my car" : "Valuation request: PART EXCHANGE",
      `Reg: ${f.reg.toUpperCase()}`,
      `Mileage: ${f.mileage}`,
      f.makeModel && `Car: ${f.makeModel}`,
      `Outstanding finance: ${f.finance}`,
      mode === "partex" && `Against: ${targetLabel || "not chosen yet"}`,
      f.notes && `Notes: ${f.notes}`,
      `Name: ${f.name}`,
      `Phone: ${f.phone}`,
    ];
    return lines.filter(Boolean).join("\n");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const message = summary();
    try {
      await createEnquiry({
        name: f.name,
        email: f.email,
        phone: f.phone,
        division: "valuation",
        message,
        vehicleId: mode === "partex" && f.target ? f.target : undefined,
      });
      setSent(message);
    } catch {
      setError(`Something went wrong. Please try again, send it on WhatsApp, or call us on ${ACE_PHONE}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="ap-card">
        <h2>Thanks, {f.name.split(" ")[0] || "we've got it"}</h2>
        <div className="ap-done">
          <strong>Your valuation request is in.</strong>
          We’ll come back to you on {f.phone}, usually the same day. Want an answer faster? Send it to us on WhatsApp too.
        </div>
        <div className="ap-actions">
          <a className="ap-btn wa" href={waWithText(sent)} target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>
          <a className="ap-btn outline" href="/prestige/stock">Browse stock</a>
        </div>
      </div>
    );
  }

  return (
    <form className="ap-card" onSubmit={submit}>
      <h2>Get a free valuation</h2>
      <p>Choose what you’d like to do with your car.</p>

      <div className="ap-choice" role="radiogroup" aria-label="What would you like to do?">
        <label>
          <input type="radio" name="mode" value="sell" checked={mode === "sell"} onChange={() => setMode("sell")} />
          <strong>Sell my car</strong>
          <span>We buy it outright and pay you.</span>
        </label>
        <label>
          <input type="radio" name="mode" value="partex" checked={mode === "partex"} onChange={() => setMode("partex")} />
          <strong>Part exchange</strong>
          <span>Put it towards a car from our stock.</span>
        </label>
      </div>

      <p className="ap-legend">Your car</p>
      <div className="ap-grid">
        <label className="ap-field"><span>Registration</span><input className="upper" required placeholder="AB12 CDE" value={f.reg} onChange={set("reg")} autoComplete="off" /></label>
        <label className="ap-field"><span>Mileage</span><input required inputMode="numeric" placeholder="e.g. 42,000" value={f.mileage} onChange={set("mileage")} /></label>
        <label className="ap-field"><span>Make and model (optional)</span><input placeholder="e.g. BMW 320d M Sport" value={f.makeModel} onChange={set("makeModel")} /></label>
        <label className="ap-field"><span>Any finance left on it?</span>
          <select value={f.finance} onChange={set("finance")}><option>No</option><option>Yes</option><option>Not sure</option></select>
        </label>
      </div>
      <label className="ap-field"><span>Condition, service history, extras (optional)</span><textarea value={f.notes} onChange={set("notes")} placeholder="Full service history, two keys, small scuff on the rear bumper…" /></label>

      {mode === "partex" && (
        <>
          <p className="ap-legend">The car you want</p>
          {cars.length > 0 ? (
            <label className="ap-field"><span>Part exchange against</span>
              <select value={f.target} onChange={set("target")} required>
                <option value="">Choose a car from our stock…</option>
                {cars.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
          ) : (
            <label className="ap-field"><span>Which car are you interested in?</span><input required value={f.targetText} onChange={set("targetText")} placeholder="The car from our stock you'd like" /></label>
          )}
        </>
      )}

      <p className="ap-legend">Your details</p>
      <label className="ap-field"><span>Full name</span><input required autoComplete="name" value={f.name} onChange={set("name")} /></label>
      <div className="ap-grid">
        <label className="ap-field"><span>Phone</span><input required type="tel" autoComplete="tel" placeholder="07…" value={f.phone} onChange={set("phone")} /></label>
        <label className="ap-field"><span>Email</span><input required type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
      </div>

      {error && <p className="ap-error">{error}</p>}
      <div className="ap-actions">
        <button className="ap-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Get my valuation"}</button>
        <a className="ap-btn wa" href={waWithText(summary())} target="_blank" rel="noopener noreferrer">Send on WhatsApp instead</a>
      </div>
    </form>
  );
}
