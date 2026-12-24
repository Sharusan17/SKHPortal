import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldCheck, XCircle } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { money, ukDate } from "../format.js";
import { Alert, Button } from "./ui.jsx";
import "./vehicle-data.css";

// Shared pieces for the paid Vehicle Data Global lookups. Results are only shown: their terms allow
// keeping a reply for the day, which the server does, so a repeat the same day is free.

const plate = (reg) => (reg || "").replace(/\s/g, "").toUpperCase();
const pounds = (v) => `£${Number(v).toLocaleString("en-GB")}`;

// Asked before every paid lookup.
export const confirmPaid = (what, price) => window.confirm(
  `${what}\n\nThis is a paid Vehicle Data Global lookup: ${price || "price not set"}. `
  + "It's free if you already ran it today.",
);

// What the lookup really cost and what's left on the account.
export function LookupCost({ billing }) {
  if (!billing) return null;
  const cost = billing.cached ? "No charge: already looked up today."
    : billing.cost != null ? `Cost ${money(billing.cost)}.` : "Cost not given.";
  return (
    <div className="vd-cost">
      <p className="small muted">{cost}{billing.balance != null && ` Balance left ${money(billing.balance)}.`}</p>
      {billing.low && (
        <Alert tone="warning" title="Vehicle Data Global balance is low">
          {money(billing.balance)} left. Top up in your Vehicle Data Global account so lookups keep working.
        </Alert>
      )}
    </div>
  );
}

const ULEZ = { yes: "Should meet it", no: "Doesn't meet it", unknown: "Not known" };
const dayMonthYear = (v) => (v ? ukDate(v) : "");

// [label, value] rows for saved or just-found details. 0 is a real answer (an electric car's CO2).
export function detailRows(d) {
  if (!d) return [];
  const has = (k) => d[k] !== undefined && d[k] !== null && d[k] !== "";
  const row = (k, label, show) => (has(k) ? [[label, show ? show(d[k]) : String(d[k])]] : []);
  return [
    ...row("variant", "Version"),
    ...row("gearbox", "Gearbox", (v) => (has("gears") ? `${v}, ${d.gears} gears` : v)),
    ...row("drive", "Driven wheels"), ...row("body", "Body"), ...row("doors", "Doors"), ...row("seats", "Seats"),
    ...row("engine_cc", "Engine", (v) => `${v}cc`), ...row("power_bhp", "Power", (v) => `${v} bhp`),
    ...row("mpg", "MPG, combined"), ...row("co2", "CO2", (v) => `${v} g/km`), ...row("euro", "Euro standard"),
    ...row("ev_range", "Electric range", (v) => `${v} miles`),
    ...row("battery_kwh", "Battery", (v) => `${v} kWh`),
    ...row("ulez", "ULEZ (guide)", (v) => ULEZ[v] || ULEZ.unknown),
    ...row("road_tax", "Road tax, a year", (v) => money(v)),
    ...row("road_tax_premium", "Road tax if it was an expensive car new", (v) => money(v)),
    ...row("warranty_until", "Maker's warranty until", (v) => (
      `${dayMonthYear(v)}${has("warranty_miles") ? ` or ${Number(d.warranty_miles).toLocaleString("en-GB")} miles` : ""}`)),
    ...row("ncap", "Safety rating", (v) => `${v} stars`),
  ];
}

export function VehicleDetails({ details }) {
  const rows = detailRows(details);
  if (!rows.length) return null;
  return (
    <div className="stack-sm">
      <dl className="vd-details">
        {rows.map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}
      </dl>
      <p className="small muted">
        ULEZ, tax and warranty are guides. Confirm ULEZ on Transport for London's site before you tell a buyer.
      </p>
    </div>
  );
}

export function Flags({ flags, empty }) {
  if (!flags?.length) return empty ? <p className="small muted">{empty}</p> : null;
  return (
    <ul className="vd-flags">
      {flags.map((f) => (
        <li key={f.text} className={`is-${f.level}`}>
          {f.level === "red" ? <XCircle size={16} aria-label="Serious" /> : <AlertTriangle size={16} aria-label="Look into" />}
          <span>{f.text}</span>
        </li>
      ))}
    </ul>
  );
}

// Runs a paid lookup for one reg (and mileage). An answer that comes back after the reg changed is
// dropped, so it can never show against another car.
function usePaidLookup(url, params, key) {
  const [state, setState] = useState({});
  const now = useRef(key);
  now.current = key;
  useEffect(() => { setState({}); }, [key]);
  const run = async () => {
    setState({ busy: true });
    try {
      const result = await api.get(url, params);
      if (now.current === key) setState({ result });
    } catch (e) {
      if (now.current === key) setState({ error: e.message });
    }
  };
  return [state, run];
}

const PARTS = [["finance", "Outstanding finance"], ["writeoff", "Insurance write-off"], ["stolen", "Stolen"],
  ["mileage", "Mileage"]];
const PART_LOOK = {
  clear: { icon: CheckCircle2, word: "Clear" }, found: { icon: XCircle, word: "Found" },
  none: { icon: HelpCircle, word: "No record" }, not_checked: { icon: HelpCircle, word: "Not checked" },
};

