import { useEffect, useState } from "react";
import { Copy, EyeOff, ExternalLink, Globe, Save, Send, Sparkles } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Badge, Button, Card, Field, Input, MoneyInput, Select, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { ukDate } from "../../format.js";
import { confirmPaid, LookupCost } from "../../components/VehicleData.jsx";
import { ListingChips } from "./ListingChips.jsx";

const KEYS = ["title", "brand", "body", "fuel", "gearbox", "year", "mileage", "price", "monthly", "description", "featured", "show_reg",
  "colour", "engine_cc", "mpg", "seats"];
const str = (v) => (v === null || v === undefined ? "" : String(v));

function formFrom(l) {
  const f = {};
  for (const k of KEYS) f[k] = k === "featured" || k === "show_reg" ? !!l[k] : str(l[k]);
  f.features = [...(l.features || [])];
  return f;
}

// Website tab: the car's advert on the Prestige Motors site. Photos come from the Photos tab.
// `startAt` ({ at: "price" | "description" }) goes straight to that box: ACE's Edit vehicle menu.
export default function CarListing({ car, onPhotos, startAt }) {
  const { version, refresh, meta, isAdmin } = useApp();
  const load = useLoad(() => api.get(`/admin/api/dealer/listings/${car.id}`), [car.id, version], { quiet: false });
  // This car's website numbers (views, enquiries, days in stock). Optional: the car page works without them.
  const stats = useLoad(() => api.get("/admin/api/dealer/listings/stats").catch(() => null), [car.id, version]);
  const [form, setForm] = useState(null);
  const [act, busy] = useAction();
  const [copied, setCopied] = useState(false);
  const l = load.data;
  const stat = stats.data?.cars?.[car.id];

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
  const body = () => ({ ...form });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + l.url);
      setCopied(true);
    } catch {
      window.prompt("Copy this link:", window.location.origin + l.url);
    }
  };

  const after = (res) => { if (res) { load.reload(); stats.reload(); refresh(); } };
  const save = async () => after(await act(() => api.patch(`/admin/api/dealer/listings/${car.id}`, body())));
  const publish = async () => after(await act(() => api.post(`/admin/api/dealer/listings/${car.id}/publish`, body())));
  const unpublish = async () => {
    if (!window.confirm("Take this car off the website?")) return;
    after(await act(() => api.post(`/admin/api/dealer/listings/${car.id}/unpublish`, {})));
  };

  const status = l.published
    ? (l.sold ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="green">Live on website</Badge>)
    : <Badge tone="gray">Not on website</Badge>;

  return (
    <Card title="Website" icon={Globe} actions={status}>
      <div className="stack">
        {!l.website_ready && (
          <Alert tone="warning">The website's stock tables aren't in this database, so you can write the
            listing here but not publish it.</Alert>
        )}
        {l.sold && !l.published && (
          <Alert tone="info">This car is sold. Published, it shows on the website as Sold (when visitors switch
            on Show sold cars), with no way to reserve it.</Alert>
        )}
        {l.published && (
          <div className="stack-sm">
            <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
              <span className="small muted">Live since {ukDate(l.published_at)}.</span>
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

        <FillFromCar key={car.id} carId={car.id} reg={l.reg} suggest={l.suggest} form={form} setForm={setForm} />
        <div className="grid-2">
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
          <Field label="MPG" hint="Leave blank to hide it."><Input inputMode="decimal" {...inp("mpg")} /></Field>
          <Field label="Seats"><Input inputMode="numeric" {...inp("seats")} /></Field>
          <Field className="at-price" label="Price"><MoneyInput value={form.price} onChange={put("price")} /></Field>
          <Field label="From per month" hint="The finance figure shown on the advert. Leave blank to show none.">
            <MoneyInput value={form.monthly} onChange={put("monthly")} />
          </Field>
        </div>
        <Field className="at-description" label="Description" hint="Spec, history, condition: what a buyer wants to know.">
          <Textarea rows={8} {...inp("description")} />
        </Field>
        <Toggle checked={form.featured} onChange={put("featured")} label="Featured (shown first on the website)" />
        <div className="stack-sm">
          <Toggle
            checked={form.show_reg}
            onChange={put("show_reg")}
            disabled={!l.reg}
            label={l.reg ? `Show the reg on the website (${l.reg})` : "Show the reg on the website (add a reg to the car first)"}
          />
          <p className="small muted" style={{ margin: 0 }}>Shown as a number plate next to the car's name. Off by default.</p>
        </div>

        {meta.lookups?.vdg && isAdmin && (
          <SpecSuggest reg={l.reg} form={form} setForm={setForm} price={meta.lookups.vdg_prices?.spec} />
        )}

        <Field label="Features & comfort" hint="Tick what the car has. They show as an icon grid on the car page.">
          <div className="lf-groups">
            {(l.options.features || []).map((g) => (
              <fieldset key={g.group} className="lf-group">
                <legend>{g.group}</legend>
                {g.items.map((it) => {
                  const on = form.features.includes(it.key);
                  return (
                    <label key={it.key} className={"lf-item" + (on ? " on" : "")}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => setForm((f) => ({
                          ...f,
                          features: on ? f.features.filter((k) => k !== it.key) : [...f.features, it.key],
                        }))}
                      />
                      <span>{it.label}</span>
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <span className="small muted">{form.features.length} ticked</span>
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
        text-decoration: underline; cursor: pointer; font: inherit; }
        .lf-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
        .lf-group { border: 1px solid var(--border, #e3e7ea); border-radius: 10px; padding: 10px 12px 12px; margin: 0; min-width: 0; }
        .lf-group legend { padding: 0 6px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted, #667); }
        .lf-item { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 7px; cursor: pointer; font-size: 14px; }
        .lf-item:hover { background: rgba(0,0,0,.04); }
        .lf-item.on { font-weight: 600; }
        .lf-item input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent, #0E7490); }`}</style>
    </Card>
  );
}

const FILL = [["fuel", "Fuel"], ["gearbox", "Gearbox"], ["body", "Body"], ["engine_cc", "Engine", (v) => `${v}cc`],
  ["mpg", "MPG"], ["seats", "Seats"]];

// Fills the empty advert boxes from the reg check: the details saved on the car, or a check run here.
// Nothing goes on the website until the dealer has looked it over and saved.
function FillFromCar({ carId, reg, suggest, form, setForm }) {
  const { meta, isAdmin } = useApp();
  const [run, busy] = useAction();
  const [found, setFound] = useState(null); // the reply to a check run from here
  const paid = !!meta.lookups?.vdg;
  const canCheck = isAdmin && (paid || meta.lookups?.dvla || meta.lookups?.mot);
  const known = { ...suggest, ...(found?.plate_retained ? {} : found?.listing) };
  const electric = (form.fuel || known.fuel) === "Electric"; // no engine size or MPG to find
  const empty = FILL.filter(([k]) => form[k] === "" && !(electric && (k === "engine_cc" || k === "mpg")));
  const ready = empty.filter(([k]) => known[k]);
  const missing = empty.filter(([k]) => !known[k]);
  if (!empty.length && !found) return null;

  // The app isn't refreshed after the check: that would reload this form and lose anything typed.
  const check = async () => {
    if (paid && !confirmPaid(`Check ${reg}?`, meta.lookups.vdg_prices?.check)) return;
    const res = await run(() => api.post(`/admin/api/cars/${carId}/check`));
    if (res?.result) setFound(res.result);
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
          {canCheck && <Button size="sm" busy={busy} disabled={!reg} onClick={check}>Check the reg</Button>}
          <span className="small muted">
            {!reg ? "Add a reg to the car first, then the reg check can fill these in"
              : `${canCheck ? "To find" : "Not known yet"}: ${names(missing)}`}
            {canCheck && reg ? `. ${paid ? `Vehicle Data Global, ${meta.lookups.vdg_prices?.check || "paid"}` : "Free DVLA and DVSA lookup"}` : ""}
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
function SpecSuggest({ reg, form, setForm, price }) {
  const [busy, setBusy] = useState(false);
  const [spec, setSpec] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { setSpec(null); setError(""); }, [reg]);

  const run = async () => {
    if (!confirmPaid(`Look up the equipment for ${reg}?`, price)) return;
    setBusy(true);
    setError("");
    try {
      setSpec(await api.get("/admin/api/vehicle-spec", { reg }));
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
        <Button size="sm" icon={Sparkles} busy={busy} disabled={!reg} onClick={run}>
          {spec ? "Look up again" : "Suggest features from the reg"}
        </Button>
        <span className="small muted">
          {reg ? `Vehicle Data Global, ${price || "paid"} a lookup` : "Add a reg to the car first"}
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
