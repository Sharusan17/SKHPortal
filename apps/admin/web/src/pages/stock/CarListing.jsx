import { useEffect, useState } from "react";
import { Copy, EyeOff, ExternalLink, Globe, Save, Send, Sparkles } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Badge, Button, Card, Field, Input, MoneyInput, Select, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { ukDate } from "../../format.js";
import { LookupCost, PaidButton, useSaved } from "../../components/VehicleData.jsx";
import FeatureTicks, { NO_INFO, withSpec } from "./FeatureTicks.jsx";
import { ListingChips } from "./ListingChips.jsx";
import MainPacks, { autoPacks, useSpec } from "./MainPacks.jsx";

const KEYS = ["title", "brand", "body", "fuel", "gearbox", "year", "mileage", "price", "monthly", "description", "featured", "show_reg",
  "colour", "engine_cc", "mpg", "seats"];
const PRICES = ["price", "monthly"];
const str = (v) => (v === null || v === undefined ? "" : String(v));

function formFrom(l) {
  const f = {};
  for (const k of KEYS) f[k] = k === "featured" || k === "show_reg" ? !!l[k] : str(l[k]);
  f.features = [...(l.features || [])];
  f.feature_info = l.feature_info || NO_INFO;
  f.packs = l.packs || null; // null: never saved, so what the reg gives is filled in
  f.reg = str(l.reg);
  return f;
}

