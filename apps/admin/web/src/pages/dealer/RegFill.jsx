import { useState } from "react";
import { Search } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Button } from "../../components/ui.jsx";
import { LookupCost, PaidButton, useSaved } from "../../components/VehicleData.jsx";
import { useApp } from "../../context.js";
import { LOOKUPS, LookupChoices, savedChoice } from "../stock/LookupChoices.jsx";

const PARTS = ["details", "spec"]; // no value: a sold car shows no price
const plate = (v) => (v || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
// The look-up writes every name like "Bmw", and customers see this one.
const proper = (name) => (name || "").replace(/^(bmw|mg|ds|byd|gwm|kgm|tvr|ldv|gmc)\b/i, (x) => x.toUpperCase());

// Finds a display-as-sold car from its reg. onReg gets the reg as it's typed.
// onFound({ plate, fields, features, trim, spec }) gets what was found, which AddSold saves with the car.
export default function RegFill({ start = "", options, onFound, onReg }) {
  const { meta } = useApp();
  const paid = !!meta.lookups?.vdg;
  const canLookUp = !!(paid || meta.lookups?.dvla || meta.lookups?.mot);
  const prices = meta.lookups?.vdg_pence || {};
  const [reg, setRegOnly] = useState(start);
  const setReg = (v) => { setRegOnly(v); onReg?.(v); };
  const [want, setWant] = useState(() => {
    const last = savedChoice().filter((k) => PARTS.includes(k));
    return last.length ? last : PARTS;
  });
  const [got, setGot] = useState(null); // { plate, have, extras, r }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = useSaved(reg, "", got);
  if (!canLookUp) return null;

  const same = got?.plate === plate(reg) ? got : null;
  const have = same?.have || [];
  const toBuy = PARTS.filter((k) => want.includes(k) && !have.includes(k));
  const price = (k) => saved[k]?.pence ?? prices[LOOKUPS.find((x) => x.key === k).cost] ?? 0;
  const total = toBuy.reduce((sum, k) => sum + price(k), 0);

  const lookUp = async () => {
    if (!plate(reg)) { setError("Type the reg first."); document.getElementById("sd-reg")?.focus(); return; }
    setBusy(true);
    setError("");
    try {
      const r = await api.get(`/admin/api/vehicle-${paid ? "everything" : "lookup"}`, paid ? { reg, parts: toBuy.join(",") } : { reg });
      const now = { plate: plate(r.reg || reg), r, have: [...have], extras: same?.extras || [] };
      if (!r.plate_retained) { // a plate on another car: fill nothing in
        const { make, model, year } = r.spec || {};
        const l = r.listing || {};
        const pick = (k) => (options[k].includes(l[k]) ? l[k] : "");
        if (r.parts?.details === "ok") now.have.push("details");
        if (r.spec) { now.have.push("spec"); now.extras = (r.spec.optional || []).map((x) => x.label); }
        onFound({
          plate: now.plate,
          fields: {
            title: proper(r.make_model || [make, model].filter(Boolean).join(" ")), brand: proper(r.make || make),
            year: (r.first_reg || "").slice(0, 4) || year, mileage: r.last_mot_miles, colour: r.colour,
            body: pick("body"), fuel: pick("fuel"), gearbox: pick("gearbox"), engine_cc: l.engine_cc, mpg: l.mpg, seats: l.seats,
          },
          features: (r.spec?.standard || []).map((x) => x.key),
          trim: l.trim || "", spec: r.spec || null,
        });
      }
      setGot(now);
      setReg(r.reg || reg);
    } catch (e) {
      setError(`${e.message} You can still type it in yourself.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 className="ac-step">Fill it in from the reg</h3>
      <div className="ac-reg">
        <label className="ac-plate">
          <span aria-hidden="true">UK</span>
          <input id="sd-reg" aria-label="Reg" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10}
            value={reg} aria-describedby="sd-look" onChange={(e) => { setError(""); setReg(e.target.value); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !busy) { if (paid) document.getElementById("sd-go")?.focus(); else lookUp(); } }} />
        </label>
        {!paid && <Button variant="primary" icon={Search} busy={busy} onClick={lookUp}>Get the car's details</Button>}
      </div>
      {paid && (
        <>
          <LookupChoices keys={PARTS} want={want} have={have} price={price} checking={saved.checking}
            onToggle={(k) => { setError(""); setWant((w) => (w.includes(k) ? w.filter((x) => x !== k) : [...w, k])); }} />
          <div className="ac-go">
            <PaidButton id="sd-go" size="md" variant="primary" icon={Search} cost={total} free={toBuy.length > 0 && total === 0}
              checking={toBuy.length > 0 && saved.checking} busy={busy} disabled={!toBuy.length} onClick={lookUp}>
              {toBuy.length ? (have.length ? "Look up the rest" : "Look up") : have.length ? "All found" : "Pick what to look up"}
            </PaidButton>
          </div>
        </>
      )}
      <div id="sd-look" className="stack-sm" aria-live="polite" style={{ marginTop: 10 }}>
        {error && <p className="field-error">{error}</p>}
        {same?.r.plate_retained && <Alert tone="warning">{same.r.warning} Nothing has been filled in.</Alert>}
        {same && !same.r.plate_retained && (
          <>
            {same.r.warning && <Alert tone="warning">{same.r.warning}</Alert>}
            <p className="small">
              Found. Check the make and model below, as the DVLA shortens model names. The rest is filled in on the car's page.{" "}
              {have.includes("details") && "The mileage is from the last MOT. "}
              {have.includes("spec") && "Features are for the model, so untick any this car doesn't have."}
            </p>
            {same.extras.length > 0 && <p className="small muted">It may also have: {same.extras.join(", ")}. Tick them on the next page if it does.</p>}
            {same.r.errors?.length > 0 && <p className="small muted">{same.r.errors.join(" ")}</p>}
          </>
        )}
        {same && <LookupCost billing={same.r.billing} />}
        <p className="small muted">
          {paid ? "Prices are about right and before VAT. Anything already saved for the reg is free. " : "Free. "}
          The reg isn't shown on the website unless you switch it on. Or skip this and type the make and model in below.
        </p>
      </div>
    </div>
  );
}
