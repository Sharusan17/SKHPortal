import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, Pencil, Plus, Search, X } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Button, Card, Field, IconButton, Input, MoneyInput, Toggle,
} from "../../components/ui.jsx";
import CarHistory from "../../components/CarHistory.jsx";
import MakeModel from "../../components/MakeModel.jsx";
import { BillTotal, useVatEntry, VatSwitch } from "../../components/VatEntry.jsx";
import VatMissing from "../../components/VatMissing.jsx";
import { DisplayAsSold } from "../dealer/SoldCars.jsx";
import { useApp } from "../../context.js";
import { detailRows, Flags, LookupCost, PaidButton, useSaved, VehicleDetails } from "../../components/VehicleData.jsx";
import { money, todayIso, ukDate } from "../../format.js";
import { navigate } from "../../router.js";
import { ALL, LookupChoices, LOOKUPS, savedChoice } from "./LookupChoices.jsx";
import { NO_INFO, withSpec } from "./FeatureTicks.jsx";
import MainPacks, { autoPacks, packsProblem } from "./MainPacks.jsx";
import "./add-car.css";

const FILE_TYPES = ["pdf", "png", "jpg", "jpeg", "heic"];
const miles = (v) => (/^\d+$/.test(v) ? Number(v).toLocaleString("en-GB") : v);
const plate = (v) => (v || "").replace(/[^a-z0-9]/gi, "").toUpperCase();

