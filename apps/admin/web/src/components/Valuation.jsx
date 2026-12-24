import { useEffect, useState } from "react";
import { PoundSterling } from "lucide-react";
import { api } from "../api.js";
import { Button } from "./ui.jsx";
import { useApp } from "../context.js";
import { confirmPaid, LookupCost } from "./VehicleData.jsx";

// Vehicle Data Global valuation for a reg at a mileage. Each lookup is paid (about 20p), so it only
// runs on a click; the same reg and mileage again that day comes from the server's cache for free.
// Values stay in the dealer kit: they're never sent to the website.
const MAIN = [["DealerForecourt", "Sell for", "Dealer forecourt"], ["PartExchange", "Part exchange", "To take it in"],
  ["TradeAverage", "Trade average", "To buy from the trade"]];
const GROUPS = [
  ["Trade and auction", [["TradeRetail", "Trade retail"], ["Auction", "Auction"], ["TradePoor", "Trade, poor condition"]]],
  ["Private sale", [["PrivateClean", "Clean"], ["PrivateAverage", "Average"]]],
  ["When new", [["OnTheRoad", "On the road"]]],
];

// All the prices that came back: the three used most, then the rest in groups. Missing ones are left out.
function Prices({ values }) {
  const price = Object.fromEntries(values.map((v) => [v.key, `£${v.value.toLocaleString("en-GB")}`]));
  const main = MAIN.filter(([k]) => price[k]);
  const groups = GROUPS.map(([name, rows]) => [name, rows.filter(([k]) => price[k])]).filter(([, rows]) => rows.length);
  return (
    <>
      {main.length > 0 && (
        <dl className="dk-val-main">
          {main.map(([k, label, hint]) => (
            <div key={k} className={k === "DealerForecourt" ? "is-first" : ""}>
              <dt>{label}</dt><dd>{price[k]}<small>{hint}</small></dd>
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

export default function Valuation({ reg, mileage }) {
  const { meta, isAdmin } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const key = `${(reg || "").replace(/\s/g, "").toUpperCase()}|${mileage || ""}`;
  useEffect(() => { setResult(null); setError(""); }, [key]);

  if (!meta.lookups?.vdg || !isAdmin) return null;
  const price = meta.lookups.vdg_prices?.valuation || "paid";
  const ready = (reg || "").trim() && String(mileage || "").trim();

  const run = async () => {
    if (!confirmPaid(`Get a valuation for ${reg.trim().toUpperCase()}?`, price)) return;
    setBusy(true);
    setError("");
    try {
      setResult(await api.get("/admin/api/vehicle-valuation", { reg, mileage }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dk-val">
      <div className="dk-val-head">
        {result && (
          <div className="dk-val-car">
            <b>{result.description || reg.trim().toUpperCase()}</b>
            <span className="small muted">at {Number(result.mileage).toLocaleString("en-GB")} miles</span>
          </div>
        )}
        <Button size="sm" icon={PoundSterling} busy={busy} disabled={!ready} onClick={run}
          title={`Vehicle Data Global, ${price} a lookup`}>
          {result ? "Value again" : "Get valuation"}
        </Button>
        {!result && (
          <span className="small muted">
            {ready ? `Vehicle Data Global, ${price} a lookup` : "Add the reg and mileage to get a valuation"}
          </span>
        )}
      </div>
      {error && <p className="small" style={{ color: "var(--red, #b42318)", margin: 0 }}>{error}</p>}
      {result && (
        <>
          {result.warning && <p className="small" style={{ margin: 0 }}><b>{result.warning}</b></p>}
          <Prices values={result.values} />
          <div className="dk-val-foot">
            <p className="small muted">A guide for your own use. Not shown on the website.</p>
            <LookupCost billing={result.billing} />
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
