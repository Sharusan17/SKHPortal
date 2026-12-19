import { useEffect, useState } from "react";
import { Copy, EyeOff, ExternalLink, Globe, Save, Send } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Badge, Button, Card, Field, Input, MoneyInput, Select, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { ukDate } from "../../format.js";
import { ListingChips } from "./ListingChips.jsx";

const KEYS = ["title", "brand", "body", "fuel", "gearbox", "year", "mileage", "price", "monthly", "description", "featured", "show_reg"];
const str = (v) => (v === null || v === undefined ? "" : String(v));

function formFrom(l) {
  const f = {};
  for (const k of KEYS) f[k] = k === "featured" || k === "show_reg" ? !!l[k] : str(l[k]);
  f.features = [...(l.features || [])];
  return f;
}

// Website tab: the car's advert on the Prestige Motors site. Photos come from the Photos tab.
export default function CarListing({ car, onPhotos }) {
  const { version, refresh } = useApp();
  const load = useLoad(() => api.get(`/admin/api/dealer/listings/${car.id}`), [car.id, version]);
  // This car's website numbers (views, enquiries, days in stock). Optional: the car page works without them.
  const stats = useLoad(() => api.get("/admin/api/dealer/listings/stats").catch(() => null), [car.id, version]);
  const [form, setForm] = useState(null);
  const [act, busy] = useAction();
  const [copied, setCopied] = useState(false);
  const l = load.data;
  const stat = stats.data?.cars?.[car.id];

  useEffect(() => { if (l) setForm(formFrom(l)); }, [l]);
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
          <Field label="Price"><MoneyInput value={form.price} onChange={put("price")} /></Field>
          <Field label="From per month" hint="The finance figure shown on the advert. Leave blank to show none.">
            <MoneyInput value={form.monthly} onChange={put("monthly")} />
          </Field>
        </div>
        <Field label="Description" hint="Spec, history, condition: what a buyer wants to know.">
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
            : "No photos yet: the website shows a placeholder. "}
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
      <style>{`.link-button { background: none; border: 0; padding: 0; color: var(--accent, inherit);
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
