import { useState } from "react";
import { AlertTriangle, Plus, Search, X } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Button, Card, Field, IconButton, Input, MoneyInput, Segmented, Toggle, useAction, useToast,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { confirmPaid, detailRows, Flags, LookupCost, VehicleDetails } from "../../components/VehicleData.jsx";
import { todayIso, ukDate } from "../../format.js";

const SCHEME_HINT = "Margin: no VAT shown on the purchase. Standard: VAT shown.";

const blankCar = (today, scheme) => ({
  reg: "", makeModel: "", scheme, date: today, price: "", vat: "",
  invoiceNo: "", seller: "", colour: "", firstReg: "", mileage: "",
});

// A car sent over from Cars to Buy ("Mark as bought"): read once, then cleared.
const takeHandoff = () => {
  try {
    const raw = sessionStorage.getItem("dk-new-car");
    if (!raw) return null;
    sessionStorage.removeItem("dk-new-car");
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

// Today's value: for the dealer only, never saved or sent to the website.
function FoundValue({ v, atMot }) {
  return (
    <div className="stack-sm">
      <b>Value at {Number(v.mileage).toLocaleString("en-GB")} miles{atMot && ", from the last MOT"}</b>
      <dl className="vd-details">
        {v.values.map((x) => <div key={x.key}><dt>{x.label}</dt><dd>£{x.value.toLocaleString("en-GB")}</dd></div>)}
      </dl>
      <p className="small muted">
        A guide for you only. It isn't saved or shown on the website.
        {atMot && " For a closer value, type today's mileage and press the button again. Only the value is charged again."}
      </p>
    </div>
  );
}

const DRAFT = [["fuel", "Fuel"], ["gearbox", "Gearbox"], ["body", "Body"], ["engine_cc", "Engine", (x) => `${x}cc`],
  ["mpg", "MPG"], ["seats", "Seats"]];

// What goes into the car's website draft. It's never published from here.
function DraftParts({ found, draft, setDraft, ticks, setTicks }) {
  const l = found.listing || {};
  const parts = DRAFT.filter(([k]) => l[k]).map(([k, label, show]) => `${label} ${show ? show(l[k]) : l[k]}`);
  const { standard = [], optional = [] } = found.spec || {};
  if (!parts.length && !standard.length && !optional.length) return null;
  const chip = (it) => (
    <button key={it.key} type="button" title={it.source} aria-pressed={ticks.includes(it.key)}
      className={"vd-chip" + (ticks.includes(it.key) ? " on" : "")}
      onClick={() => setTicks((t) => (t.includes(it.key) ? t.filter((k) => k !== it.key) : [...t, it.key]))}>
      {ticks.includes(it.key) ? "✓ " : "+ "}{it.label}
    </button>
  );
  return (
    <div className="stack-sm">
      <Toggle checked={draft} onChange={setDraft} label="Fill in the website draft too" />
      {draft && (
        <>
          {parts.length > 0 && <p className="small">{parts.join(", ")}</p>}
          {standard.length > 0 && <div className="vd-chips"><span className="small muted">Standard on this model</span>{standard.map(chip)}</div>}
          {optional.length > 0 && <div className="vd-chips"><span className="small muted">Extras: tick if it has them</span>{optional.map(chip)}</div>}
          <p className="small muted">
            {(standard.length > 0 || optional.length > 0) && "Features are for the model, not this exact car: untick any it doesn't have. "}
            Nothing goes live until you publish it on the Website tab.
          </p>
        </>
      )}
    </div>
  );
}

// Add-a-car form, opened from the page header. Line fields give the reference look.
export default function AddCar({ onClose }) {
  const { meta, refresh, isAdmin, site } = useApp();
  const hasWebsite = site?.website !== false; // SKH stops running the car website once ACE has its own
  const today = meta.today || todayIso();
  const schemes = meta.car_schemes;
  const [car, setCar] = useState(() => {
    const base = blankCar(today, schemes[0]);
    const h = takeHandoff();
    if (!h) return base;
    return {
      ...base,
      makeModel: h.title || "",
      reg: h.reg || "",
      price: h.buy != null ? String(h.buy) : "",
      mileage: h.mileage != null ? String(h.mileage) : "",
      scheme: schemes.includes(h.scheme) ? h.scheme : base.scheme,
    };
  });
  const [add, busy] = useAction();
  const toast = useToast();
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState(null);
  const [keep, setKeep] = useState(true); // save the found details with the car
  const [draft, setDraft] = useState(hasWebsite); // and fill in its website draft
  const [ticks, setTicks] = useState([]); // website features for the draft
  // Vehicle Data Global (paid, one lookup) when its key is set, otherwise the free DVLA and DVSA.
  const paidLookUp = !!meta.lookups?.vdg;
  // Admins get it all in one go: details, MOT, features and value.
  const all = paidLookUp && isAdmin;
  const price = meta.lookups?.vdg_prices?.[all ? "everything" : "check"];
  const canLookUp = paidLookUp || (meta.lookups && (meta.lookups.dvla || meta.lookups.mot));

  // Fill the form from the reg; anything already typed is kept.
  const lookUp = async () => {
    const reg = car.reg.trim().toUpperCase();
    const what = all ? `Get everything for ${reg}: details, MOT history, features and value?` : `Look up ${reg}?`;
    if (paidLookUp && !confirmPaid(what, price)) return;
    setLooking(true);
    try {
      const r = await api.get(`/admin/api/vehicle-${all ? "everything" : "lookup"}`,
        all ? { reg: car.reg, mileage: car.mileage } : { reg: car.reg });
      setFound(r);
      setTicks((r.spec?.standard || []).map((x) => x.key));
      if (r.plate_retained) return; // another car's details: show the warning, fill nothing in
      setCar((c) => ({
        ...c, reg: r.reg || c.reg, makeModel: c.makeModel || r.make_model || "",
        colour: c.colour || r.colour || "", firstReg: c.firstReg || (r.first_reg || "").slice(0, 10),
        mileage: c.mileage || (r.last_mot_miles != null ? String(r.last_mot_miles) : ""),
      }));
      toast("success", `Found ${r.make_model || r.reg}.`);
    } catch (e) {
      toast("error", e.message);
    } finally {
      setLooking(false);
    }
  };

  const set = (k) => (e) => setCar((c) => ({ ...c, [k]: e.target.value }));
  const setVal = (k) => (v) => setCar((c) => ({ ...c, [k]: v }));

  const submit = async () => {
    const res = await add(() => api.post("/admin/api/cars", {
      reg: car.reg.trim(), make_model: car.makeModel.trim(), scheme: car.scheme,
      purchase_date: car.date, purchase_price: Number(car.price),
      purchase_vat: car.scheme === "Standard" ? Number(car.vat) : null,
      purchase_invoice_no: car.invoiceNo.trim(), seller_name: car.seller.trim(),
      colour: car.colour.trim(), first_reg: car.firstReg || null, mileage: car.mileage.trim(),
    }));
    if (res) {
      // Keep the tax and MOT dates and mileage history from the lookup on the new car.
      if (found && !found.plate_retained && res.id && found.reg === car.reg.replace(/[^a-z0-9]/gi, "").toUpperCase()) {
        await api.post(`/admin/api/cars/${res.id}/check`).catch(() => {});
        if (keep && isAdmin && detailRows(found.details).length) {
          await api.put(`/admin/api/cars/${res.id}/vehicle-details`, found.details)
            .catch((e) => toast("error", `The car was added, but its details weren't saved: ${e.message}`));
        }
        if (all && draft && (Object.keys(found.listing || {}).length || ticks.length)) {
          await api.patch(`/admin/api/dealer/listings/${res.id}`, { ...found.listing, features: ticks })
            .catch((e) => toast("error", `The car was added, but its website draft wasn't filled in: ${e.message}`));
        }
      }
      setFound(null);
      setCar(blankCar(today, schemes[0]));
      refresh();
      onClose();
    }
  };

  return (
    <Card title="Add a car" icon={Plus} actions={<IconButton icon={X} label="Close add a car" onClick={onClose} />}>
      <div className="stack">
        <div className="grid-2">
          <Field variant="line" label="Reg" trailing={canLookUp ? (
            <Button size="sm" icon={Search} busy={looking} disabled={!car.reg.trim()} onClick={lookUp}
              title={paidLookUp ? `Vehicle Data Global, ${price || "paid"}` : "Free DVLA and MOT lookup"}>
              {all ? "Get everything" : "Look up"}
            </Button>
          ) : null} hint={all ? `Details, MOT, features and value, ${price}` : undefined}>
            <Input value={car.reg} onChange={set("reg")} />
          </Field>
          <Field variant="line" label="Make / model">
            <Input value={car.makeModel} onChange={set("makeModel")} />
          </Field>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <span className="field-label">Scheme</span>
            <Segmented ariaLabel="Scheme" options={schemes} value={car.scheme} onChange={setVal("scheme")} />
            <span className="field-hint">{SCHEME_HINT}</span>
          </div>
          <Field variant="line" label="Purchase date">
            <Input type="date" value={car.date} onChange={set("date")} />
          </Field>
          <Field variant="line" label="Purchase price">
            <MoneyInput value={car.price} onChange={setVal("price")} />
          </Field>
          <Field variant="line" label="Purchase VAT"
            hint={car.scheme === "Standard" ? "Standard cars only." : "Margin cars have no purchase VAT."}>
            <MoneyInput value={car.vat} disabled={car.scheme !== "Standard"} onChange={setVal("vat")} />
          </Field>
          <Field variant="line" label="Purchase invoice no">
            <Input value={car.invoiceNo} onChange={set("invoiceNo")} />
          </Field>
          <Field variant="line" label="Bought from">
            <Input value={car.seller} onChange={set("seller")} />
          </Field>
          <Field variant="line" label="Colour">
            <Input value={car.colour} onChange={set("colour")} />
          </Field>
          <Field variant="line" label="First registered">
            <Input type="date" value={car.firstReg} onChange={set("firstReg")} />
          </Field>
          <Field variant="line" label="Mileage">
            <Input inputMode="numeric" value={car.mileage} onChange={set("mileage")} />
          </Field>
        </div>
        {found && (
          <div className="stack-sm">
            {found.warning && <Alert tone="warning">{found.warning}{found.plate_retained && " Nothing has been filled in."}</Alert>}
            <p className="small muted">
              {found.plate_retained && `${found.make_model}: `}
              {[found.fuel, found.engine_cc ? `${found.engine_cc}cc` : null,
                found.tax_due ? `Tax ${found.tax_status || ""} until ${ukDate(found.tax_due)}` : found.tax_status,
                found.mot_expiry ? `MOT until ${ukDate(found.mot_expiry)}` : null].filter(Boolean).join(" · ")}
            </p>
            {found.mileage_warnings?.length > 0 && (
              <Alert tone="warning" title="Check the mileage before you buy">
                {found.mileage_warnings.join(" ")}
              </Alert>
            )}
            {found.advisories?.length > 0 && (
              <Alert tone="info" title="Advisories at the last MOT">{found.advisories.join(" · ")}</Alert>
            )}
            <Flags flags={found.plate_retained ? [] : found.record_flags} />
            {!found.plate_retained && detailRows(found.details).length > 0 && (
              <>
                <VehicleDetails details={found.details} />
                {isAdmin && <Toggle checked={keep} onChange={setKeep} label="Save these details with the car" />}
              </>
            )}
            {found.valuation && <FoundValue v={found.valuation} atMot={found.valued_at_mot} />}
            {all && !found.plate_retained && (
              <DraftParts found={hasWebsite ? found : {}} draft={draft} setDraft={setDraft} ticks={ticks} setTicks={setTicks} />
            )}
            {found.errors?.length > 0 && <p className="small muted">{found.errors.join(" ")}</p>}
            <LookupCost billing={found.billing} />
          </div>
        )}
        <p className="small muted">The margin scheme needs these for every car; the stock number is given automatically.</p>
        <div className="row">
          <Button variant="primary" icon={Plus} busy={busy} disabled={!car.date} onClick={submit}>
            Add to stock
          </Button>
        </div>
      </div>
    </Card>
  );
}
