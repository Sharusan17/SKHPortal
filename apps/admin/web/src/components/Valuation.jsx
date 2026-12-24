import { useEffect, useState } from "react";
import { PoundSterling } from "lucide-react";
import { api } from "../api.js";
import { Button } from "./ui.jsx";
import { useApp } from "../context.js";
import { confirmPaid, LookupCost } from "./VehicleData.jsx";

// Vehicle Data Global valuation for a reg at a mileage. Each lookup is paid (about 20p), so it only
// runs on a click; the same reg and mileage again that day comes from the server's cache for free.
// Values stay in the dealer kit: they're never sent to the website.
export default function Valuation({ reg, mileage, onUseRetail, compact = false }) {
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
    <div className={"dk-val" + (compact ? " compact" : "")}>
      <div className="dk-val-head">
        <Button size="sm" icon={PoundSterling} busy={busy} disabled={!ready} onClick={run}>
          {result ? "Value again" : "Get valuation"}
        </Button>
        <span className="small muted">
          {ready ? `Vehicle Data Global, ${price} a lookup` : "Add the reg and mileage to get a valuation"}
        </span>
      </div>
      {error && <p className="small" style={{ color: "var(--red, #b42318)", margin: 0 }}>{error}</p>}
      {result && (
        <div className="dk-val-body">
          {result.warning && <p className="small" style={{ margin: 0 }}><b>{result.warning}</b></p>}
          {result.description && <p className="small muted" style={{ margin: 0 }}>
            {result.description} at {Number(result.mileage).toLocaleString("en-GB")} miles
          </p>}
          <table className="table dk-val-table">
            <tbody>
              {result.values.map((v) => (
                <tr key={v.key}>
                  <td>{v.label}</td>
                  <td className="r"><b>£{v.value.toLocaleString("en-GB")}</b></td>
                  {onUseRetail && (
                    <td className="r">
                      {v.key === "DealerForecourt" && (
                        <button type="button" className="link-button" title="Use as the expected sale price"
                          onClick={() => onUseRetail(v.value)}>
                          Use this
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted" style={{ margin: 0 }}>A guide from market data for your own use. Not shown on the website.</p>
          <LookupCost billing={result.billing} />
        </div>
      )}
      <style>{`.dk-val { display: grid; gap: 8px; }
        .dk-val-head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
        .dk-val-body { display: grid; gap: 6px; }
        .dk-val-table td { padding: 6px 8px; }
        .dk-val .link-button { background: none; border: 0; padding: 0; color: var(--accent, inherit);
          text-decoration: underline; cursor: pointer; font: inherit; font-size: 13px; white-space: nowrap; }`}</style>
    </div>
  );
}
