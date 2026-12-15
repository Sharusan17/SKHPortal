import { useEffect, useState } from "react";
import { EyeOff, Globe, Save, Send } from "lucide-react";
import { api } from "../../api.js";
import {
  Alert, Badge, Button, Card, Field, Input, MoneyInput, Select, Textarea, Toggle, useAction, useLoad,
} from "../../components/ui.jsx";
import { useApp } from "../../context.js";
import { ukDate } from "../../format.js";

const KEYS = ["title", "brand", "body", "fuel", "gearbox", "year", "mileage", "price", "monthly", "description", "featured"];
const str = (v) => (v === null || v === undefined ? "" : String(v));

function formFrom(l) {
  const f = {};
  for (const k of KEYS) f[k] = k === "featured" ? !!l[k] : str(l[k]);
  return f;
}

// Website tab: the car's advert on the Prestige Motors site. Photos come from the Photos tab.
export default function CarListing({ car, onPhotos }) {
  const { version, refresh } = useApp();
  const load = useLoad(() => api.get(`/admin/api/dealer/listings/${car.id}`), [car.id, version]);
  const [form, setForm] = useState(null);
  const [act, busy] = useAction();
  const l = load.data;

  useEffect(() => { if (l) setForm(formFrom(l)); }, [l]);

  if (!l || !form) return <Card title="Website" icon={Globe}><p className="muted">Loading…</p></Card>;

  const put = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const inp = (k) => ({ value: form[k], onChange: (e) => put(k)(e.target.value) });
  const opts = (list, blank) => [{ value: "", label: blank }, ...list.map((o) => ({ value: o, label: o }))];
  const body = () => ({ ...form });

  const after = (res) => { if (res) { load.reload(); refresh(); } };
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
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="small muted">Live since {ukDate(l.published_at)}.</span>
            {l.url && <a className="small" href={l.url} target="_blank" rel="noreferrer">View on the website</a>}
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
        text-decoration: underline; cursor: pointer; font: inherit; }`}</style>
    </Card>
  );
}