// scheme is blank until the VAT question is answered: "Margin" for no VAT, "Standard" for VAT shown.
const VAT_ROWS = { price: { amount: "price", vat: "vat" }, fee: { amount: "fee", vat: "feeVat" } };
const blankCar = (today) => ({
  reg: "", makeModel: "", scheme: "", date: today, price: "", vat: "", fee: "", feeVat: "",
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

const digits = (v) => String(v ?? "").replace(/\D/g, "");

// The car's value: for the dealer only, never sent to the website.
function FoundValue({ v, atMot }) {
  return (
    <div className="stack-sm">
      <b>Value at {Number(v.mileage).toLocaleString("en-GB")} miles{atMot && ", from the last MOT"}</b>
      <dl className="vd-details">
        {v.values.map((x) => <div key={x.key}><dt>{x.label}</dt><dd>£{x.value.toLocaleString("en-GB")}</dd></div>)}
      </dl>
      <p className="small muted">
        A guide for you only. It's kept on the car's Vehicle tab, and never shown on the website.
        {atMot && " For a closer value, type today's mileage in step 1 and look up the value again."}
      </p>
    </div>
  );
}

const DRAFT = [["fuel", "Fuel"], ["gearbox", "Gearbox"], ["body", "Body"], ["engine_cc", "Engine", (x) => `${x}cc`],
  ["mpg", "MPG"], ["seats", "Seats"]];

// What goes into the car's website draft. It's never published from here.
function DraftParts({ found, draft, setDraft, ticks, setTicks, packs, setPacks }) {
  const l = found.listing || {};
  const parts = DRAFT.filter(([k]) => l[k]).map(([k, label, show]) => `${label} ${show ? show(l[k]) : l[k]}`);
  const { standard = [], optional = [] } = found.spec || {};
  const auto = autoPacks(l.trim, found.spec);
  const extra = found.spec?.packs?.optional || [];
  if (!parts.length && !standard.length && !optional.length && !auto.length && !extra.length) return null;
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
          <MainPacks value={packs || auto} onChange={setPacks} auto={auto} optional={extra} />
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

const Step = ({ n, children }) => (
  <h3 className="ac-step"><span className="step-num">{n}</span>{children}</h3>
);
const Fact = ({ label, children }) => (children ? <div><dt>{label}</dt><dd>{children}</dd></div> : null);

// Add a car in three steps: the reg, the car, then what was paid. Opened from the page header.
export default function AddCar({ onClose }) {
  const { meta, refresh } = useApp();
  const today = meta.today || todayIso();
  // Vehicle Data Global (paid, one lookup) when its key is set, otherwise the free DVLA and DVSA.
  const paidLookUp = !!meta.lookups?.vdg;
  // The paid one gets it all in one go: details, MOT, features and value.
  const all = paidLookUp;
  const prices = meta.lookups?.vdg_pence || {};
  const canLookUp = !!(paidLookUp || meta.lookups?.dvla || meta.lookups?.mot);

  const [start] = useState(takeHandoff);
  const [sold, setSold] = useState(false); // only to be shown on the website as sold: none of the steps below
  const [car, setCar] = useState(() => {
    const base = blankCar(today);
    if (!start) return base;
    return {
      ...base,
      makeModel: start.title || "",
      reg: start.reg || "",
      price: start.buy != null ? String(start.buy) : "",
      fee: Number(start.fees) > 0 ? String(start.fees) : "",
      mileage: start.mileage != null ? String(start.mileage) : "",
      scheme: meta.car_schemes.includes(start.scheme) ? start.scheme : "",
    };
  });
  const [open, setOpen] = useState(!!start || !canLookUp); // steps 2 and 3 show once there's a car
  const [editing, setEditing] = useState(!!start || !canLookUp);
  const [invoice, setInvoice] = useState(null); // the purchase invoice, sent once the car is saved
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [fileError, setFileError] = useState("");
  const [looking, setLooking] = useState(false);
  const [lookError, setLookError] = useState("");
  const [found, setFound] = useState(null);
  const [filled, setFilled] = useState({}); // what the lookup typed in, so a new lookup can replace it
  const [keep, setKeep] = useState(true); // save the found details with the car
  const [draft, setDraft] = useState(true); // and fill in its website draft
  const [ticks, setTicks] = useState([]); // website features for the draft
  const [packs, setPacks] = useState(null); // main packs for the draft; null is what the lookup filled in
  const [want, setWant] = useState(savedChoice); // what to look up
  const picker = useRef(null);

  const set = (k) => (e) => setCar((c) => ({ ...c, [k]: e.target.value }));
  const vatIn = useVatEntry(car, setCar, VAT_ROWS);
  const setVal = (k) => (v) => setCar((c) => ({ ...c, [k]: v }));
  const amount = (k) => Number(car[k]) || 0;
  const focus = (id) => setTimeout(() => document.getElementById(id)?.focus(), 0);
  useEffect(() => { focus("ac-reg"); }, []);
  useEffect(() => { setSaveError(""); }, [car]); // changing something is trying again
  // The form is long and closes to a short message, so bring that into view.
  const doneBox = useRef(null);
  useEffect(() => {
    if (!done) return;
    doneBox.current?.focus({ preventScroll: true });
    doneBox.current?.scrollIntoView({ block: "center" });
  }, [done]);

  // Only details looked up for the reg that's in the box now count.
  const match = found && !found.plate_retained && plate(found.reg) === plate(car.reg) ? found : null;
  const stale = found && !found.plate_retained && !match;

  // What's already here for this reg, so it isn't bought again. A value is for one mileage.
  const typedMiles = car.mileage && car.mileage !== filled.mileage ? digits(car.mileage) : "";
  const have = !match ? [] : [
    match.parts?.details === "ok" && "details", match.spec && "spec",
    match.valuation && (!typedMiles || typedMiles === match.valued_for) && "valuation",
  ].filter(Boolean);
  const toBuy = ALL.filter((k) => want.includes(k) && !have.includes(k));
  const saved = useSaved(car.reg, typedMiles, found); // what's in the database for this reg already is free
  const price = (k) => saved[k]?.pence ?? prices[LOOKUPS.find((x) => x.key === k).cost] ?? 0;
  const total = toBuy.reduce((sum, k) => sum + price(k), 0);
  const toggleWant = (k) => {
    setLookError("");
    const next = want.includes(k) ? want.filter((x) => x !== k) : [...want, k];
    setWant(next);
    try { localStorage.setItem("ac-lookups", JSON.stringify(next)); } catch { /* it just isn't remembered */ }
  };

  const byHand = () => { setLookError(""); setOpen(true); setEditing(true); focus(car.reg.trim() ? "ac-make" : "ac-reg"); };

  // Fill the form from the reg; anything typed by hand is kept.
  const lookUp = async () => {
    const reg = car.reg.trim().toUpperCase();
    if (!reg) { setLookError("Type the reg first."); focus("ac-reg"); return; }
    // Without the details there's no MOT mileage to value it at.
    const atMot = match?.last_mot_miles ?? (toBuy.includes("details") ? null : saved.mot_miles);
    const miles = typedMiles || (atMot != null ? String(atMot) : "");
    if (all && toBuy.includes("valuation") && !toBuy.includes("details") && !miles) {
      setLookError("Type today's mileage first: the value depends on it.");
      focus("ac-miles");
      return;
    }
    setLooking(true);
    setLookError("");
    try {
      const r = await api.get(`/admin/api/vehicle-${all ? "everything" : "lookup"}`,
        all ? { reg: car.reg, mileage: miles, parts: toBuy.join(",") } : { reg: car.reg });
      if (r.valuation) r.valued_at_mot = !typedMiles;
      r.valued_for = typedMiles; // the mileage asked for: the reply's own can be rounded
      setOpen(true);
      if (r.spec || !match) {
        setTicks((r.spec?.standard || []).map((x) => x.key));
        setPacks(null);
      }
      if (r.plate_retained) { setFound(r); setEditing(true); return; } // another car's details: fill nothing in
      if (all && match) { // more about the same car: keep what was found before
        const base = toBuy.includes("details") ? r : match;
        setFound({
          ...base, spec: r.spec || match.spec, valuation: r.valuation || match.valuation,
          valued_at_mot: r.valuation ? !typedMiles : match.valued_at_mot,
          valued_for: r.valuation ? typedMiles : match.valued_for,
          errors: r.errors, billing: r.billing, warning: r.warning || match.warning,
        });
        if (!toBuy.includes("details")) return;
      } else setFound(r);
      if (all && !toBuy.includes("details")) {
        // only the features or the value: the features name the car, and the rest is typed in
        const name = r.spec ? [r.spec.make, r.spec.model].filter(Boolean).join(" ") : "";
        setCar((c) => {
          const next = { ...c, reg: r.reg || c.reg };
          Object.keys(filled).forEach((k) => { if (c[k] && c[k] === filled[k]) next[k] = ""; });
          return { ...next, makeModel: next.makeModel || name };
        });
        setFilled({ makeModel: name });
        setEditing(true);
        return;
      }
      const got = {
        makeModel: r.make_model || "", colour: r.colour || "", firstReg: (r.first_reg || "").slice(0, 10),
        mileage: r.last_mot_miles != null ? String(r.last_mot_miles) : "",
      };
      setCar((c) => {
        const next = { ...c, reg: r.reg || c.reg };
        Object.keys(got).forEach((k) => { if (!c[k] || c[k] === filled[k]) next[k] = got[k]; });
        return next;
      });
      setFilled(got);
      setEditing(!got.makeModel);
    } catch (e) {
      setLookError(`${e.message} You can still type it in yourself.`);
    } finally {
      setLooking(false);
    }
  };

  const pickInvoice = (file) => {
    if (!file) return;
    if (!FILE_TYPES.includes(file.name.split(".").pop().toLowerCase())) {
      setFileError("The invoice must be a PDF or a photo (JPG, PNG or HEIC).");
      return;
    }
    setFileError("");
    setInvoice(file);
  };

  const vatShown = car.scheme === "Standard";
  // The first thing still needed, and the box it goes in.
  const missing = [
    [!car.reg.trim(), "Add the reg", "ac-reg"],
    [!car.makeModel.trim(), "Add the make and model", "ac-make"],
    [!(amount("price") > 0), "Add the price you paid", "ac-price"],
    [!car.date, "Add the date you bought it", "ac-date"],
    [amount("feeVat") > amount("fee"), "The fee's VAT can't be more than the fee", "ac-feevat"],
    [!car.scheme, "Say if the invoice shows VAT", "ac-novat"],
    [vatShown && !(amount("vat") > 0), "Add the VAT on the invoice", "ac-vat"],
    [vatShown && amount("vat") >= amount("price"), "The VAT must be less than the price", "ac-vat"],
    [draft && packsProblem(packs), packsProblem(packs), "main-packs"],
  ].find(([is]) => is);

  // The extras go on once the car exists. The car is already saved, so a problem here is only reported.
  const saveExtras = async (id) => {
    const problems = [];
    const tryTo = (what, fn) => fn().catch((e) => problems.push(e.pending ? `${what}: ${e.message}` : `${what} not saved: ${e.message}`));
    if (invoice) {
      const fd = new FormData();
      fd.append("files", invoice);
      fd.append("kind", "Purchase invoice");
      await tryTo("Purchase invoice", () => api.post(`/admin/api/cars/${id}/documents`, fd));
    }
    if (match) {
      // Keep the MOT dates and mileage history from the lookup on the new car. "saved" never pays again.
      if (!all) await api.post(`/admin/api/cars/${id}/check`).catch(() => {});
      else if (match.parts?.details === "ok") {
        await tryTo("MOT and mileage history", () => api.post(`/admin/api/cars/${id}/check?only=saved`));
      }
      if (keep && detailRows(match.details).length) {
        await tryTo("Car details", () => api.put(`/admin/api/cars/${id}/vehicle-details`, match.details));
      }
      const chosen = packs || autoPacks(match.listing?.trim, match.spec);
      if (all && draft && (Object.keys(match.listing || {}).length || ticks.length || chosen.length)) {
        await tryTo("Website draft", () => api.patch(`/admin/api/dealer/listings/${id}`,
          { ...match.listing, features: ticks, feature_info: withSpec(NO_INFO, match.spec), packs: packs || (chosen.length ? chosen : null) }));
      }
    }
    return problems;
  };

  const submit = async () => {
    if (missing) {
      if (missing[2] === "ac-make") setEditing(true);
      focus(missing[2]);
      return;
    }
    const about = {
      reg: car.reg.trim().toUpperCase(),
      text: `${car.makeModel.trim()}, bought for ${money(amount("price"))}${amount("fee") ? ` plus ${money(amount("fee"))} auction fee` : ""}`,
    };
    setBusy(true);
    setSaveError("");
    try {
      const res = await api.post("/admin/api/cars", {
        reg: car.reg.trim(), make_model: car.makeModel.trim(), scheme: car.scheme,
        purchase_date: car.date, purchase_price: amount("price"),
        purchase_vat: vatShown ? amount("vat") : null,
        buyer_fee: amount("fee") || null, buyer_fee_vat: amount("fee") ? amount("feeVat") : null,
        purchase_invoice_no: car.invoiceNo.trim(), seller_name: car.seller.trim(),
        colour: car.colour.trim(), first_reg: car.firstReg || null, mileage: car.mileage.trim(),
      });
      setDone({ ...about, id: res.id, problems: await saveExtras(res.id) });
      refresh();
    } catch (e) {
      if (e.pending) { // held for an admin: there's no car yet to put the invoice on
        setDone({ ...about, pending: true,
          problems: invoice ? ["The invoice wasn't sent. Add it on the car's Documents tab once the car is approved."] : [] });
      } else setSaveError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const another = () => {
    setCar(blankCar(today));
    vatIn.reset(blankCar(today));
    setFound(null); setFilled({}); setTicks([]); setPacks(null); setKeep(true); setDraft(true);
    setInvoice(null); setFileError(""); setDone(null); setLookError("");
    setOpen(!canLookUp); setEditing(!canLookUp);
    focus("ac-reg");
  };

  const close = <IconButton icon={X} label="Close add a car" onClick={onClose} />;

  if (done) {
    return (
      <Card title="Add a car" icon={Plus} actions={close}>
        <div className="ac-done" role="status" tabIndex={-1} ref={doneBox}>
          <CheckCircle2 size={28} />
          <b>{done.pending ? `${done.reg} sent to an admin for approval` : `${done.reg} is in stock`}</b>
          <span className="muted">{done.text}</span>
          {done.problems.length > 0 && (
            <Alert tone="warning">{done.problems.map((p) => <div key={p}>{p}</div>)}</Alert>
          )}
          <div className="row">
            {done.id && <Button variant="primary" onClick={() => navigate(`/admin/car/${done.id}`)}>Open the car</Button>}
            <Button variant={done.id ? "secondary" : "primary"} icon={Plus} onClick={another}>Add another</Button>
          </div>
        </div>
        {done.id && (
          <div className="ac-history">
            <h2>Now add its MOTs, services and road tax</h2>
            <p className="muted">You can also do this later on the car's page, which reminds you what's missing.</p>
            <CarHistory carId={done.id} />
          </div>
        )}
      </Card>
    );
  }

  const kind = !start && (
    <div className="ac-choice ac-kind" role="group" aria-label="What to add">
      <button type="button" aria-pressed={!sold} onClick={() => setSold(false)}>Add to stock</button>
      <button type="button" aria-pressed={sold} onClick={() => setSold(true)}>Display as sold</button>
    </div>
  );

  if (sold) {
    return (
      <Card title="Add a car" icon={Plus} actions={close}>
        {kind}
        <DisplayAsSold reg={car.reg} onClose={() => setSold(false)} onDone={() => { refresh(); onClose(); }} />
      </Card>
    );
  }

  return (
    <div className="ac">
      <Card title="Add a car" icon={Plus} actions={close}>
        {kind}
        <Step n={1}>What's the reg?</Step>
        <div className="ac-reg">
          <label className="ac-plate">
            <span aria-hidden="true">UK</span>
            <input id="ac-reg" aria-label="Reg" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10}
              value={car.reg} aria-describedby="ac-look" onChange={(e) => { setLookError(""); set("reg")(e); }}
              onKeyDown={(e) => { if (e.key === "Enter" && canLookUp && !looking) { if (all) focus("ac-go"); else lookUp(); } }} />
          </label>
          {canLookUp && !all && (
            <Button variant={match ? "secondary" : "primary"} icon={Search} busy={looking} onClick={lookUp}>
              {match ? "Get the details again" : "Get the car's details"}
            </Button>
          )}
        </div>
        {all && (
          <>
            <LookupChoices want={want} have={have} price={price} checking={saved.checking} onToggle={toggleWant} />
            <div className="ac-go">
              {want.includes("valuation") && (
                <Field label="Today's mileage" hint="For the value. Leave blank to use the last MOT's">
                  <Input id="ac-miles" inputMode="numeric" value={car.mileage} onChange={(e) => { setLookError(""); set("mileage")(e); }} />
                </Field>
              )}
              <PaidButton id="ac-go" size="md" variant="primary" icon={Search} cost={total} free={toBuy.length > 0 && total === 0} checking={toBuy.length > 0 && saved.checking} busy={looking} disabled={!toBuy.length} onClick={lookUp}>
                {toBuy.length ? (match ? "Look up the rest" : "Look up") : have.length ? "All found" : "Pick what to look up"}
              </PaidButton>
            </div>
          </>
        )}
        <div id="ac-look" aria-live="polite">
          {lookError && <p className="field-error">{lookError}</p>}
          {stale && <p className="field-error">The reg has changed. Get this car's details, or check the ones below by hand.</p>}
        </div>
        {canLookUp && (
          <p className="small muted ac-under">
            {all ? "Prices are about right and before VAT. Anything already saved for the reg is free. The full history check is on the car's Vehicle tab."
              : "Make, colour, tax and MOT, free."}
            {!open && <> <button type="button" className="link-btn" onClick={byHand}>Type it in myself</button></>}
          </p>
        )}
      </Card>

      {open && (
        <>
          <Card>
            <Step n={2}>The car</Step>
            <div className="stack-sm">
              {found?.plate_retained && <Alert tone="warning">{found.warning} Nothing has been filled in.</Alert>}
              {match && (
                <>
                  {match.warning && <Alert tone="warning">{match.warning}</Alert>}
                  {match.mileage_warnings?.length > 0 && (
                    <Alert tone="warning" title="Check the mileage">{match.mileage_warnings.join(" ")}</Alert>
                  )}
                  <Flags flags={match.record_flags} />
                  {match.advisories?.length > 0 && (
                    <Alert tone="info" title="Advisories at the last MOT">{match.advisories.join(" · ")}</Alert>
                  )}
                </>
              )}
              {!editing && (
                <>
                  <div className="ac-name">
                    <b>{car.makeModel}</b>
                    <Button size="sm" icon={Pencil} onClick={() => { setEditing(true); focus("ac-make"); }}>Change</Button>
                  </div>
                  <dl className="ac-facts">
                    <Fact label="Colour">{car.colour}</Fact>
                    <Fact label={match && car.mileage === filled.mileage ? "Mileage, from the last MOT" : "Mileage"}>{miles(car.mileage)}</Fact>
                    <Fact label="First registered">{car.firstReg && ukDate(car.firstReg)}</Fact>
                    <Fact label="Fuel">{match && [match.fuel, match.engine_cc ? `${match.engine_cc}cc` : null].filter(Boolean).join(", ")}</Fact>
                    <Fact label="MOT until">{match?.mot_expiry && ukDate(match.mot_expiry)}</Fact>
                    <Fact label="Tax">{match && (match.tax_due ? `${match.tax_status || ""} until ${ukDate(match.tax_due)}`.trim() : match.tax_status)}</Fact>
                  </dl>
                </>
              )}
              {editing && (
                <div className="grid-2">
                  <MakeModel id="ac-make" value={car.makeModel} known={match?.make || match?.spec?.make}
                    onChange={(v) => set("makeModel")({ target: { value: v } })} />
                  <Field label="Colour"><Input value={car.colour} onChange={set("colour")} /></Field>
                  <Field label="Mileage"><Input inputMode="numeric" value={car.mileage} onChange={set("mileage")} /></Field>
                  <Field label="First registered"><Input type="date" value={car.firstReg} onChange={set("firstReg")} /></Field>
                </div>
              )}
              {match?.valuation && <FoundValue v={match.valuation} atMot={match.valued_at_mot} />}
              {match?.errors?.length > 0 && <p className="small muted">{match.errors.join(" ")}</p>}
              {found && <LookupCost billing={found.billing} />}
            </div>
          </Card>

          <Card>
            <Step n={3}>What did you pay?</Step>
            <div className="stack">
              <VatSwitch entry={vatIn} />
              <div className="grid-2">
                <Field label={car.scheme === "Margin" ? "Price you paid" : `Price you paid (${vatIn.label})`}><MoneyInput id="ac-price" value={vatIn.box("price")} onChange={vatIn.setPrice("price")} /></Field>
                <Field label="Date you bought it"><Input id="ac-date" type="date" value={car.date} onChange={set("date")} /></Field>
                <Field label="Bought from"><Input value={car.seller} placeholder="Person, dealer or auction" onChange={set("seller")} /></Field>
                <Field label={`Auction fee, if any (${vatIn.label})`} hint="On top of the price"><MoneyInput value={vatIn.box("fee")} onChange={vatIn.setPrice("fee")} /></Field>
                {amount("fee") > 0 && (
                  <Field label="VAT shown on the auction fee" hint="Leave blank if the bill shows no VAT on the fee">
                    <MoneyInput id="ac-feevat" value={car.feeVat} onChange={vatIn.setVat("fee")} />
                  </Field>
                )}
              </div>
              <div role="group" aria-labelledby="ac-vatq" className="stack-sm">
                <b id="ac-vatq" className="ac-q">Does the invoice show VAT on the car's price?</b>
                <div className="ac-choice">
                  <button id="ac-novat" type="button" aria-pressed={car.scheme === "Margin"} onClick={() => vatIn.setScheme("Margin")}>
                    No, or it was a private seller
                  </button>
                  <button type="button" aria-pressed={vatShown} onClick={() => { vatIn.setScheme("Standard"); focus("ac-vat"); }}>
                    Yes, it shows VAT
                  </button>
                </div>
                <p className="small muted" aria-live="polite">
                  {!car.scheme ? "Check the purchase invoice if you're not sure."
                    : vatShown ? "Saved as a Standard car: you claim this VAT back, and charge VAT on the full sale price."
                      : "Saved as a Margin car: you only pay VAT on your profit."}
                </p>
                {vatShown && (
                  <div className="ac-vat">
                    <Field label="VAT on the invoice"><MoneyInput id="ac-vat" value={car.vat} onChange={vatIn.setVat("price")} /></Field>
                  </div>
                )}
              </div>
              <BillTotal entry={vatIn} />
              <VatMissing rows={[
                { name: "Price you paid", amount: car.price, vat: vatShown ? car.vat : 0, set: setVal("price") },
                { name: "Auction fee", amount: car.fee, vat: car.feeVat, set: setVal("fee") },
              ]} />
              <div className="ac-file" onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); pickInvoice(e.dataTransfer.files[0]); }}>
                <FileText size={20} />
                <span>{invoice ? invoice.name : "Purchase invoice, photo or PDF"}</span>
                <input ref={picker} type="file" hidden accept={FILE_TYPES.map((x) => `.${x}`).join(",")}
                  onChange={(e) => { pickInvoice(e.target.files[0]); e.target.value = ""; }} />
                {invoice ? <Button size="sm" onClick={() => setInvoice(null)}>Remove</Button>
                  : <Button size="sm" onClick={() => picker.current.click()}>Add it</Button>}
              </div>
              {fileError && <p className="field-error" role="alert">{fileError}</p>}
            </div>
          </Card>

          <Card>
            <h3 className="ac-step">More details</h3>
            <div className="stack">
              <div className="grid-2">
                <Field label="Purchase invoice number"><Input value={car.invoiceNo} onChange={set("invoiceNo")} /></Field>
              </div>
              {match && all && <DraftParts found={match} draft={draft} setDraft={setDraft} ticks={ticks} setTicks={setTicks}
                packs={packs} setPacks={setPacks} />}
              {match && detailRows(match.details).length > 0 && (
                <div className="stack-sm">
                  <VehicleDetails details={match.details} />
                  <Toggle checked={keep} onChange={setKeep} label="Save these details with the car" />
                </div>
              )}
            </div>
          </Card>

          <div className="ac-bar">
            <span className={saveError ? "is-bad" : missing ? "is-todo" : "is-ready"} aria-live="polite">
              {saveError || missing ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
              {saveError ? `Not added: ${saveError}` : missing ? missing[1] : `Ready: ${car.reg.trim().toUpperCase()}, ${money(amount("price"))}`}
            </span>
            <Button variant="primary" icon={Plus} busy={busy} onClick={submit}>Add to stock</Button>
          </div>
        </>
      )}
    </div>
  );
}
