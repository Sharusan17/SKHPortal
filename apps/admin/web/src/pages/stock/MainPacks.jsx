import { useEffect, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { api } from "../../api.js";
import { Button, Field, Input, Textarea } from "../../components/ui.jsx";
import { useSaved } from "../../components/VehicleData.jsx";
import "./main-packs.css";

// "M Sport Package" and "M Sport" are the same thing said twice (packs.py _key).
const keyOf = (name) => name.toLowerCase().replace(/\b(packs?|packages?|pkg)\b/g, "").replace(/[^a-z0-9]/g, "") || name.toLowerCase();
const without = (list, taken) => list.filter((p) => !taken.some((t) => keyOf(t.name) === keyOf(p.name)));

const MOST = 12; // as many as can be saved (packs.py MAX_PACKS)

// The model's equipment for a reg: what was looked up before, which is free ("saved" never pays), until
// setSpec is given a newer lookup.
export function useSpec(reg) {
  const [spec, setSpec] = useState(null);
  const saved = useSaved(reg, "").spec?.pence === 0;
  useEffect(() => { setSpec(null); }, [reg]);
  useEffect(() => {
    if (!saved || !reg) return undefined;
    let live = true;
    api.get("/admin/api/vehicle-spec", { reg, saved: true })
      .then((r) => { if (live && r) setSpec((s) => s || r); }).catch(() => {});
    return () => { live = false; };
  }, [saved, reg]);
  return [spec, setSpec];
}

// What's wrong with the packs, if anything, as the server would say it (packs.py clean).
export function packsProblem(packs) {
  for (const p of packs || []) {
    const price = String(p.price ?? "").replace(/[£,\s]/g, "");
    if (price && !(/^\d{1,7}(\.\d{1,2})?$/.test(price) && +price >= 1 && +price <= 100000)) return `Check the price of ${p.name || "your new pack"}`;
    if (!p.name.trim() && (price || p.includes.some((t) => t.trim()))) return "Give your new pack a name";
  }
  return "";
}

// The packs filled in without asking: the car's trim, then the ones every car of its model has.
export function autoPacks(trim, spec) {
  const standard = spec?.packs?.standard || [];
  if (!trim) return standard.slice(0, MOST);
  const same = standard.find((p) => keyOf(p.name) === keyOf(trim)); // "M Sport Package" on an M Sport is its trim
  return [{ name: trim, includes: same?.includes || [] }, ...standard.filter((p) => p !== same)].slice(0, MOST);
}

const About = ({ p }) => {
  const inside = p.includes.filter((t) => t.trim()).join(", ");
  return (
    <span>
      <b>{p.name || "New pack"}</b>{p.price ? <span className="mp-price"> {/^£/.test(p.price) ? "" : "£"}{(+p.price || p.price).toLocaleString("en-GB")} new</span> : null}
      {inside && <small>{inside}</small>}
    </span>
  );
};

// The advert's Main packs. `value` is what will show on the website, `auto` what was filled in from the reg
// and `optional` what the model could be bought with: tapped on only if this car has it.
export default function MainPacks({ value, onChange, auto = [], optional = [], empty }) {
  const [editing, setEditing] = useState(-1); // the row that's open
  const change = (i, part) => onChange(value.map((p, at) => (at === i ? { ...p, ...part } : p)));
  const back = without(auto, value); // filled in, then taken off
  const more = without(without(optional, value), auto);
  const add = (p) => (
    <button key={p.name} type="button" className="mp-add" disabled={value.length >= MOST} onClick={() => { setEditing(-1); onChange([...value, p]); }}>
      <Plus size={15} aria-hidden="true" />
      <About p={p} />
    </button>
  );
  return (
    <div className="mp" id="main-packs" tabIndex={-1} role="group" aria-label="Main packs">
      <div>
        <b>Main packs</b>
        <p className="small muted">Shown beside the car's status on its page, and in the Packs tab. Check them against the car.</p>
      </div>
      {value.length > 0 ? (
        <ul className="mp-on">
          {value.map((p, i) => (
            <li key={i}>
              <About p={p} />
              <button type="button" aria-label={`Change ${p.name || "this pack"}`} title="Change" aria-expanded={editing === i}
                onClick={() => setEditing(editing === i ? -1 : i)}><Pencil size={16} /></button>
              <button type="button" aria-label={`Take off ${p.name || "this pack"}`} title="Take off"
                onClick={() => { setEditing(-1); onChange(value.filter((x) => x !== p)); }}><X size={17} /></button>
              {editing === i && (
                <div className="mp-edit">
                  <Field label="Name"><Input autoFocus={!p.name} maxLength={80} value={p.name} onChange={(e) => change(i, { name: e.target.value })} /></Field>
                  <Field label="Price when new (optional)" hint="In pounds. Shows on the website if filled in.">
                    <Input inputMode="decimal" maxLength={10} value={p.price ?? ""} onChange={(e) => change(i, { price: e.target.value })} />
                  </Field>
                  <Field label="What's in it" hint="One thing on each line.">
                    <Textarea rows={Math.max(4, p.includes.length + 1)} value={p.includes.join("\n")} onChange={(e) => change(i, { includes: e.target.value.split("\n") })} />
                  </Field>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="small muted">{back.length || more.length ? "None picked, so the section won't show." : empty || "None yet."}</p>}
      {back.length > 0 && <div className="mp-more"><span className="small">On this model</span>{back.map(add)}</div>}
      {more.length > 0 && (
        <div className="mp-more"><span className="small">Optional packs: tap only the ones this car has. A price is the maker's list price for the model</span>{more.map(add)}</div>
      )}
      <div>
        <Button size="sm" icon={Plus} disabled={value.length >= MOST} onClick={() => { setEditing(value.length); onChange([...value, { name: "", includes: [] }]); }}>Add your own pack</Button>
      </div>
    </div>
  );
}
