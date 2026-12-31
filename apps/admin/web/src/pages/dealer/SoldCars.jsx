import { useEffect, useRef, useState } from "react";
import { BadgeCheck, ExternalLink, Eye, EyeOff, ImagePlus, Pencil, Save, Send, Star, Trash2 } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea, useAction, useLoad, useToast } from "../../components/ui.jsx";
import { titleOf, titleParts } from "../../components/MakeModel.jsx";
import { useApp } from "../../context.js";
import { plural } from "../../format.js";
import RegFill from "./RegFill.jsx";
import FeatureTicks, { NO_INFO, withSpec } from "../stock/FeatureTicks.jsx";
import MainPacks, { autoPacks, useSpec } from "../stock/MainPacks.jsx";
import "../stock/add-car.css";

const URL_ = "/admin/api/dealer/sold-cars";
const KEYS = ["title", "body", "fuel", "gearbox", "year", "mileage", "colour", "engine_cc", "mpg", "seats", "description"];
// The title is typed as a make and a model. A saved title stays as it was until one of them is changed.
const formOf = (car) => {
  const [brand, model] = titleParts(car?.title, car?.brand);
  return { brand, model, ...wordsOf(car) };
};
const toSend = (form, start) => {
  const { model, ...rest } = form;
  const was = titleParts(start.title, start.brand);
  const same = form.brand === was[0] && model === was[1];
  return { ...rest, title: same ? form.title : titleOf(form.brand, model) };
};
const wordsOf = (car) => ({ ...Object.fromEntries(KEYS.map((k) => [k, car?.[k] == null ? "" : String(car[k])])), features: [...(car?.features || [])],
  feature_info: car?.feature_info || NO_INFO,
  packs: car?.packs || null }); // null: never saved, so what the reg gives is filled in
const photo = (id) => `${URL_}/photos/${id}/thumb`;
const stockPhoto = (id) => `/admin/api/photos/${id}/thumb`;

