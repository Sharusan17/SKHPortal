"use client";

// "Find a car" in the menu bar: a click goes to the stock page, hover or keyboard focus opens a
// wide panel to jump straight into a search: popular makes, body types, budget (price or monthly)
// and shortcuts to valuation and sourcing. Stock counts load the first time the panel opens.
import { useRef, useState } from "react";
import Link from "next/link";
import { getVehicles } from "@/shared/lib/api";
import { BRANDS, fmt, stockQuery, type Vehicle } from "@/shared/lib/cars";
import { CartoonCar, TYPES } from "@/shared/pages/BodyTypes";
import { useSite } from "@/shared/components/SiteProvider";

const PRICE = [30000, 50000, 75000, 100000, 150000];
const MONTHLY = [500, 750, 1000, 1500, 2000];

export default function FindCarMenu({ active }: { active: boolean }) {
  const site = useSite();
  const [cars, setCars] = useState<Vehicle[] | null>(null);
  const [mode, setMode] = useState<"price" | "monthly">("price");
  const [shut, setShut] = useState(false); // closes the panel after a click until the pointer leaves
  const [failed, setFailed] = useState(false);

  const started = useRef(false);
  function load() {
    if (started.current) return;
    started.current = true;
    getVehicles(site).then((v) => setCars(v.filter((c) => c.status !== "SOLD"))).catch(() => setFailed(true));
  }

  const list = cars ?? [];
  const makes = Object.entries(
    list.reduce<Record<string, number>>((m, c) => ((m[c.brand] = (m[c.brand] ?? 0) + 1), m), {}),
  ).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
  // stock couldn't load: still offer the usual makes, just without counts
  const shownMakes: [string, number | null][] = failed ? BRANDS.slice(0, 6).map((b) => [b, null]) : makes;
  const loading = !failed && cars === null;
  const count = (f: (c: Vehicle) => boolean) => list.filter(f).length;
  const close = () => {
    setShut(true);
    (document.activeElement as HTMLElement | null)?.blur(); // so keyboard focus doesn't hold it open
  };
  const n = list.length;

  return (
    <div className={"pn-dd pn-mega-dd" + (shut ? " shut" : "")} onMouseEnter={load} onFocus={load} onMouseLeave={() => setShut(false)}>
      <Link href={site.href("/stock")} className={active ? "on" : ""} aria-current={active ? "page" : undefined} aria-haspopup="true">
        Find a car
      </Link>
      <div className="pn-mega" role="group" aria-label="Find a car">
        <div className="pn-mega-col">
          <p className="pn-mega-k">Popular makes</p>
          <ul className="pn-mega-makes">
            {loading ? (
              ["", "", "", ""].map((_, i) => <li key={i} className="pn-mega-skel" aria-hidden="true" />)
            ) : (
              shownMakes.map(([brand, k]) => (
                <li key={brand}>
                  <Link href={site.href("/stock") + stockQuery({ make: brand })} onClick={close}>
                    {brand} {k !== null && <span>({k})</span>}
                  </Link>
                </li>
              ))
            )}
          </ul>
          <Link className="pn-mega-more" href={site.href("/stock")} onClick={close}>View all makes <span aria-hidden="true">→</span></Link>
        </div>

        <div className="pn-mega-col">
          <p className="pn-mega-k">Shop by shape</p>
          <div className="pn-mega-shapes">
            {TYPES.map((t) => (
              <Link key={t} href={site.href("/stock") + stockQuery({ body: t })} onClick={close}>
                <CartoonCar type={t} />
                <span>{t}</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="pn-mega-col">
          <div className="pn-mega-row">
            <p className="pn-mega-k">Shop by budget</p>
            <div className="pn-mega-switch" role="radiogroup" aria-label="Budget type">
              <button type="button" role="radio" aria-checked={mode === "price"} className={mode === "price" ? "on" : ""} onClick={() => setMode("price")}>Price</button>
              <button type="button" role="radio" aria-checked={mode === "monthly"} className={mode === "monthly" ? "on" : ""} onClick={() => setMode("monthly")}>Monthly</button>
            </div>
          </div>
          <ul className="pn-mega-budget">
            {(mode === "price" ? PRICE : MONTHLY).map((v) => {
              const k = mode === "price" ? count((c) => c.price <= v) : count((c) => c.monthly > 0 && c.monthly <= v);
              const q = mode === "price" ? stockQuery({ priceMax: v }) : stockQuery({ monthlyMax: v });
              return (
                <li key={v}>
                  <Link href={site.href("/stock") + q} onClick={close}>
                    Under {fmt(v)}{mode === "monthly" ? "/mo" : ""}
                    {cars && cars.length > 0 && <span>{k}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
          {mode === "monthly" && <p className="pn-mega-note">Based on our illustrative monthly figures.</p>}
        </div>

        <div className="pn-mega-side">
          <Link className="pn-mega-card main" href={site.href("/stock")} onClick={close}>
            <small>Find your next car</small>
            <strong>{n > 0 ? `Search all ${n} ${n === 1 ? "car" : "cars"}` : "Search all cars"}</strong>
            <span>Hand-picked, inspected and ready to drive away.</span>
            <i>View stock <b aria-hidden="true">→</b></i>
          </Link>
          <Link className="pn-mega-card" href={site.href("/sell-your-car")} onClick={close}>
            <small>Have a car to sell?</small>
            <strong>Sell your car</strong>
          </Link>
          <Link className="pn-mega-card" href={site.href("/source-a-car")} onClick={close}>
            <small>Can’t find it?</small>
            <strong>Source a car</strong>
          </Link>
        </div>
      </div>
    </div>
  );
}
