import { useEffect, useRef, useState } from "react";
import { Clock, PoundSterling, RefreshCw } from "lucide-react";
import { api } from "../api.js";
import { useApp } from "../context.js";
import { ukDate } from "../format.js";
import { LookupCost, PaidButton } from "./VehicleData.jsx";

// A car's value at a mileage, from Vehicle Data Global. The last one is saved and shows as soon as the page opens.
// It's never looked up again by itself: after 30 days it's flagged, and Update says what it costs.
// Values stay in the dealer kit: they're never sent to the website as they are.
const MAIN = [["DealerForecourt", "Sell for", "Dealer forecourt"], ["PartExchange", "Part exchange", "To take it in"],
  ["TradeAverage", "Trade average", "To buy from the trade"]];
const GROUPS = [
  ["Trade and auction", [["TradeRetail", "Trade retail"], ["Auction", "Auction"], ["TradePoor", "Trade, poor condition"]]],
  ["Private sale", [["PrivateClean", "Clean"], ["PrivateAverage", "Average"]]],
  ["When new", [["OnTheRoad", "On the road"]]],
];

// All the prices that came back: the three used most, then the rest in groups. Missing ones are left out.
function Prices({ values, before }) {
  const price = Object.fromEntries(values.map((v) => [v.key, `£${v.value.toLocaleString("en-GB")}`]));
  const was = (k) => before?.values[k] && `was £${before.values[k].toLocaleString("en-GB")} on ${ukDate(before.saved_on)}`;
  const main = MAIN.filter(([k]) => price[k]);
  const groups = GROUPS.map(([name, rows]) => [name, rows.filter(([k]) => price[k])]).filter(([, rows]) => rows.length);
  return (
    <>
      {main.length > 0 && (
        <dl className="dk-val-main">
          {main.map(([k, label, hint]) => (
            <div key={k} className={k === "DealerForecourt" ? "is-first" : ""}>
              <dt>{label}</dt><dd>{price[k]}<small>{was(k) || hint}</small></dd>
            </div>
          ))}
        </dl>
      )}
      {groups.length > 0 && (
        <div className="dk-val-groups">
          {groups.map(([name, rows]) => (
            <section key={name}>
              <h4>{name}</h4>
              <dl>{rows.map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{price[k]}</dd></div>)}</dl>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

// The saved value for a car, and a way to look it up (paid only if there's none that's still good).
function useValue(reg, mileage) {
  const { meta, version } = useApp();
  const on = !!meta.lookups?.vdg;
  const key = `${(reg || "").replace(/\s/g, "").toUpperCase()}|${mileage || ""}`;
  const now = useRef(key);
  now.current = key;
  const [state, setState] = useState({});
  const mine = state.key === key ? state : {};
  const load = async () => (reg || "").trim().length > 1 && api.get("/admin/api/vehicle-valuation", { reg, mileage: mileage || "", saved: true });
  useEffect(() => {
    if (!on) return undefined;
    const t = setTimeout(async () => {
      const value = await load().catch(() => null);
      if (now.current === key) setState((s) => (s.key === key && s.busy ? s : { ...(s.key === key ? s : {}), key, value }));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key, version]);
  const update = async () => {
    const { value } = mine;
    setState({ key, value, busy: true });
    try {
      const again = !!value && !value.old && !value.far; // still good, but a new one was asked for
      const found = await api.get("/admin/api/vehicle-valuation", { reg, mileage, ...(again ? { again: true } : {}) });
      const next = (await load().catch(() => null)) || found;
      if (now.current === key) setState({ key, value: next, billing: found.billing });
      return true;
    } catch (e) {
      if (now.current === key) setState({ key, value, error: e.message });
      return false;
    }
  };
  return { on, ...mine, update };
}

const outOfDate = (value, mileage) => (value?.old ? `This value is ${value.days} days old`
  : value?.far ? `This value was for ${Number(value.mileage).toLocaleString("en-GB")} miles, not ${Number(mileage).toLocaleString("en-GB")}` : "");

// The flag: says why the value needs updating, with the button to do it.
function Flag({ text, hint, busy, disabled, onUpdate, error }) {
  return (
    <div className="vd-stale" role="status">
      <Clock size={18} aria-hidden="true" />
      <span><b>{text}</b>{hint && <small>{hint}</small>}{error && <small className="is-error">{error}</small>}</span>
      <PaidButton variant="primary" icon={RefreshCw} cost="valuation" busy={busy} disabled={disabled} onClick={onUpdate}>Update</PaidButton>
    </div>
  );
}

// For the top of a car's page: nothing at all while its value is up to date (or it has none).
export function ValueFlag({ reg, mileage }) {
  const { refresh } = useApp();
  const { on, value, busy, error, update } = useValue(reg, mileage);
  const why = outOfDate(value, mileage);
  if (!on || !why) return null;
  const retail = value.values.find((v) => v.key === "DealerForecourt");
  return (
    <Flag text={why} hint={retail && `Dealer forecourt £${retail.value.toLocaleString("en-GB")} on ${ukDate(value.saved_on)}`}
      busy={busy} disabled={!String(mileage || "").trim()} error={error} onUpdate={async () => { if (await update()) refresh(); }} />
  );
}

export default function Valuation({ reg, mileage }) {
  const { on, value, billing, busy, error, update } = useValue(reg, mileage);
  if (!on) return null;
  const ready = (reg || "").trim() && String(mileage || "").trim();
  const why = outOfDate(value, mileage);
  return (
    <div className="dk-val">
      {why && <Flag text={why} hint="It's only looked up again if you press Update." busy={busy} disabled={!ready} onUpdate={update} />}
      <div className="dk-val-head">
        {value && (
          <div className="dk-val-car">
            <b>{value.description || reg.trim().toUpperCase()}</b>
            <span className="small muted">at {Number(value.mileage).toLocaleString("en-GB")} miles
              {value.saved_on && `, valued on ${ukDate(value.saved_on)}`}</span>
          </div>
        )}
        {!why && (
          <PaidButton icon={value ? RefreshCw : PoundSterling} cost="valuation" busy={busy} disabled={!ready} onClick={update}>
            {value ? "Update" : "Get valuation"}
          </PaidButton>
        )}
        {!value && !ready && <span className="small muted">Add the reg and mileage to get a valuation</span>}
      </div>
      {error && <p className="small" style={{ color: "var(--red, #b42318)", margin: 0 }}>{error}</p>}
      {value && (
        <>
          {value.warning && <p className="small" style={{ margin: 0 }}><b>{value.warning}</b></p>}
          <Prices values={value.values} before={value.before} />
          <div className="dk-val-foot">
            <p className="small muted">A guide for your own use. Not shown on the website.</p>
            <LookupCost billing={billing} />
          </div>
        </>
      )}
      <style>{`.dk-val { display: grid; gap: 16px; container-type: inline-size; }
        .dk-val dl, .dk-val dd, .dk-val h4, .dk-val-foot p { margin: 0; }
        .dk-val-head { display: flex; gap: 10px 16px; align-items: center; flex-wrap: wrap; }
        .dk-val-car { display: grid; gap: 2px; flex: 1 1 240px; min-width: 0; }
        .dk-val-main { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
        .dk-val-main > div { display: grid; gap: 4px; align-content: start; padding: 14px 16px; border-radius: 12px;
          background: var(--surface-2); }
        .dk-val-main dt { font-size: 13px; font-weight: 600; }
        .dk-val-main dd { font-size: 26px; font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; }
        .dk-val-main small { display: block; margin-top: 4px; font-size: 12px; font-weight: 400; color: var(--muted); }
        .dk-val-main .is-first { background: var(--ace-navy); color: #fff; }
        .dk-val-main .is-first small { color: rgba(255, 255, 255, .78); }
        .dk-val-groups { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px 28px; }
        .dk-val-groups h4 { padding-bottom: 6px; border-bottom: 1px solid var(--border); font-size: 13px; font-weight: 600; }
        .dk-val-groups dl > div { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0 0; font-size: 14px; }
        .dk-val-groups dt { color: var(--muted); }
        .dk-val-groups dd { font-weight: 600; font-variant-numeric: tabular-nums; }
        .dk-val-foot { display: flex; flex-wrap: wrap; gap: 2px 14px; }
        @container (max-width: 560px) {
          .dk-val-main { grid-template-columns: 1fr 1fr; }
          .dk-val-main .is-first { grid-column: 1 / -1; }
          .dk-val-main dd { font-size: 22px; }
          .dk-val-groups { grid-template-columns: 1fr; }
        }`}</style>
    </div>
  );
}
