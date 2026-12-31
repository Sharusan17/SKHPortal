import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { api } from "../../api.js";
import { Alert, Button, Field, Input, useAction, useLoad } from "../../components/ui.jsx";
import { titleOf, titleParts } from "../../components/MakeModel.jsx";
import { useApp } from "../../context.js";
import { navigate } from "../../router.js";
import { NO_INFO, withSpec } from "../stock/FeatureTicks.jsx";
import { autoPacks } from "../stock/MainPacks.jsx";
import RegFill from "./RegFill.jsx";
import { SOLD_CARS } from "./SoldCars.jsx";

const plate = (v) => (v || "").replace(/[^a-z0-9]/gi, "").toUpperCase();

// Add a car, Display as sold: the reg or just a name, then on to the car's own page for the rest.
// It's hidden from the website until it's published there.
export default function AddSold({ reg: start = "", onClose }) {
  const { refresh } = useApp();
  const load = useLoad(() => api.get(SOLD_CARS), []);
  const [reg, setReg] = useState(start);
  const [found, setFound] = useState(null); // what the last look-up gave, for the reg it was for
  const [name, setName] = useState({ make: "", model: "" });
  const [filled, setFilled] = useState({ make: "", model: "" }); // the part of it the look-up typed in
  const [act, busy] = useAction();
  if (load.error) return <Alert tone="error">{load.error.message}</Alert>;
  if (!load.data) return <p className="muted">Loading</p>;

  const onFound = (f) => {
    const [make, model] = titleParts(f.fields.title, f.fields.brand);
    const got = { make: make || "", model: model || "" };
    setFound((was) => (was?.plate === f.plate ? { ...f, trim: f.trim || was.trim, spec: f.spec || was.spec,
      features: f.features.length ? f.features : was.features,
      fields: { ...was.fields, ...Object.fromEntries(Object.entries(f.fields).filter(([, v]) => v)) } } : f));
    // Anything typed by hand is kept.
    setName((now) => Object.fromEntries(Object.keys(got).map((k) => [k, !now[k] || now[k] === filled[k] ? got[k] || now[k] : now[k]])));
    setFilled(got);
  };
  const add = async () => {
    const f = found?.plate === plate(reg) ? found : null;
    const packs = f ? autoPacks(f.trim, f.spec) : [];
    const res = await act(() => api.post(SOLD_CARS, {
      ...f?.fields, reg, brand: name.make.trim(), title: titleOf(name.make, name.model),
      ...(f && { features: f.features, feature_info: withSpec(NO_INFO, f.spec), packs: packs.length ? packs : null }),
    }));
    if (res) { refresh(); navigate(`/admin/sold-car/${res.id}`); }
  };
  const box = (k) => ({ value: name[k], onChange: (e) => setName((n) => ({ ...n, [k]: e.target.value })) });

  return (
    <div className="stack">
      <p className="small muted" style={{ margin: 0 }}>
        For a car you've sold that isn't in your stock. It only shows on the website, and never counts in your stock, sales, VAT or jobs.
      </p>
      <RegFill start={start} options={load.data.options} onFound={onFound} onReg={setReg} />
      <div className="grid-2">
        <Field label="Make" hint="e.g. Audi"><Input {...box("make")} /></Field>
        <Field label="Model" hint="As customers see it, e.g. RS3 Sportback"><Input {...box("model")} /></Field>
      </div>
      <div className="row" style={{ justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
        <span className="small muted" style={{ marginRight: "auto" }}>Next: its details and photos. It stays hidden until you publish it.</span>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={ArrowRight} busy={busy} disabled={!(name.make.trim() && name.model.trim())} onClick={add}>Next</Button>
      </div>
    </div>
  );
}
