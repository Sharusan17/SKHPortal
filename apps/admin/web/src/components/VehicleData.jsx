import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldCheck, XCircle } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { money, ukDate } from "../format.js";
import { Alert, Button } from "./ui.jsx";
import "./vehicle-data.css";

// Shared pieces for the paid Vehicle Data Global lookups. The server keeps every answer and uses it again
// before paying, so a saved one shows as soon as the page opens. Updating it is always a click, with its price.

const plate = (reg) => (reg || "").replace(/\s/g, "").toUpperCase();
const pounds = (v) => `£${Number(v).toLocaleString("en-GB")}`;

export const pence = (p) => (p >= 100 ? `£${(p / 100).toFixed(p % 100 ? 2 : 0)}` : `${p}p`);

// A button for a paid lookup, with its price on it, so nobody pays without seeing what it costs. A dear one
// (`ask`) is asked about first. `cost` is a key of meta.lookups.vdg_pence, or a number of pence.
// `free` says the answer is already saved, so the click costs nothing.
export function PaidButton({ cost, ask: question, free, checking, onClick, children, ...rest }) {
  const { meta } = useApp();
  const [asking, setAsking] = useState(false);
  const p = typeof cost === "number" ? cost : meta.lookups?.vdg_pence?.[cost];
  const ask = free ? null : question;
  useEffect(() => { setAsking(false); }, [ask]);
  if (asking) {
    return (
      <div className="vd-ask" role="group" aria-label="Confirm the cost">
        <span><b>{ask}</b> It costs about {pence(p)} + VAT, or nothing if it was already run today.</span>
        <Button size="sm" type="button" variant="primary" autoFocus onClick={() => { setAsking(false); onClick(); }}>
          Yes, run it
        </Button>
        <Button size="sm" type="button" onClick={() => setAsking(false)}>Cancel</Button>
      </div>
    );
  }
  return (
    <Button size="sm" type="button" className="vd-pay" {...rest} onClick={ask ? () => setAsking(true) : onClick}>
      {children}{checking ? <span className="vd-price">Checking…</span> : free ? <span className="vd-price">Saved, free</span> : p > 0 && <span className="vd-price">{pence(p)} + VAT</span>}
    </Button>
  );
}

// What each lookup would cost for this reg now: { details: { pence, saved_on }, spec, valuation, history }.
// pence 0 means it's already saved. Only { checking: true } until it's known.
export function useSaved(reg, mileage, again) {
  const { meta, version } = useApp();
  const on = !!meta.lookups?.vdg;
  const key = `${plate(reg)}|${mileage ?? ""}`;
  const [saved, setSaved] = useState({});
  useEffect(() => {
    if (!on || plate(reg).length < 2) return undefined;
    let live = true;
    const t = setTimeout(() => {
      api.get("/admin/api/vehicle-saved", { reg, mileage: mileage ?? "" }).then((r) => live && setSaved({ key, r })).catch(() => live && setSaved({ key, r: {} }));
    }, 300);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key, version, again]);
  if (saved.key === key) return saved.r;
  return on && plate(reg).length >= 2 ? { checking: true } : {};
}