// Cars shown on the website as sold and nowhere else: they're kept apart from the Stock Book, so they
// never count in stock, sales, profit, VAT, jobs or reminders. There's no price to fill in.
// This list is at the bottom of the Stock page; new ones come from Add a car or a car's own page.
export default function SoldCars() {
  const { version } = useApp();
  const load = useLoad(() => api.get(URL_), [version]);
  const [open, setOpen] = useState(null); // the car being changed
  const [act, busy] = useAction();
  const d = load.data;
  const cars = d?.cars || [];
  const done = (res) => { if (res) load.reload(); };

  const remove = async (c) => {
    if (!window.confirm(`Delete ${c.title}? It comes off the website and its photos go too. This can't be undone.`)) return;
    done(await act(() => api.del(`${URL_}/${c.id}`)));
  };

  if (!cars.length && !load.error) return null;
  return (
    <Card title="Sold cars on display" icon={BadgeCheck}>
      <div className="stack">
        <p className="small muted" style={{ margin: 0 }}>
          These only show on the website, and never count in your stock, sales, VAT, jobs or MOT reminders. To add one, use
          Add a car and pick Display as sold.
        </p>
        {load.error && <Alert tone="error">{load.error.message}</Alert>}
        {d && !d.ready && <Alert tone="warning">The website's stock tables aren't in this database, so cars can be saved here but not shown.</Alert>}
        {open ? (
          <SoldCarForm key={open.id} start={open} data={d} onChanged={load.reload} onClose={() => { setOpen(null); load.reload(); }} />
        ) : cars.length > 0 && (
          <ul className="sd-list">
            {cars.map((c) => (
              <li key={c.id}>
                {c.photos[0] ? <img src={photo(c.photos[0])} alt="" loading="lazy" /> : <span className="sd-none">No photo</span>}
                <div className="sd-text">
                  <strong>{c.title}</strong>
                  <span className="small muted">{[c.year, plural(c.photos.length, "photo")].filter(Boolean).join(" · ")}</span>
                  <span>{c.showing ? <Badge tone="blue">Shown as sold</Badge> : <Badge tone="gray">Hidden</Badge>}</span>
                </div>
                <div className="sd-acts">
                  <Button size="sm" icon={Pencil} onClick={() => setOpen(c)}>Edit</Button>
                  {c.showing
                    ? <Button size="sm" variant="ghost" icon={EyeOff} disabled={busy} onClick={async () => done(await act(() => api.post(`${URL_}/${c.id}/hide`, {})))}>Hide</Button>
                    : <Button size="sm" variant="ghost" icon={Eye} disabled={busy || !d.ready} onClick={async () => done(await act(() => api.post(`${URL_}/${c.id}/show`, {})))}>Show</Button>}
                  {c.url && <a className="btn btn-ghost btn-sm" href={c.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /><span>View</span></a>}
                  <Button size="sm" variant="ghost" icon={Trash2} disabled={busy} aria-label={`Delete ${c.title}`} onClick={() => remove(c)} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <style>{CSS}</style>
    </Card>
  );
}

// The short form on its own: a new car, or one already in stock (carId), filled in from it. A stock car can
// stay where it is and only show as sold on the website, or be swapped for one that's only on the website.
export function DisplayAsSold({ carId, reg, onClose, onDone }) {
  const load = useLoad(() => Promise.all([api.get(URL_), carId ? api.get(`${URL_}/from/${carId}`) : {}]), [carId]);
  const [keep, setKeep] = useState(!!carId);
  if (load.error) return <Alert tone="error">{load.error.message}</Alert>;
  if (!load.data) return <p className="muted">Loading</p>;
  const [data, from] = load.data;
  const stuck = from.why_not || [];
  return (
    <>
      {!data.ready && <Alert tone="warning">The website's stock tables aren't in this database, so it can't be shown.</Alert>}
      {carId && (
        <div className="stack-sm" style={{ marginBottom: 16 }}>
          <div className="ac-choice" role="group" aria-label="What happens to your stock">
            <button type="button" aria-pressed={keep} onClick={() => setKeep(true)}>Keep it in my stock</button>
            <button type="button" aria-pressed={!keep} disabled={stuck.length > 0} onClick={() => setKeep(false)}>Take it out of my stock</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {keep ? "Only the website changes: it shows as sold with no price. Your stock, books, jobs and invoices stay the same, and you can switch it back."
              : "For a car you never really had in stock. Its purchase details, documents and history are deleted, and only what's below is kept for the website."}
            {stuck.length > 0 && ` It can't be taken out of your stock: ${stuck.join(" ")}`}
          </p>
        </div>
      )}
      <SoldCarForm start={{ ...from, photos: [] }} reg={reg} carId={carId} keep={keep} stockPhotos={from.photos || []} data={data} onChanged={() => {}} onClose={onClose} onDone={onDone} />
      <style>{CSS}</style>
    </>
  );
}

function SoldCarForm({ start, reg, carId, keep = false, stockPhotos = [], data, onChanged, onClose, onDone = onClose }) {
  const [car, setCar] = useState(start.id ? start : null); // as saved; null until a new one is first saved
  const [form, setForm] = useState(() => formOf(start));
  const [taken, setTaken] = useState(stockPhotos); // the stock car's photos to copy over
  const [waiting, setWaiting] = useState([]); // photos picked and not sent yet: { file, url }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  const top = useRef(null);
  const urls = useRef([]);
  useEffect(() => {
    if (start.id) top.current?.scrollIntoView({ block: "nearest" }); // opened from the list
    const made = urls.current;
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // Main packs: from the stock car's reg, or from the look-up on this form.
  const [stockSpec] = useSpec(carId ? start.reg : "");
  const [looked, setLooked] = useState({ trim: "", spec: null });
  const model = looked.spec || (stockSpec?.plate_retained ? null : stockSpec);
  const auto = start.id ? start.packs || [] : autoPacks(looked.trim || start.trim, model);

  const put = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const inp = (k) => ({ value: form[k], onChange: (e) => put(k)(e.target.value) });
  const opts = (list, blank) => [{ value: "", label: blank }, ...list.map((o) => ({ value: o, label: o }))];
  const pick = (files) => {
    const added = [...files].map((file) => ({ file, url: URL.createObjectURL(file) })); // now: the box is emptied next
    urls.current.push(...added.map((a) => a.url));
    setWaiting((w) => [...w, ...added]);
  };

  // What the reg look-up found goes in the empty boxes; anything typed or ticked by hand is kept.
  // What it filled in for a different reg goes first.
  const filled = useRef({ plate: "", fields: {}, features: [], info: NO_INFO });
  const latest = useRef(form); // the form can be typed in while the look-up runs
  latest.current = form;
  const fill = (found) => {
    const old = filled.current;
    const now = latest.current;
    const other = old.plate !== found.plate;
    const next = { ...now, features: other ? now.features.filter((k) => !old.features.includes(k)) : now.features,
      packs: other ? null : now.packs };
    const mine = { plate: found.plate, fields: other ? {} : { ...old.fields }, features: other ? [] : old.features };
    const { title, ...fields } = found.fields;
    const [brand, model] = titleParts(title, fields.brand);
    for (const [k, v] of Object.entries({ ...fields, brand, model })) {
      if (other && next[k] && next[k] === old.fields[k]) next[k] = "";
      if (!next[k] && v) { next[k] = String(v); mine.fields[k] = next[k]; }
    }
    const added = found.features.filter((k) => !next.features.includes(k));
    next.features = [...next.features, ...added];
    mine.features = [...mine.features, ...added];
    // The sound brand and wheel size: the last reg's go, then this one's fill what's empty.
    const kept = { ...now.feature_info };
    if (other) for (const k of ["audio", "wheels"]) if (kept[k] && String(kept[k]) === String(old.info[k])) kept[k] = NO_INFO[k];
    next.feature_info = withSpec(kept, found.spec);
    mine.info = found.spec ? withSpec(NO_INFO, found.spec) : other ? NO_INFO : old.info;
    filled.current = mine;
    setLooked((was) => ({ trim: found.trim || (other ? "" : was.trim), spec: found.spec || (other ? null : was.spec) }));
    setForm(next);
  };

  const go = async (work) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  // The words first, then each photo, then on to the website. What has been saved stays saved if a later step fails.
  const save = (show) => go(async () => {
    if (show && !(form.brand.trim() && form.model.trim())) throw new Error("Add the make and the model, like Audi and RS3 Sportback.");
    const words = { ...toSend(form, start), packs: form.packs || (auto.length ? auto : null) };
    if (keep) {
      while (waiting.length) { // onto the stock car itself, with its other photos
        const fd = new FormData();
        fd.append("files", waiting[0].file);
        await api.post(`/admin/api/cars/${carId}/photos`, fd);
        waiting.shift();
        setWaiting([...waiting]);
      }
      const res = await api.post(`/admin/api/dealer/listings/${carId}/show-as-sold`, { ...words, on: true });
      toast("success", res.message);
      onDone(true);
      return;
    }
    if (carId && !window.confirm(`Take ${start.reg || "this car"} out of your stock and show it on the website as sold? Its purchase details, documents and history are deleted, and its cost comes out of your books. This can't be undone.`)) return;
    let now = await (car ? api.patch(`${URL_}/${car.id}`, words) : api.post(URL_, carId ? { ...words, from_car: carId, photos: taken } : words));
    setCar(now);
    setTaken([]);
    for (const w of waiting) {
      const fd = new FormData();
      fd.append("file", w.file);
      now = await api.post(`${URL_}/${now.id}/photos`, fd);
      setCar(now);
      setWaiting((all) => all.filter((x) => x !== w));
    }
    if (show && !now.showing) now = await api.post(carId ? `/admin/api/cars/${carId}/display-as-sold/${now.id}` : `${URL_}/${now.id}/show`, {});
    toast("success", now.showing ? "On the website, shown as sold." : "Saved. It isn't on the website yet.");
    onDone();
  });
  // Backing out of a swap that didn't finish: the copy goes, the stock car was never touched.
  const cancel = async () => {
    if (carId && car && !car.showing) await api.del(`${URL_}/${car.id}`).catch(() => {});
    onClose();
  };
  const photoWork = (work) => go(async () => { setCar(await work()); onChanged(); });

  return (
    <div className="stack sd-form" ref={top}>
      {start.id && <h3>{start.title}</h3>}
      {!start.id && !carId && (
        <p className="small muted" style={{ margin: 0 }}>
          For a car you've sold that isn't in your stock. It only shows on the website, and never counts in your stock, sales, VAT or jobs.
        </p>
      )}
      {!start.id && !carId && <RegFill start={reg} options={data.options} onFound={fill} />}
      <div className="grid-2">
        <Field label="Make" hint="e.g. Audi"><Input {...inp("brand")} /></Field>
        <Field label="Model" hint="As customers see it, e.g. RS3 Sportback"><Input {...inp("model")} /></Field>
        <Field label="Year"><Input inputMode="numeric" {...inp("year")} /></Field>
        <Field label="Mileage"><Input inputMode="numeric" {...inp("mileage")} /></Field>
        <Field label="Body"><Select value={form.body} onChange={put("body")} options={opts(data.options.body, "Pick body type")} /></Field>
        <Field label="Fuel"><Select value={form.fuel} onChange={put("fuel")} options={opts(data.options.fuel, "Pick fuel")} /></Field>
        <Field label="Gearbox"><Select value={form.gearbox} onChange={put("gearbox")} options={opts(data.options.gearbox, "Pick gearbox")} /></Field>
        <Field label="Colour" hint="Optional"><Input {...inp("colour")} /></Field>
        <Field label="Engine size (cc)" hint="Optional, e.g. 1984"><Input inputMode="numeric" {...inp("engine_cc")} /></Field>
        <Field label="MPG" hint="Optional"><Input inputMode="decimal" {...inp("mpg")} /></Field>
        <Field label="Seats" hint="Optional"><Input inputMode="numeric" {...inp("seats")} /></Field>
      </div>
      <Field label="Description" hint="Optional"><Textarea rows={6} {...inp("description")} /></Field>

      <div className="stack-sm">
        <strong className="small">Photos</strong>
        <div className="sd-photos">
          {(car?.photos || []).map((id, i) => (
            <figure key={id}>
              <img src={photo(id)} alt={`Photo ${i + 1}`} />
              {i === 0 ? <figcaption>Main</figcaption>
                : <button type="button" disabled={busy} aria-label={`Make photo ${i + 1} the main one`} title="Make main" onClick={() => photoWork(() => api.post(`${URL_}/photos/${id}/main`, {}))}><Star size={16} /></button>}
              <button type="button" className="sd-del" disabled={busy} aria-label={`Delete photo ${i + 1}`} title="Delete"
                onClick={() => window.confirm("Delete this photo?") && photoWork(() => api.del(`${URL_}/photos/${id}`))}><Trash2 size={16} /></button>
            </figure>
          ))}
          {(keep ? stockPhotos : taken).map((id, i) => (
            <figure key={`s${id}`}>
              <img src={stockPhoto(id)} alt={`Photo ${i + 1}`} />
              {i === 0 ? <figcaption>Main</figcaption>
                : !keep && <button type="button" disabled={busy} aria-label={`Make photo ${i + 1} the main one`} title="Make main" onClick={() => setTaken((all) => [id, ...all.filter((x) => x !== id)])}><Star size={16} /></button>}
              {!keep && <button type="button" className="sd-del" disabled={busy} aria-label={`Leave out photo ${i + 1}`} title="Leave out" onClick={() => setTaken((all) => all.filter((x) => x !== id))}><Trash2 size={16} /></button>}
            </figure>
          ))}
          {waiting.map((w) => (
            <figure key={w.url} className="is-new">
              <img src={w.url} alt={w.file.name} />
              <button type="button" className="sd-del" disabled={busy} aria-label={`Take off ${w.file.name}`} title="Take off" onClick={() => setWaiting((all) => all.filter((x) => x !== w))}><Trash2 size={16} /></button>
            </figure>
          ))}
          <label className="sd-add">
            <ImagePlus size={20} /><span>Add photos</span>
            <input type="file" accept="image/*,.heic,.heif" multiple disabled={busy} onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
        {waiting.length > 0 && <span className="small muted">{plural(waiting.length, "new photo")}, added when you save.</span>}
      </div>

      <MainPacks value={form.packs || auto} onChange={put("packs")} auto={auto} optional={model?.packs?.optional} />

      <div className="stack-sm">
        <strong className="small">Features & comfort (optional)</strong>
        <FeatureTicks groups={data.options.features} value={form.features} onChange={put("features")}
          info={form.feature_info} onInfo={put("feature_info")} />
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="row" style={{ justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
        <Button variant="ghost" disabled={busy} onClick={cancel}>Cancel</Button>
        {!carId && <Button icon={Save} disabled={busy} onClick={() => save(false)}>{car?.showing ? "Save and update website" : "Save for later"}</Button>}
        {!car?.showing && <Button variant="primary" icon={Send} busy={busy} disabled={!data.ready} onClick={() => save(true)}>Display as sold</Button>}
      </div>
    </div>
  );
}

const CSS = `
  .sd-list { list-style: none; margin: 0; padding: 0; display: grid; }
  .sd-list li { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid var(--border, #e3e7ea); }
  .sd-list img, .sd-none { width: 96px; height: 72px; object-fit: cover; border-radius: 8px; flex: none; background: var(--panel-2); }
  .sd-none { display: grid; place-items: center; font-size: 12px; color: var(--muted); }
  .sd-text { display: grid; gap: 3px; flex: 1 1 170px; min-width: 0; justify-items: start; }
  .sd-acts { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .sd-form { scroll-margin-top: 90px; }
  .sd-form h3:not(.ac-step) { margin: 0; }
  .sd-photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
  .sd-photos figure { position: relative; margin: 0; aspect-ratio: 4/3; border-radius: 10px; overflow: hidden; background: var(--panel-2); }
  .sd-photos figure.is-new img { opacity: .75; }
  .sd-photos img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .sd-photos figcaption { position: absolute; left: 6px; top: 6px; background: rgba(0,0,0,.72); color: #fff; font-size: 12px; font-weight: 600; padding: 3px 8px; border-radius: 6px; }
  .sd-photos figure button { position: absolute; left: 6px; bottom: 6px; width: 34px; height: 34px; display: grid; place-items: center; border: 0; border-radius: 8px; background: rgba(0,0,0,.72); color: #fff; cursor: pointer; }
  .sd-photos figure button.sd-del { left: auto; right: 6px; }
  .sd-add { position: relative; aspect-ratio: 4/3; display: grid; place-content: center; justify-items: center; gap: 6px; border: 1.5px dashed var(--border, #d0d5dd); border-radius: 10px; cursor: pointer; font-size: 14px; }
  .sd-add input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .sd-add:focus-within { outline: 2px solid var(--accent, #0E7490); outline-offset: 2px; }
`;
