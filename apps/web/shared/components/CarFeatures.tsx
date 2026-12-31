"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Star } from "lucide-react";
import FeatureIcon from "@/shared/components/FeatureIcon";
import MakeLogo from "@/shared/components/MakeLogo";
import { iconFor, pounds, splitPacks } from "@/shared/lib/packs";
import { featureGroups, shownFirst } from "@/shared/lib/features";
import type { Pack, Vehicle } from "@/shared/lib/cars";
import "./car-features.css";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What's in a pack, one to a line. */
const Items = ({ pack }: { pack: Pack }) => pack.includes.length === 0 ? null : (
  <ul>
    {pack.includes.map((t) => {
      const icon = iconFor(t);
      return <li key={t}>{icon ? <FeatureIcon name={icon} size={28} /> : <Check size={20} strokeWidth={2.5} aria-hidden="true" />}<span>{t}</span></li>;
    })}
  </ul>
);

/** The car's features, packs and specification, in tabs. A tab with nothing in it is left out. */
export default function CarFeatures({ car, specs }: { car: Vehicle; specs: [string, string | number][] }) {
  const groups = featureGroups(car);
  const first = shownFirst(car);
  const { trim, packs } = splitPacks(car.packs);
  const worth = [trim, ...packs].flatMap((p) => p?.price ?? []);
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
  if (trim || packs.length > 0) {
    tabs.push({
      id: "packs", label: "Packs", body: (
        <div className="cf-packs">
          <div className="cf-trim">
            <MakeLogo make={trim?.name.startsWith("AMG") ? "AMG" : car.brand} size={trim?.name.startsWith("AMG") ? 84 : 52} />
            <div>
              <h3>{trim ? `${car.brand} ${trim.name}` : `Packs on this ${car.brand}`}</h3>
              {(trim || worth.length > 1) && (
                <p>{[trim ? "This car's trim" : "", worth.length > 1 ? `${pounds(worth.reduce((a, n) => a + n))} of packs when new`
                  : trim?.price ? `${pounds(trim.price)} when new` : ""].filter(Boolean).join(" · ")}</p>
              )}
            </div>
            {trim && <Items pack={trim} />}
          </div>
          {packs.length > 0 && <div className="cf-pack-grid">
          {packs.map((p) => (
            <section key={p.name} className="cf-pack">
              <div className="cf-pack-head">
                <h3>{p.name}</h3>
                {p.price ? <span>{pounds(p.price)} when new</span> : null}
              </div>
              <Items pack={p} />
            </section>
          ))}
          </div>}
        </div>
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

  // A link to #packs anywhere on the page opens the Packs tab.
  const hasPacks = tabs.some((t) => t.id === "packs");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasPacks) return undefined;
    const show = () => { setOpen("packs"); root.current?.scrollIntoView(); };
    const onClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !(e.target as Element).closest?.('a[href="#packs"]')) return;
      e.preventDefault();
      show();
      buttons.current.packs?.focus({ preventScroll: true });
    };
    if (window.location.hash === "#packs") show();
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [hasPacks]);

  if (tabs.length === 1) {
    return <div className="cv-card cf"><h2 className="cv-h2">Specification</h2>{tabs[0].body}</div>;
  }
  const has = [trim ? `${trim.name} trim` : "", packs.length ? count(packs.length, "pack") : "", total ? count(total, "feature") : ""].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1");
  return (
    <div className="cv-card cf" ref={root}>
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
