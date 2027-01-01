"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import FeatureIcon from "@/shared/components/FeatureIcon";
import MakeLogo from "@/shared/components/MakeLogo";
import { iconFor, pounds, splitPacks } from "@/shared/lib/packs";
import { featureGroups, shownFirst } from "@/shared/lib/features";
import { specGroups } from "@/shared/lib/specs";
import type { Pack, Vehicle } from "@/shared/lib/cars";
import "./car-features.css";

/** Boxes to a row, so the last row is as full as it can be. */
const perRow = (n: number) => (n <= 5 ? n : n === 6 ? 3 : n <= 8 ? 4 : 5);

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
export default function CarFeatures({ car }: { car: Vehicle }) {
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
          <ul className="cf-grid" style={{ "--n": perRow(first.length) } as CSSProperties}>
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
  const listed = trim?.includes.length ? [trim, ...packs] : packs;
  if (listed.length > 0) {
    tabs.push({
      id: "packs", label: "Packs", body: (
        <div className="cf-packs">
          {listed.map((p) => (
            <section key={p.name} className="cf-pack">
              <div className="cf-pack-head">
                <h3>{p.name}</h3>
                {p.price ? <span>{pounds(p.price)} when new</span> : null}
              </div>
              <Items pack={p} />
            </section>
          ))}
        </div>
      ),
    });
  }
  tabs.push({
    id: "specification", label: "Specification", body: (
      <div className="cf-specs">
        {specGroups(car).map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3>{g.title}</h3>
            <dl>{g.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>
        ))}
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

  // A link to #packs anywhere on the page comes here, and opens the Packs tab if there is one.
  const hasPacks = Boolean(trim) || packs.length > 0;
  const hasTab = listed.length > 0;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hasPacks) return undefined;
    const show = () => { if (hasTab) setOpen("packs"); root.current?.scrollIntoView(); };
    const onClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || !(e.target as Element).closest?.('a[href="#packs"]')) return;
      e.preventDefault();
      show();
      (buttons.current.packs ?? root.current)?.focus({ preventScroll: true });
    };
    if (window.location.hash === "#packs") show();
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [hasPacks, hasTab]);

  const amg = trim?.name.startsWith("AMG");
  const make = amg ? "AMG" : car.brand;
  const about = worth.length > 1 ? `${pounds(worth.reduce((a, n) => a + n))} of packs when new` : trim?.price ? `${pounds(trim.price)} when new` : "";
  return (
    <div className="cv-card cf" ref={root} tabIndex={-1}>
      {hasPacks && (
        <div className="cf-banner">
          <MakeLogo make={make} size={amg ? 104 : 60} />
          <div>
            <p className="cf-banner-name">{trim ? `${car.brand} ${trim.name}` : `Packs on this ${car.brand}`}</p>
            {about && <p className="cf-banner-about">{about}</p>}
          </div>
          <span className={amg ? "cf-banner-mark whole" : "cf-banner-mark"} aria-hidden="true"><MakeLogo make={make} size={300} /></span>
        </div>
      )}
      <div className="cf-head">
        <h2 className="cv-h2">{tabs.length > 1 ? "Features" : "Specification"}</h2>
        {tabs.length > 1 && (
          <div className="cf-tabs" role="tablist" aria-label="About this car" onKeyDown={onKey}>
            {tabs.map((t) => (
              <button key={t.id} ref={(el) => { buttons.current[t.id] = el; }} type="button" role="tab" id={`cf-tab-${t.id}`} aria-controls={`cf-${t.id}`}
                aria-selected={open === t.id} tabIndex={open === t.id ? 0 : -1} onClick={() => setOpen(t.id)}>{t.label}</button>
            ))}
          </div>
        )}
      </div>
      {/* every tab is on the page, so search engines read them all */}
      {tabs.length === 1 ? <div>{tabs[0].body}</div> : tabs.map((t) => (
        <div key={t.id} id={`cf-${t.id}`} role="tabpanel" aria-labelledby={`cf-tab-${t.id}`} hidden={open !== t.id}>{t.body}</div>
      ))}
    </div>
  );
}