// Website tab: the car's advert on the Prestige Motors site. Photos come from the Photos tab.
// `startAt` ({ at: "price" | "description" }) goes straight to that box: ACE's Edit vehicle menu.
// `display` is the address of a display-as-sold car, which isn't in the stock book: the same tab with the
// reg to type in here, and no prices.
export default function CarListing({ car, onPhotos, startAt, display }) {
  const { version, refresh, meta } = useApp();
  const at = display ? `${display}/listing` : `/admin/api/dealer/listings/${car.id}`;
  const load = useLoad(() => api.get(at), [at, version], { quiet: false });
  // This car's website numbers (views, enquiries, days in stock). Optional: the car page works without them.
  const stats = useLoad(() => (display ? Promise.resolve(null) : api.get("/admin/api/dealer/listings/stats").catch(() => null)), [at, version]);
  const [form, setForm] = useState(null);
  const [act, busy] = useAction();
  const [copied, setCopied] = useState(false);
  const [trim, setTrim] = useState(""); // from a reg check run here
  const l = load.data;
  const stat = display ? l?.stat : stats.data?.cars?.[car.id];
  const reg = display ? form?.reg.trim() : l?.reg;
  const [spec, setSpec] = useSpec(reg); // the model's equipment, from a lookup here or one saved before

  useEffect(() => { setTrim(""); }, [car.id, reg]);

  useEffect(() => { if (l) setForm(formFrom(l)); }, [l]);
  const shown = !!form;
  useEffect(() => {
    const box = startAt && shown && document.querySelector(`.at-${startAt.at}`);
    if (!box) return;
    box.scrollIntoView({ block: "center" });
    box.querySelector("input, textarea")?.focus({ preventScroll: true });
  }, [startAt, shown]);
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (!l || !form) return <Card title="Website" icon={Globe}><p className="muted">Loading…</p></Card>;

  const put = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const inp = (k) => ({ value: form[k], onChange: (e) => put(k)(e.target.value) });
  const opts = (list, blank) => [{ value: "", label: blank }, ...list.map((o) => ({ value: o, label: o }))];
  const model = spec?.plate_retained ? null : spec; // a plate on another car: not this one's packs
  const auto = autoPacks(trim || l.suggest?.trim, model);
  const packs = form.packs || auto;
  const body = () => {
    const out = { ...form, packs: form.packs || (auto.length ? auto : null) };
    (display ? PRICES : ["reg"]).forEach((k) => delete out[k]); // the reg is the stock book's, or there are no prices
    return out;
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + l.url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link:", window.location.origin + l.url);
    }
  };

  const after = (res) => { if (res) { load.reload(); stats.reload(); refresh(); } };
  const save = async () => after(await act(() => api.patch(at, body())));
  const publish = async () => after(await act(() => api.post(`${at}/publish`, body())));
  const unpublish = async () => {
    if (!window.confirm("Take this car off the website?")) return;
    after(await act(() => api.post(`${at}/unpublish`, {})));
  };

  const status = l.published
    ? (l.sold || l.show_sold ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="green">Live on website</Badge>)
    : <Badge tone="gray">Not on website</Badge>;

  return (
    <Card title="Website" icon={Globe} actions={status}>
      <div className="stack">
        {!l.website_ready && (
          <Alert tone="warning">The website's stock tables aren't in this database, so you can write the
            listing here but not publish it.</Alert>
        )}
        {l.sold && !l.published && (
          <Alert tone="info">{display ? "This car isn't in your stock." : "This car is sold."} Published, it shows on the website as sold, with no
            price and no way to reserve it.</Alert>
        )}
        {l.show_sold && !l.sold && (
          <Alert tone="info">The website shows this car as sold, with no price, though it's still in your stock. To change
            it back, use Show as for sale at the top of the car.</Alert>
        )}
        {l.published && (
          <div className="stack-sm">
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              {l.published_at && <span className="small muted">Live since {ukDate(l.published_at)}.</span>}
              {l.url && (
                <a className="btn btn-secondary btn-sm" href={l.url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={16} /><span>View on website</span>
                </a>
              )}
              {l.url && (
                <Button size="sm" icon={Copy} onClick={copyLink}>{copied ? "Copied" : "Copy link"}</Button>
              )}
            </div>
            {stat && (
              <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                <ListingChips stat={stat} />
                {stat.days_in_stock != null && !l.sold && <span className="small muted">{stat.days_in_stock} days in stock</span>}
              </div>
            )}
          </div>
        )}

        <FillFromCar key={car.id} carId={car.id} display={!!display} reg={reg} suggest={l.suggest} form={form} setForm={setForm} onTrim={setTrim} />
        <div className="grid-2">
          {display && (
            <Field label="Reg" hint="Only shown on the website if you switch it on below.">
              <Input maxLength={10} autoCapitalize="characters" spellCheck={false} value={form.reg} onChange={(e) => put("reg")(e.target.value.toUpperCase())} />
            </Field>
          )}
          <Field label="Title" hint="As buyers see it, e.g. Audi RS Q8 4.0 TFSI Vorsprung">
            <Input {...inp("title")} />
          </Field>
          <Field label="Make"><Input {...inp("brand")} /></Field>
          <Field label="Year"><Input inputMode="numeric" {...inp("year")} /></Field>
          <Field label="Mileage"><Input inputMode="numeric" {...inp("mileage")} /></Field>
          <Field label="Body">
            <Select value={form.body} onChange={put("body")} options={opts(l.options.body, "Pick body type")} />
          </Field>
          <Field label="Fuel">
            <Select value={form.fuel} onChange={put("fuel")} options={opts(l.options.fuel, "Pick fuel")} />
          </Field>
          <Field label="Gearbox">
            <Select value={form.gearbox} onChange={put("gearbox")} options={opts(l.options.gearbox, "Pick gearbox")} />
          </Field>
          <Field label="Colour"><Input {...inp("colour")} /></Field>
          <Field label="Engine size (cc)" hint="e.g. 1984, shown as 2.0L. Leave blank for electric.">
            <Input inputMode="numeric" {...inp("engine_cc")} />
          </Field>
          <Field label="MPG" hint={display ? "Leave blank to hide it." : "Left blank, the website shows the saved reg check's figure, if there is one."}><Input inputMode="decimal" {...inp("mpg")} /></Field>
          <Field label="Seats"><Input inputMode="numeric" {...inp("seats")} /></Field>
          {!display && (
            <>
              <Field className="at-price" label="Price"><MoneyInput value={form.price} onChange={put("price")} /></Field>
              <Field label="From per month" hint="The finance figure shown on the advert. Leave blank to show none.">
                <MoneyInput value={form.monthly} onChange={put("monthly")} />
              </Field>
            </>
          )}
        </div>
        <Field className="at-description" label="Description" hint="Spec, history, condition: what a buyer wants to know.">
          <Textarea rows={8} {...inp("description")} />
        </Field>
        <Toggle checked={form.featured} onChange={put("featured")} label="Featured (shown first on the website)" />
        <div className="stack-sm">
          <Toggle
            checked={form.show_reg}
            onChange={put("show_reg")}
            disabled={!reg}
            label={reg ? `Show the reg on the website (${reg})` : "Show the reg on the website (add a reg to the car first)"}
          />
          <p className="small muted" style={{ margin: 0 }}>Shown as a number plate next to the car's name. Off by default.</p>
        </div>

        {meta.lookups?.vdg && (
          <SpecSuggest reg={reg} form={form} setForm={setForm} onSpec={setSpec} />
        )}

        <MainPacks value={packs} onChange={put("packs")} auto={auto} optional={model?.packs?.optional}
          empty={!meta.lookups?.vdg ? "" : model ? "No packs are listed for this model."
            : "None found yet. Suggest features from the reg looks for this model's packs too."} />

        <Field label="Features & comfort" hint="Tick what the car has. They show as big icons on the car's page.">
          <FeatureTicks groups={l.options.features} value={form.features} onChange={put("features")}
            info={form.feature_info} onInfo={put("feature_info")} />
        </Field>
        <p className="small muted" style={{ margin: 0 }}>
          {l.photos
            ? `${l.photos} photo${l.photos === 1 ? "" : "s"} will show, main photo first. `
            : l.sold ? "No photos: the website shows your logo instead. "
              : "No photos yet: buyers see \"Coming soon\" until you add one. "}
          <button type="button" className="link-button" onClick={onPhotos}>Manage photos</button>
        </p>

        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          {l.published && <Button icon={EyeOff} busy={busy} onClick={unpublish}>Take off website</Button>}
          <Button icon={Save} busy={busy} onClick={save}>{l.published ? "Save and update website" : "Save draft"}</Button>
          {!l.published && (
            <Button variant="primary" icon={Send} busy={busy} disabled={!l.website_ready} onClick={publish}>
              {l.sold ? "Publish as sold" : "Publish to website"}
            </Button>
          )}
        </div>
      </div>
      <style>{`.ss { display: grid; gap: 8px; padding: 12px; border: 1px dashed var(--border, #d0d5dd); border-radius: 10px; }
        .link-button { background: none; border: 0; padding: 0; color: var(--accent, inherit);
        text-decoration: underline; cursor: pointer; font: inherit; }`}</style>
    </Card>
  );
}