// Finance, write-off, stolen and mileage for a reg.
export function HistoryCheck({ reg }) {
  const { meta, isAdmin } = useApp();
  const [{ busy, result, error }, lookUp] = usePaidLookup("/admin/api/vehicle-history", { reg }, plate(reg));
  if (!meta.lookups?.vdg || !isAdmin) return null;
  const price = meta.lookups.vdg_prices?.history;
  const run = () => { if (confirmPaid(`Run the full history check on ${plate(reg)}?`, price)) lookUp(); };
  return (
    <div className="stack-sm">
      <div className="vd-head">
        <Button size="sm" icon={ShieldCheck} busy={busy} disabled={!plate(reg)} onClick={run}>
          {result ? "Run history check again" : "Full history check"}
        </Button>
        <span className="small muted">
          {plate(reg) ? "Finance, write-off, stolen and mileage. Paid lookup." : "Add the reg to run a history check"}
        </span>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <>
          {result.warning && <Alert tone="warning">{result.warning}</Alert>}
          <ul className="vd-parts">
            {PARTS.map(([k, label]) => {
              const p = result.parts[k];
              const { icon: Icon, word } = PART_LOOK[p.state] || PART_LOOK.not_checked;
              return (
                <li key={k} className={`is-${p.state}`}>
                  <div className="vd-part-h"><b>{label}</b><span className="vd-state"><Icon size={16} />{word}</span></div>
                  <p className="small">{p.text}</p>
                  {p.records.map((r, i) => (
                    <p key={i} className="small vd-record"><b>{r.title}</b>{r.lines.length > 0 && ` · ${r.lines.join(" · ")}`}</p>
                  ))}
                </li>
              );
            })}
          </ul>
          <Flags flags={result.flags} />
          <p className="small muted">
            Results aren't saved: Vehicle Data Global only lets us keep them until midnight. Note anything you need.
          </p>
          <LookupCost billing={result.billing} />
        </>
      )}
    </div>
  );
}

// Reg and mileage in; details, value and things to look into out. mostToPay(sale) comes from the deal
// calculator, so the highest price uses the same target profit, costs and VAT.
export function BuyingCheck({ reg, mileage, target, mostToPay, onUse }) {
  const { meta, isAdmin } = useApp();
  const ready = plate(reg) && String(mileage ?? "").trim();
  const [{ busy, result, error }, lookUp] = usePaidLookup("/admin/api/buying-check", { reg, mileage },
    `${plate(reg)}|${mileage ?? ""}`);
  if (!meta.lookups?.vdg || !isAdmin) return null;
  const run = () => {
    if (confirmPaid(`Check ${plate(reg)} before you buy?`, meta.lookups.vdg_prices?.buying)) lookUp();
  };
  const car = result?.check;
  const values = result?.valuation?.values || [];
  const retail = values.find((v) => v.key === "DealerForecourt");
  return (
    <div className="vd-buying">
      <div className="vd-head">
        <Button size="sm" variant="primary" icon={ShieldCheck} busy={busy} disabled={!ready} onClick={run}>
          {result ? "Check again" : "Check this car"}
        </Button>
        <span className="small muted">
          {ready ? `Details, value and warnings, ${meta.lookups.vdg_prices?.buying || "paid"}` : "Add the reg and mileage to check it"}
        </span>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <>
          {[...new Set([car?.warning, result.valuation?.warning])].filter(Boolean)
            .map((x) => <Alert key={x} tone="warning">{x}</Alert>)}
          {car && (
            <p className="vd-car"><b>{car.make_model || result.reg}</b>
              <span className="small muted">{[car.colour, car.fuel, dayMonthYear(car.first_reg),
                car.keepers != null && `${car.keepers} previous keeper${car.keepers === 1 ? "" : "s"}`,
                car.mot_expiry && `MOT until ${ukDate(car.mot_expiry)}`,
                car.tax_status && `Tax: ${car.tax_status}`].filter(Boolean).join(" · ")}</span></p>
          )}
          <Flags flags={result.flags}
            empty={car && !car.plate_retained && car.parts.mot !== "not_checked" ? "No warnings in the DVLA record or MOT history." : ""} />
          {retail && (
            <div className="vd-most">
              <div>
                <span className="small muted">Selling at {pounds(retail.value)} (dealer forecourt)</span>
                <span className="small muted">Most to pay for {money(target)} profit</span>
              </div>
              <b>{money(mostToPay(retail.value))}</b>
              <Button size="sm" onClick={() => onUse({ sale: String(retail.value), title: car?.plate_retained ? "" : car?.make_model })}>
                Use this sale price
              </Button>
            </div>
          )}
          {values.length > 0 && (
            <details className="vd-more"><summary>All values</summary>
              <table className="table"><tbody>
                {values.map((v) => <tr key={v.key}><td>{v.label}</td><td className="r"><b>{pounds(v.value)}</b></td></tr>)}
              </tbody></table>
            </details>
          )}
          {car && !car.plate_retained && detailRows(car.details).length > 0 && (
            <details className="vd-more"><summary>Car details</summary><VehicleDetails details={car.details} /></details>
          )}
          {car?.advisories?.length > 0 && (
            <Alert tone="info" title="Advisories at the last MOT">{car.advisories.join(" · ")}</Alert>
          )}
          <div className="small muted"><b>Not checked</b>
            <ul className="vd-not">{result.not_checked.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <LookupCost billing={result.billing} />
        </>
      )}
      <HistoryCheck reg={reg} />
    </div>
  );
}
