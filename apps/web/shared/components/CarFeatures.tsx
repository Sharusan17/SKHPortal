"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, PackageCheck, Star } from "lucide-react";
import FeatureIcon from "@/shared/components/FeatureIcon";
import { featureGroups, shownFirst } from "@/shared/lib/features";
import type { Vehicle } from "@/shared/lib/cars";
import "./car-features.css";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The car's features, packs and specification, in tabs. A tab with nothing in it is left out. */
export default function CarFeatures({ car, specs }: { car: Vehicle; specs: [string, string | number][] }) {
  const groups = featureGroups(car);
  const first = shownFirst(car);
  const packs = car.packs ?? [];
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const shown = new Set(first.map((f) => f.key));
  const rest = groups.map((g) => ({ ...g, items: g.items.filter((f) => !shown.has(f.key)) })).filter((g) => g.items.length > 0);
  const [all, setAll] = useState(false);

  const tabs: { id: string; label: string; body: ReactNode }[] = [];
  if (total > 0) {
    tabs.push({
      id: "highlights", label: "Highlights", body: (
        <>
          <ul className="cf-grid">
            {first.map((f) => <li key={f.key}><FeatureIcon name={f.key} /><span>{f.label}</span></li>)}
          </ul>
          {rest.length > 0 && (
            <>
              <div id="cf-rest" className="cf-rest" hidden={!all}>
                {rest.map((g) => (
                  <section key={g.group} aria-label={g.group}>
                    <h3>{g.group}</h3>
                    <ul>{g.items.map((f) => <li key={f.key}><FeatureIcon name={f.key} size={30} />{f.label}</li>)}</ul>
                  </section>
                ))}
              </div>
              <button type="button" className="cf-more" aria-expanded={all} aria-controls="cf-rest" onClick={() => setAll((x) => !x)}>
                {all ? "Show fewer" : `Show all ${total} features`}<ChevronDown size={18} aria-hidden="true" />
              </button>
            </>
          )}
        </>
      ),
    });
  }
  if (packs.length > 0) {
    tabs.push({
      id: "packs", label: "Packs", body: (
        <ul className="cf-packs">
          {packs.map((p) => (
            <li key={p.name}>
              <PackageCheck size={22} strokeWidth={2} aria-hidden="true" />
              <div>
                <h3>{p.name}</h3>
                {p.includes.length > 0 && <p>{p.includes.join(", ")}</p>}
              </div>
            </li>
          ))}
        </ul>
      ),
    });
  }
  tabs.push({
    id: "specification", label: "Specification", body: (
      <div className="cv-spec">
        {specs.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}
      </div>
    ),
  });

  const [open, setOpen] = useState(tabs[0].id);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === open);
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setOpen(tabs[to].id);
    buttons.current[tabs[to].id]?.focus();
  };

  if (tabs.length === 1) {
    return <div className="cv-card cf"><h2 className="cv-h2">Specification</h2>{tabs[0].body}</div>;
  }
  const has = [packs.length ? count(packs.length, "pack") : "", total ? count(total, "feature") : ""].filter(Boolean).join(" and ");
  return (
    <div className="cv-card cf">
      <div className="cf-head">
        <h2 className="cv-h2">Features</h2>
        <div className="cf-tabs" role="tablist" aria-label="About this car" onKeyDown={onKey}>
          {tabs.map((t) => (
            <button key={t.id} ref={(el) => { buttons.current[t.id] = el; }} type="button" role="tab" id={`cf-tab-${t.id}`} aria-controls={`cf-${t.id}`}
              aria-selected={open === t.id} tabIndex={open === t.id ? 0 : -1} onClick={() => setOpen(t.id)}>{t.label}</button>
          ))}
        </div>
      </div>
      <p className="cf-note"><Star size={16} fill="currentColor" aria-hidden="true" />
        This {car.brand} {car.status === "SOLD" ? "came" : "comes"} with {has}</p>
      {/* every tab is on the page, so search engines read them all */}
      {tabs.map((t) => (
        <div key={t.id} id={`cf-${t.id}`} role="tabpanel" aria-labelledby={`cf-tab-${t.id}`} hidden={open !== t.id}>{t.body}</div>
      ))}
    </div>
  );
}