const FILL = [["fuel", "Fuel"], ["gearbox", "Gearbox"], ["body", "Body"], ["engine_cc", "Engine", (v) => `${v}cc`],
  ["mpg", "MPG"], ["seats", "Seats"]];
// A stock car's draft starts with these from the stock book. A display-as-sold car's come from the check too.
const FILL_DISPLAY = [["year", "Year"], ["mileage", "Mileage"], ["colour", "Colour"], ...FILL];

// Fills the empty advert boxes from the reg check: the details saved on the car, or a check run here.
// Nothing goes on the website until the dealer has looked it over and saved.
function FillFromCar({ carId, display, reg, suggest, form, setForm, onTrim }) {
  const { meta } = useApp();
  const [run, busy] = useAction();
  const [found, setFound] = useState(null); // the reply to a check run from here
  const paid = !!meta.lookups?.vdg;
  const saved = useSaved(reg, "");
  const canCheck = paid || meta.lookups?.dvla || meta.lookups?.mot;
  const known = { ...suggest, ...(found?.plate_retained ? {} : found?.listing) };
  const boxes = display ? FILL_DISPLAY : FILL;
  const electric = (form.fuel || known.fuel) === "Electric"; // no engine size or MPG to find
  const empty = boxes.filter(([k]) => form[k] === "" && !(electric && (k === "engine_cc" || k === "mpg")));
  const ready = empty.filter(([k]) => known[k]);
  const missing = empty.filter(([k]) => !known[k]);
  if (!empty.length && !found) return null;

  // The app isn't refreshed after the check: that would reload this form and lose anything typed.
  const check = async () => {
    if (display) {
      const r = await run(() => api.get(`/admin/api/vehicle-${paid ? "everything" : "lookup"}`, { reg, ...(paid ? { parts: "details" } : {}) }));
      if (!r) return;
      setFound({ ...r, details: null, listing: { ...r.listing, year: (r.first_reg || "").slice(0, 4), mileage: r.last_mot_miles, colour: r.colour } });
      if (!r.plate_retained) onTrim(r.listing?.trim || "");
      return;
    }
    const res = await run(() => api.post(`/admin/api/cars/${carId}/check`));
    if (!res?.result) return;
    setFound(res.result);
    if (!res.result.plate_retained) onTrim(res.result.listing?.trim || "");
  };
  const fill = () => {
    setForm((f) => {
      const next = { ...f };
      for (const [k] of ready) if (next[k] === "") next[k] = String(known[k]);
      return next;
    });
    // The dealer has accepted them, so keep them on the car too and the next look is free.
    if (found?.details && Object.keys(found.details).length) {
      api.put(`/admin/api/cars/${carId}/vehicle-details`, found.details).catch(() => {});
    }
  };
  const names = (list) => list.map(([k, label]) => (k === "mpg" ? label : label.toLowerCase())).join(", ");

  return (
    <div className="ss">
      {found?.warning && <Alert tone="warning">{found.warning}</Alert>}
      {ready.length > 0 && (
        <>
          <span className="small">
            From the reg check: {ready.map(([k, label, show]) => `${label} ${show ? show(known[k]) : known[k]}`).join(", ")}.
          </span>
          <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <Button size="sm" icon={Sparkles} onClick={fill}>Fill from the car's details</Button>
            <span className="small muted">Fills empty boxes only. Check them against the car or V5C, then save.</span>
          </div>
        </>
      )}
      {missing.length > 0 && !found && (
        <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {canCheck && (paid ? <PaidButton cost="check" free={saved.details?.pence === 0} busy={busy} disabled={!reg} onClick={check}>Check the reg</PaidButton>
            : <Button size="sm" busy={busy} disabled={!reg} onClick={check}>Check the reg</Button>)}
          <span className="small muted">
            {!reg ? (display ? "Type the reg below, then the reg check can fill these in" : "Add a reg to the car first, then the reg check can fill these in")
              : `${canCheck ? "To find" : "Not known yet"}: ${names(missing)}`}
          </span>
        </div>
      )}
      {found && !found.plate_retained && missing.length > 0 && (
        <span className="small muted">The reg check didn't give: {names(missing)}. Fill those in yourself.</span>
      )}
      {found && !empty.length && <span className="small muted">Filled in. They're saved with Save draft or Save and update website.</span>}
      {found && <LookupCost billing={found.billing} />}
    </div>
  );
}

const FIELD_NAMES = { title: "Title", brand: "Make", year: "Year" };

// Vehicle Data Global's equipment list for this model (paid, about 20p), turned into suggestions for
// the feature ticks and the empty listing fields. It lists what the MODEL comes with or offers, not
// what this car has, so nothing is ticked until the dealer says so.
function SpecSuggest({ reg, form, setForm, onSpec }) {
  const [busy, setBusy] = useState(false);
  const [spec, setSpec] = useState(null);
  const saved = useSaved(reg, "");
  const [error, setError] = useState("");
  useEffect(() => { setSpec(null); setError(""); }, [reg]);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api.get("/admin/api/vehicle-spec", { reg, ...(spec ? { again: true } : {}) });
      setSpec(r);
      onSpec(r);
      if (!r.plate_retained) setForm((f) => ({ ...f, feature_info: withSpec(f.feature_info, r) }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const has = (k) => form.features.includes(k);
  const toggle = (k) => setForm((f) => ({
    ...f, features: f.features.includes(k) ? f.features.filter((x) => x !== k) : [...f.features, k],
  }));
  const tickStandard = () => setForm((f) => ({
    ...f, features: [...new Set([...f.features, ...spec.standard.map((x) => x.key)])],
  }));
  const details = spec ? [
    ["title", [spec.make, spec.model].filter(Boolean).join(" ")],
    ["brand", spec.make], ["year", spec.year ? String(spec.year) : ""],
  ].filter(([k, v]) => v && !form[k]) : [];
  const fillDetails = () => setForm((f) => {
    const next = { ...f };
    for (const [k, v] of details) if (!next[k]) next[k] = v;
    return next;
  });
  const chip = (it) => (
    <button key={it.key} type="button" title={it.source} onClick={() => toggle(it.key)}
      className={"ss-chip" + (has(it.key) ? " on" : "")}>
      {has(it.key) ? "✓ " : "+ "}{it.label}
    </button>
  );

  return (
    <div className="ss">
      <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <PaidButton icon={Sparkles} cost="spec" free={!spec && saved.spec?.pence === 0} busy={busy} disabled={!reg} onClick={run}>
          {spec ? "Look up again" : "Suggest features from the reg"}
        </PaidButton>
        <span className="small muted">
          {!reg ? "Add a reg to the car first"
            : !spec && form.features.length > 0 ? "This car already has features ticked, so you may not need it" : ""}
        </span>
      </div>
      {error && <p className="small" style={{ color: "var(--red, #b42318)", margin: 0 }}>{error}</p>}
      {spec && (
        <div className="ss-body">
          <p className="small muted" style={{ margin: 0 }}>
            {[spec.make, spec.model, spec.year].filter(Boolean).join(" ")}.
            {" "}These are what this model comes with or offers, not a record of this exact car: check the car,
            then tick what it has.
          </p>
          {details.length > 0 && (
            <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span className="small">Empty fields we can fill: {details.map(([k, v]) => `${FIELD_NAMES[k]} (${v})`).join(", ")}</span>
              <Button size="sm" onClick={fillDetails}>Fill them in</Button>
            </div>
          )}
          {spec.standard.length > 0 && (
            <div className="ss-group">
              <div className="ss-label">
                Standard on this model
                <button type="button" className="link-button" onClick={tickStandard}>Tick all of these</button>
              </div>
              <div className="ss-chips">{spec.standard.map(chip)}</div>
            </div>
          )}
          {spec.optional.length > 0 && (
            <div className="ss-group">
              <div className="ss-label">Optional extras: tick only if this car has them</div>
              <div className="ss-chips">{spec.optional.map(chip)}</div>
            </div>
          )}
          {!spec.standard.length && !spec.optional.length && (
            <p className="small muted" style={{ margin: 0 }}>
              None of the {spec.equipment_count} items listed match the website's features.
            </p>
          )}
          <p className="small muted" style={{ margin: 0 }}>Ticks are saved with Save draft or Save and update website.</p>
          {spec.warning && <Alert tone="warning">{spec.warning}</Alert>}
          <LookupCost billing={spec.billing} />
        </div>
      )}
      <style>{`.ss-body { display: grid; gap: 10px; }
        .ss-group { display: grid; gap: 6px; }
        .ss-label { font-size: 13px; font-weight: 600; display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
        .ss-label .link-button { font-weight: 400; font-size: 13px; }
        .ss-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .ss-chip { border: 1px solid var(--border, #d0d5dd); background: transparent; border-radius: 999px;
          padding: 4px 10px; font: inherit; font-size: 13px; cursor: pointer; color: inherit; }
        .ss-chip.on { background: var(--accent-soft, #e6f6f8); border-color: var(--accent, #0ea5b7); }`}</style>
    </div>
  );
}
