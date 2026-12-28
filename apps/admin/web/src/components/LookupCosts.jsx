import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { money, ukDate } from "../format.js";
import { Alert, Card, Select } from "./ui.jsx";
import "./vehicle-data.css";

const NAMES = {
  check: "Car details", mot: "MOT history", spec: "Features", valuation: "Value", history: "Full history check",
  tyres: "Tyres and torque", battery: "Battery", address: "Address",
};
const times = (n) => `${n} time${n === 1 ? "" : "s"}`;

// The last six months, newest first, as [{ value: "2026-12", label: "December 2026" }].
function months(today) {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return { value: d.toISOString().slice(0, 7), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) };
  });
}

// What the paid Vehicle Data Global lookups have cost, from our own record.
export default function LookupCosts() {
  const { meta } = useApp();
  const choices = months(String(meta.today));
  const [month, setMonth] = useState(choices[0].value);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const on = !!meta.lookups?.vdg;
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    setError("");
    api.get("/admin/api/lookup-costs", { month }).then((d) => live && setData(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [on, month]);
  if (!on) return null;
  return (
    <Card title="Car lookup costs" icon={ReceiptText} className="tone-sky"
      actions={<Select aria-label="Month" value={month} onChange={setMonth} options={choices} />}>
      <div className="stack-sm">
        {error && <Alert tone="error">{error}</Alert>}
        {data && (
          <>
            <p className="vd-spend">
              <b>{money(data.cost)}</b>
              <span className="muted">+ VAT for {data.paid} paid lookup{data.paid === 1 ? "" : "s"}
                {data.reused > 0 && `. Used again for free ${times(data.reused)}`}
                {data.unpriced > 0 && `. ${data.unpriced} had no price given`}</span>
            </p>
            {data.latest.length > 0 && (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Lookup</th><th className="r">Paid for</th><th className="r">Free repeats</th><th className="r">Cost</th></tr></thead>
                    <tbody>
                      {data.kinds.map((k) => (
                        <tr key={k.kind}><td>{NAMES[k.kind] || k.kind}</td><td className="r">{k.paid}</td>
                          <td className="r">{k.reused}</td><td className="r">{money(k.cost)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details className="vd-more"><summary>Every lookup</summary>
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>When</th><th>For</th><th>Lookup</th><th>By</th><th className="r">Cost</th></tr></thead>
                      <tbody>
                        {data.latest.map((r, i) => (
                          <tr key={i}><td>{ukDate(r.at.slice(0, 10))} {r.at.slice(11, 16)}</td><td>{r.term}</td>
                            <td>{NAMES[r.kind] || r.kind}</td><td>{r.who}</td>
                            <td className="r">{r.reused ? "Free" : r.cost == null ? "Not given" : money(r.cost)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </>
            )}
          </>
        )}
        <p className="small muted">Counted from when this was added. Website valuations (Sell your car) aren't included.</p>
      </div>
    </Card>
  );
}
