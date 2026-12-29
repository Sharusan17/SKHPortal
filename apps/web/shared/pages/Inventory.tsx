"use client";

import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import CarCard from "@/shared/components/CarCard";
import Star from "@/shared/components/Star";
import {
  BODY_TYPES,
  FUELS,
  GEARBOXES,
  PRICE_BANDS,
  YEAR_OPTIONS,
  MILEAGE_OPTIONS,
  yearRange,
  mileageRange,
  SORT_OPTIONS,
  EMPTY_FILTERS,
  filterVehicles,
  sortVehicles,
  countActiveFilters,
  fmt,
  type Filters,
  type SortKey,
  type Vehicle,
  type PriceBand,
} from "@/shared/lib/cars";

const PER_PAGE = 12;

// A collapsible filter group in the sidebar.
function Group({ title, open = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="sf-group" open={open}>
      <summary>
        <span>{title}</span>
        <i aria-hidden="true" />
      </summary>
      <div className="sf-body">{children}</div>
    </details>
  );
}

// Two boxes, From and To, for a range such as year or mileage (0 = any). A To below the From is
// greyed out, and picking a From above the current To clears the To.
function FromTo({ label, options, from, to, onChange }: {
  label: string;
  options: { value: number; label: string }[];
  from: number;
  to: number;
  onChange: (from: number, to: number) => void;
}) {
  return (
    <div className="sf-range">
      <label>
        <span>From</span>
        <select className="sr-input" value={from} aria-label={`${label} from`}
          onChange={(e) => { const a = Number(e.target.value); onChange(a, to && a && a > to ? 0 : to); }}>
          <option value={0}>Any</option>
          {options.map((o) => <option key={o.value} value={o.value} disabled={!!to && o.value > to}>{o.label}</option>)}
        </select>
      </label>
      <label>
        <span>To</span>
        <select className="sr-input" value={to} aria-label={`${label} to`}
          onChange={(e) => onChange(from, Number(e.target.value))}>
          <option value={0}>Any</option>
          {options.map((o) => <option key={o.value} value={o.value} disabled={!!from && o.value < from}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}

export default function Inventory({
  vehicles,
  initial,
  initialShowSold = true,
}: {
  vehicles: Vehicle[];
  initial: Filters;
  initialShowSold?: boolean;
}) {
  const site = useSite();
  const info = useSettings();
  const [filters, setFilters] = useState<Filters>(initial);
  const [sort, setSort] = useState<SortKey>("featured");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showSold, setShowSold] = useState(initialShowSold);
  const [hideReserved, setHideReserved] = useState(false);
  const [page, setPage] = useState(1);

  const soldCount = vehicles.filter((v) => v.status === "SOLD").length;
  const reservedCount = vehicles.filter((v) => v.status === "RESERVED").length;
  // Makes in stock, so a car of any make can be found (not only a fixed list).
  const brands = useMemo(() => Array.from(new Set(vehicles.map((v) => v.brand))).sort(), [vehicles]);
  // Models in stock for the chosen make: the car name without the make, e.g. "M4 Competition".
  const models = useMemo(() => {
    if (!filters.make) return [];
    const inMake = filterVehicles(vehicles, { ...EMPTY_FILTERS, make: filters.make });
    const list = inMake.map((v) => {
      const n = v.name.trim();
      return n.toLowerCase().startsWith(v.brand.toLowerCase() + " ") ? n.slice(v.brand.length + 1).trim() : n;
    });
    if (filters.model) list.push(filters.model);
    return Array.from(new Set(list)).sort((a, b) => a.localeCompare(b));
  }, [vehicles, filters.make, filters.model]);
  const results = useMemo(() => {
    // A sold car has no price, so it can't match a price or monthly search.
    const priced = filters.priceMax < EMPTY_FILTERS.priceMax || filters.monthlyMax > 0;
    const shown = vehicles.filter(
      (v) => ((showSold && !priced) || v.status !== "SOLD") && (!hideReserved || v.status !== "RESERVED")
    );
    const sorted = sortVehicles(filterVehicles(shown, filters), sort);
    // Sold cars always after the ones for sale.
    return [...sorted.filter((v) => v.status !== "SOLD"), ...sorted.filter((v) => v.status === "SOLD")];
  }, [vehicles, filters, sort, showSold, hideReserved]);
  const forSale = results.filter((v) => v.status !== "SOLD").length;
  const activeCount = countActiveFilters(filters);
  const pages = Math.max(1, Math.ceil(results.length / PER_PAGE));
  const shownCars = results.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  // Back to page 1 whenever the search changes.
  useEffect(() => setPage(1), [filters, sort, showSold, hideReserved]);

  const goPage = (p: number) => {
    setPage(p);
    document.getElementById("stock")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const Radios = ({
    name,
    value,
    options,
    onChange,
  }: {
    name: string;
    value: string | number;
    options: { label: string; value: string | number }[];
    onChange: (v: string) => void;
  }) => (
    <div className="sf-opts">
      {options.map((o) => (
        <label key={String(o.value)} className={"sf-opt" + (String(value) === String(o.value) ? " on" : "")}>
          <input
            type="radio"
            name={name}
            checked={String(value) === String(o.value)}
            onChange={() => onChange(String(o.value))}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );

  const any = (label: string, list: string[]) => [{ label, value: "" }, ...list.map((b) => ({ label: b, value: b }))];
  const bands = (b: PriceBand[]) => b.map((x) => ({ label: x.label, value: x.value }));

  // The "find it for me" link carries the current search into the sourcing form.
  const sourceHref = (() => {
    const q = new URLSearchParams();
    if (filters.make) q.set("make", filters.make);
    if (filters.model) q.set("model", filters.model);
    if (filters.priceMax < 999999) q.set("budget", String(filters.priceMax));
    if (filters.fuel) q.set("fuel", filters.fuel);
    if (filters.gearbox) q.set("gearbox", filters.gearbox);
    if (filters.body) q.set("body", filters.body);
    if (filters.yearMin > 0) q.set("year", String(filters.yearMin));
    if (filters.yearMax > 0) q.set("yearTo", String(filters.yearMax));
    if (filters.mileageMin > 0) q.set("mileageFrom", String(filters.mileageMin));
    if (filters.mileageMax > 0) q.set("mileage", String(filters.mileageMax));
    const qs = q.toString();
    return site.href("/source-a-car") + (qs ? "?" + qs : "");
  })();

  return (
    <>
      <div className="sr-crumbs">
        <div className="wrap">
          <Link href={site.href()}>Home</Link>
          <span>/</span>
          <strong>Used cars</strong>
        </div>
      </div>

      <section className="sr-page" id="stock">
        {/* phone and tablet: sort and filter bar that stays under the header while you scroll */}
        <div className="sr-mbar">
          <button className="sr-mbtn" onClick={() => setMobileOpen(true)} aria-label={`Filter${activeCount ? `, ${activeCount} on` : ""}`}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
            Filter{activeCount ? <b>{activeCount}</b> : null}
          </button>
          <label className="sr-mbtn sr-msort">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" /></svg>
            <span className="sr-msort-txt">{SORT_OPTIONS.find((o) => o.key === sort)?.label}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">
              {SORT_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <div className="wrap sr-layout">
          {/* ---- sort + filters ---- */}
          <aside className={"sr-side" + (mobileOpen ? " open" : "")} aria-label="Sort and filter">
            <div className="sr-side-head">
              <h2>Sort and filter</h2>
              <button className="sr-close" onClick={() => setMobileOpen(false)} aria-label="Close filters">×</button>
            </div>

            <div className="sr-card sr-sortcard">
              <label className="sr-sort">
                <span className="sr-label">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  {SORT_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
              </label>
            </div>

            <div className="sr-card">
              <div className="sr-filters-head">
                <span className="sr-label">Filters{activeCount ? ` (${activeCount})` : ""}</span>
                {activeCount > 0 && <button className="sr-clear" onClick={() => setFilters(EMPTY_FILTERS)}>Clear all</button>}
              </div>
              <label className="sr-check">
                <input type="checkbox" checked={showSold} onChange={(e) => setShowSold(e.target.checked)} />
                <span>Show sold cars ({soldCount})</span>
              </label>
              <label className="sr-check">
                <input type="checkbox" checked={hideReserved} onChange={(e) => setHideReserved(e.target.checked)} />
                <span>Hide reserved cars ({reservedCount})</span>
              </label>

              <Group title="Make and model" open={!!filters.make || !!filters.model}>
                <select className="sr-input" value={filters.make} onChange={(e) => set({ make: e.target.value, model: "" })} aria-label="Make">
                  <option value="">Any make</option>
                  {brands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
                <select
                  className="sr-input"
                  value={filters.model}
                  onChange={(e) => set({ model: e.target.value })}
                  disabled={!filters.make}
                  aria-label="Model"
                >
                  <option value="">{filters.make ? "Any model" : "Pick a make first"}</option>
                  {models.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </Group>
              <Group title="Price" open={filters.priceMax < 999999}>
                <Radios name="price" value={filters.priceMax} options={bands(PRICE_BANDS)} onChange={(v) => set({ priceMax: Number(v) })} />
              </Group>
              <Group title="Year" open={filters.yearMin > 0 || filters.yearMax > 0}>
                <FromTo
                  label="Year"
                  options={YEAR_OPTIONS.map((y) => ({ value: y, label: String(y) }))}
                  from={filters.yearMin}
                  to={filters.yearMax}
                  onChange={(a, b) => set({ yearMin: a, yearMax: b })}
                />
              </Group>
              <Group title="Mileage" open={filters.mileageMin > 0 || filters.mileageMax > 0}>
                <FromTo
                  label="Mileage"
                  options={MILEAGE_OPTIONS.map((m) => ({ value: m, label: m.toLocaleString("en-GB") }))}
                  from={filters.mileageMin}
                  to={filters.mileageMax}
                  onChange={(a, b) => set({ mileageMin: a, mileageMax: b })}
                />
              </Group>
              <Group title="Gearbox" open={!!filters.gearbox}>
                <Radios name="gearbox" value={filters.gearbox} options={any("Any gearbox", GEARBOXES)} onChange={(v) => set({ gearbox: v })} />
              </Group>
              <Group title="Fuel type" open={!!filters.fuel}>
                <Radios name="fuel" value={filters.fuel} options={any("Any fuel", FUELS)} onChange={(v) => set({ fuel: v })} />
              </Group>
              <Group title="Body type" open={!!filters.body}>
                <Radios name="body" value={filters.body} options={any("Any body", BODY_TYPES)} onChange={(v) => set({ body: v })} />
              </Group>
            </div>

            <button className="sr-apply" onClick={() => setMobileOpen(false)}>
              Show {results.length} {results.length === 1 ? "car" : "cars"}
            </button>
          </aside>

          {/* ---- results ---- */}
          <div className="sr-results">
            <div className="sr-top">
              <h1 className="sr-title">Used cars for sale{site.brand.town && ` in ${site.brand.town}`}</h1>
              <span className="sr-count">
                showing <strong>{forSale}</strong> {forSale === 1 ? "vehicle" : "vehicles"}
                {showSold && results.length > forSale ? ` · ${results.length - forSale} sold` : ""}
              </span>
            </div>

            {activeCount > 0 && (
              <div className="sr-pills">
                {filters.make && <span className="fpill">{filters.make}<button onClick={() => set({ make: "", model: "" })} aria-label="Remove make">×</button></span>}
                {filters.model && <span className="fpill">{filters.model}<button onClick={() => set({ model: "" })} aria-label="Remove model">×</button></span>}
                {filters.body && <span className="fpill">{filters.body}<button onClick={() => set({ body: "" })} aria-label="Remove body">×</button></span>}
                {filters.fuel && <span className="fpill">{filters.fuel}<button onClick={() => set({ fuel: "" })} aria-label="Remove fuel">×</button></span>}
                {filters.gearbox && <span className="fpill">{filters.gearbox}<button onClick={() => set({ gearbox: "" })} aria-label="Remove gearbox">×</button></span>}
                {filters.priceMax < 999999 && <span className="fpill">{"Up to " + fmt(filters.priceMax)}<button onClick={() => set({ priceMax: 999999 })} aria-label="Remove price">×</button></span>}
                {filters.monthlyMax > 0 && <span className="fpill">{"Up to " + fmt(filters.monthlyMax) + "/mo"}<button onClick={() => set({ monthlyMax: 0 })} aria-label="Remove monthly budget">×</button></span>}
                {(filters.yearMin > 0 || filters.yearMax > 0) && <span className="fpill">{yearRange(filters.yearMin, filters.yearMax)}<button onClick={() => set({ yearMin: 0, yearMax: 0 })} aria-label="Remove year">×</button></span>}
                {(filters.mileageMin > 0 || filters.mileageMax > 0) && <span className="fpill">{mileageRange(filters.mileageMin, filters.mileageMax)}<button onClick={() => set({ mileageMin: 0, mileageMax: 0 })} aria-label="Remove mileage">×</button></span>}
              </div>
            )}

            {results.length > 0 ? (
              <div className="sr-grid">
                {shownCars.map((c) => <CarCard key={c.id} car={c} />)}
              </div>
            ) : (
              <div className="sr-empty">
                <Star variant="cream" size={44} />
                <h3>No cars match that search yet</h3>
                <p>Can’t find what you’re looking for? Let us know what you want and we’ll do the running around for you.</p>
                <div className="sr-empty-cta">
                  <Link className="btn btn-amber" href={sourceHref}>Find it for me</Link>
                  <button className="btn btn-cream" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
                </div>
              </div>
            )}

            {results.length > 0 && (
              <aside className="sr-source">
                <span className="sr-source-ic" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /><path d="M8 11h6M11 8v6" /></svg>
                </span>
                <div>
                  <strong>Can’t find what you’re looking for?</strong>
                  <p>Let us know what you want and we’ll do the running around for you.</p>
                </div>
                <Link className="sr-source-btn" href={sourceHref}>Source a car <span aria-hidden="true">→</span></Link>
              </aside>
            )}

            {pages > 1 && (
              <nav className="sr-pager" aria-label="Pages">
                <button disabled={page === 1} onClick={() => goPage(page - 1)}>‹ Prev</button>
                {Array.from({ length: pages }, (_, n) => n + 1).map((p) => (
                  <button key={p} className={p === page ? "on" : ""} onClick={() => goPage(p)} aria-current={p === page ? "page" : undefined}>{p}</button>
                ))}
                <button disabled={page === pages} onClick={() => goPage(page + 1)}>Next ›</button>
              </nav>
            )}

            <p className="car-disclaimer">*Monthly figures shown on cards are illustrative examples only and not a financial promotion.</p>
          </div>
        </div>
      </section>

      {mobileOpen && <div className="sr-overlay" onClick={() => setMobileOpen(false)} />}
    </>
  );
}