// What the lookup really cost and what's left on the account.
export function LookupCost({ billing }) {
  const { meta } = useApp();
  if (!billing) return null;
  const on = billing.saved_on && billing.saved_on !== String(meta.today).slice(0, 10) ? ukDate(billing.saved_on) : null;
  const cost = billing.cached ? `No charge: ${on ? `saved from ${on}` : "already looked up today"}.`
    : `${billing.cost != null ? `Cost ${money(billing.cost)}.` : "Cost not given."}${on ? ` Some of it was saved from ${on}.` : ""}`;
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
const metres = (mm) => `${(Number(mm) / 1000).toFixed(2)} m`;
const kilos = (v) => `${Number(v).toLocaleString("en-GB")} kg`;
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
    ...row("keepers", "Previous keepers"),
    ...row("zero_sixty", "0 to 60 mph", (v) => `${v} seconds`), ...row("top_speed", "Top speed", (v) => `${v} mph`),
    ...row("torque_nm", "Torque", (v) => `${v} Nm`),
    ...(has("length_mm") && has("width_mm") ? [["Length and width", `${metres(d.length_mm)} x ${metres(d.width_mm)}`]] : []),
    ...row("height_mm", "Height", metres), ...row("weight_kg", "Weight", kilos),
    ...row("tow_kg", "Can tow, braked trailer", kilos),
    ...row("charge_kw", "Fastest charging", (v) => `${v} kW`),
    ...row("charge_minutes", "10% to 80% charge, at best", (v) => `${v} minutes`),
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
// dropped, so it can never show against another car. With `showSaved`, a saved answer shows by itself, free.
function usePaidLookup(url, params, key, showSaved = false) {
  const [state, setState] = useState({});
  const now = useRef(key);
  now.current = key;
  useEffect(() => {
    setState({});
    if (!showSaved) return undefined;
    const t = setTimeout(async () => {
      try {
        const result = await api.get(url, { ...params, saved: true });
        if (result && now.current === key) setState((s) => (s.busy || s.result || s.error ? s : { result }));
      } catch { /* the button still works */ }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, showSaved]);
  const run = async (again) => {
    setState((s) => ({ result: s.result, busy: true }));
    try {
      const result = await api.get(url, again === true ? { ...params, again: true } : params);
      if (now.current === key) setState({ result });
    } catch (e) {
      if (now.current === key) setState((s) => ({ result: s.result, error: e.message }));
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
  const { meta } = useApp();
  const on = !!meta.lookups?.vdg;
  const [{ busy, result, error }, lookUp] = usePaidLookup("/admin/api/vehicle-history", { reg }, plate(reg), on && !!plate(reg));
  if (!on) return null;
  const from = result?.billing.saved_on;
  const older = from && from !== String(meta.today).slice(0, 10);
  return (
    <div className="stack-sm">
      <div className="vd-head">
        <PaidButton icon={ShieldCheck} cost="history" ask={`Run the full history check on ${plate(reg)}?`}
          busy={busy} disabled={!plate(reg)} onClick={() => lookUp(!!result)}>
          {result ? "Run history check again" : "Full history check"}
        </PaidButton>
        <span className="small muted">
          {plate(reg) ? "Finance, write-off, stolen and mileage" : "Add the reg to run a history check"}
        </span>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {result && (
        <>
          {result.warning && <Alert tone="warning">{result.warning}</Alert>}
          {older && (
            <Alert tone="warning" title={`This check is from ${ukDate(from)}`}>
              Finance, theft and write-off records can change any day. Run it again before you buy the car.
            </Alert>
          )}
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
          <LookupCost billing={result.billing} />
        </>
      )}
    </div>
  );
}

// Reg and mileage in; details, value and things to look into out. mostToPay(sale) comes from the deal
// calculator, so the highest price uses the same target profit, costs and VAT.
export function BuyingCheck({ reg, mileage, target, mostToPay, onUse }) {
  const { meta } = useApp();
  const ready = plate(reg) && String(mileage ?? "").trim();
  const [{ busy, result, error }, lookUp] = usePaidLookup("/admin/api/buying-check", { reg, mileage },
    `${plate(reg)}|${mileage ?? ""}`, !!meta.lookups?.vdg && !!ready);
  const saved = useSaved(reg, mileage, result);
  if (!meta.lookups?.vdg) return null;
  // Only what's missing or out of date is paid for. Once it's all there, checking again buys all of it.
  const left = saved.details && saved.valuation ? saved.details.pence + saved.valuation.pence : null;
  const again = !!result && left === 0;
  const car = result?.check;
  const values = result?.valuation?.values || [];
  const retail = values.find((v) => v.key === "DealerForecourt");
  return (
    <div className="vd-buying">
      <div className="vd-head">
        <PaidButton variant={again ? "secondary" : "primary"} icon={ShieldCheck} cost={again || left === null ? "buying" : left}
          free={!result && left === 0} busy={busy} disabled={!ready} onClick={() => lookUp(again)}>
          {again ? "Check again" : result ? "Update" : "Check this car"}
        </PaidButton>
        <span className="small muted">
          {ready ? "Details, value and warnings" : "Add the reg and mileage to check it"}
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
                <span className="small muted">Selling at {pounds(retail.value)} (dealer forecourt
                  {result.valuation.billing.saved_on && `, valued on ${ukDate(result.valuation.billing.saved_on)}`})</span>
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

// Service invoices: the make and model from the reg. Free for a car we already know (stock or an earlier
// invoice); any other car can be looked up. Only fills an empty box.
export function CarFromReg({ reg, makeModel, onFill }) {
  const { meta } = useApp();
  const [state, setState] = useState({});
  const key = plate(reg);
  const latest = useRef({});
  latest.current = { key, makeModel, onFill };
  const filled = useRef(""); // what we put in the box, so it goes when the reg changes
  const fill = (v) => { filled.current = v; latest.current.onFill(v); };
  useEffect(() => {
    setState({});
    const ours = filled.current && latest.current.makeModel === filled.current;
    if (ours) latest.current.onFill("");
    filled.current = "";
    if (key.length < 2 || (latest.current.makeModel.trim() && !ours)) return undefined;
    const t = setTimeout(async () => {
      try {
        const r = await api.get("/admin/api/dealer/service-invoices/car", { reg: key });
        const now = latest.current;
        if (now.key !== key) return;
        if (r.make_model && !now.makeModel.trim()) {
          fill(r.make_model);
          setState({ note: r.source === "stock" ? "Filled in from your stock book." : "Filled in from its last invoice." });
        } else if (!r.make_model) setState({ unknown: true });
      } catch { /* the box can still be typed in */ }
    }, 400);
    return () => clearTimeout(t);
  }, [key]);

  const paid = !!meta.lookups?.vdg;
  const canLookUp = paid || meta.lookups?.dvla || meta.lookups?.mot;
  const lookUp = async () => {
    setState({ unknown: true, busy: true });
    try {
      const r = await api.get("/admin/api/vehicle-lookup", { reg: key, only: "name" });
      const now = latest.current;
      if (now.key !== key) return;
      if (r.plate_retained) setState({ warning: `${r.warning} Nothing was filled in.`, billing: r.billing });
      else {
        if (r.make_model && !now.makeModel.trim()) fill(r.make_model);
        setState({ note: r.make_model ? `Found ${r.make_model}.` : "No make or model came back.", billing: r.billing });
      }
    } catch (e) {
      if (latest.current.key === key) setState({ unknown: true, error: e.message });
    }
  };
  const ask = state.unknown && canLookUp && !makeModel.trim();
  if (!ask && !state.note && !state.warning && !state.error) return null;
  return (
    <div className="stack-sm">
      {ask && (
        <div className="vd-head">
          {paid ? <PaidButton cost="mot" busy={state.busy} onClick={lookUp}>Look up the reg</PaidButton>
            : <Button size="sm" type="button" busy={state.busy} onClick={lookUp}>Look up the reg</Button>}
          <span className="small muted">
            Fills in the make and model.
            {paid && ` About ${pence(meta.lookups.vdg_pence?.details ?? 0)} if the car is too new for an MOT.`}
          </span>
        </div>
      )}
      {state.note && <p className="small muted" role="status">{state.note}</p>}
      {state.warning && <Alert tone="warning">{state.warning}</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <LookupCost billing={state.billing} />
    </div>
  );
}

const pressure = (p) => (p ? [p.psi && `${p.psi} psi`, p.bar && `${p.bar} bar`].filter(Boolean).join(" / ") : "Not given");
const axleRows = (name, a) => (a ? [
  [`${name} tyre`, [a.size, a.rating, a.run_flat && "run flat"].filter(Boolean).join(" ")],
  [`${name} pressure`, pressure(a.pressure)],
  ...(a.laden ? [[`${name} pressure, fully loaded`, pressure(a.laden)]] : []),
] : []);

// For the workshop: tyre sizes, pressures and wheel torque, and the starter battery, from the reg.
export function WorkshopLookup({ reg }) {
  const { meta } = useApp();
  const [tyres, getTyres] = usePaidLookup("/admin/api/vehicle-tyres", { reg }, plate(reg));
  const [battery, getBattery] = usePaidLookup("/admin/api/vehicle-battery", { reg }, plate(reg));
  if (!meta.lookups?.vdg) return null;
  return (
    <div className="stack-sm">
      <div className="vd-head">
        <PaidButton cost="tyres" busy={tyres.busy} disabled={!plate(reg)} onClick={getTyres}>Tyres and torque</PaidButton>
        <PaidButton cost="battery" busy={battery.busy} disabled={!plate(reg)} onClick={getBattery}>Battery</PaidButton>
        <span className="small muted">{plate(reg) ? "Not printed on the invoice." : "Add the reg to look these up"}</span>
      </div>
      {tyres.error && <Alert tone="error">{tyres.error}</Alert>}
      {tyres.result && (
        <>
          {tyres.result.warning && <Alert tone="warning">{tyres.result.warning}</Alert>}
          {tyres.result.fits.map((f, i) => (
            <details key={i} className="vd-more" open={i === 0}>
              <summary>{(f.front || f.rear).size}{f.standard && " (standard)"}</summary>
              <dl className="vd-details">
                {[...axleRows("Front", f.front), ...axleRows("Rear", f.rear),
                  ["Wheel torque", f.torque_nm ? `${f.torque_nm} Nm` : "Not given"],
                  ...(f.head_mm ? [["Socket", `${f.head_mm} mm`]] : []), ...(f.thread ? [["Thread", f.thread]] : []),
                ].map(([label, v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}
              </dl>
            </details>
          ))}
          <p className="small muted">Listed for the model. Check the size on the tyre and the car&apos;s own pressure label.</p>
          <LookupCost billing={tyres.result.billing} />
        </>
      )}
      {battery.error && <Alert tone="error">{battery.error}</Alert>}
      {battery.result && (
        <>
          {battery.result.warning && <Alert tone="warning">{battery.result.warning}</Alert>}
          <dl className="vd-details">
            {battery.result.batteries.map((b, i) => (
              <div key={i}><dt>{b.fits || "Battery"}</dt>
                <dd>{b.code}{b.start_stop === true && ", for stop-start"}{b.start_stop === false && ", not for stop-start"}</dd></div>
            ))}
          </dl>
          <LookupCost billing={battery.result.billing} />
        </>
      )}
    </div>
  );
}

// Postcode in, pick an address; onPick gets its lines.
export function AddressFinder({ onPick }) {
  const { meta } = useApp();
  const [postcode, setPostcode] = useState("");
  const pc = plate(postcode);
  const [{ busy, result, error }, lookUp] = usePaidLookup("/admin/api/address-lookup", { postcode }, pc);
  if (!meta.lookups?.vdg) return null;
  return (
    <div className="vd-address">
      <div className="vd-head">
        <input className="input" value={postcode} placeholder="Postcode" aria-label="Postcode to find an address"
          autoComplete="off" onChange={(e) => setPostcode(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (pc && !busy) lookUp(); } }} />
        <PaidButton cost="address" busy={busy} disabled={!pc} onClick={lookUp}>Find address</PaidButton>
      </div>
      {error && <p className="small" role="alert" style={{ color: "var(--red)", margin: 0 }}>{error}</p>}
      {result && (
        <>
          <select className="input" aria-label="Pick the address" defaultValue=""
            onChange={(e) => { if (e.target.value !== "") onPick(result.addresses[Number(e.target.value)].lines); }}>
            <option value="" disabled>{`Pick from ${result.addresses.length} address${result.addresses.length === 1 ? "" : "es"}`}</option>
            {result.addresses.map((a, i) => <option key={i} value={i}>{a.label}</option>)}
          </select>
          <LookupCost billing={result.billing} />
        </>
      )}
    </div>
  );
}
