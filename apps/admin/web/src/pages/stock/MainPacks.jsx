import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "../../api.js";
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

// The packs filled in without asking: the car's trim, then the ones every car of its model has.
export function autoPacks(trim, spec) {
  const standard = spec?.packs?.standard || [];
  return [...without(trim ? [{ name: trim, includes: [] }] : [], standard), ...standard].slice(0, MOST);
}

// The advert's Main packs. `value` is what will show on the website, `auto` what was filled in from the reg
// and `optional` what the model could be bought with: tapped on only if this car has it.
export default function MainPacks({ value, onChange, auto = [], optional = [], empty }) {
  const back = without(auto, value); // filled in, then taken off
  const more = without(without(optional, value), auto);
  if (!value.length && !back.length && !more.length && !empty) return null;
  const add = (p) => (
    <button key={p.name} type="button" className="mp-add" disabled={value.length >= MOST} onClick={() => onChange([...value, p])}>
      <Plus size={15} aria-hidden="true" />
      <span><b>{p.name}</b>{p.includes.length > 0 && <small>{p.includes.join(", ")}</small>}</span>
    </button>
  );
  return (
    <div className="mp" role="group" aria-label="Main packs">
      <div>
        <b>Main packs</b>
        <p className="small muted">Shown under the car's photo, and in the Packs tab on its page.</p>
      </div>
      {value.length > 0 ? (
        <ul className="mp-on">
          {value.map((p) => (
            <li key={p.name}>
              <span><b>{p.name}</b>{p.includes.length > 0 && <small>{p.includes.join(", ")}</small>}</span>
              <button type="button" aria-label={`Take off ${p.name}`} title="Take off"
                onClick={() => onChange(value.filter((x) => x !== p))}><X size={17} /></button>
            </li>
          ))}
        </ul>
      ) : <p className="small muted">{back.length || more.length ? "None picked, so the section won't show." : empty}</p>}
      {back.length > 0 && <div className="mp-more"><span className="small">On this model</span>{back.map(add)}</div>}
      {more.length > 0 && (
        <div className="mp-more"><span className="small">Optional packs: tap only the ones this car has</span>{more.map(add)}</div>
      )}
    </div>
  );
}
