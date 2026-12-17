"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Star from "@/components/Star";
import { Visit, Welcome } from "./HomeExtras";
import BrandStrip from "./BrandStrip";
import InstagramGrid from "./InstagramGrid";
import { fmt, fmtMiles, stockQuery, type Filters, type Vehicle } from "@/lib/cars";

const PHONE = "07398 984736";
const TEL = "tel:07398984736";

const photoOf = (v?: Vehicle) => v?.images[0]?.url;

/* ---------- hero: full-bleed picture, search bar across the bottom ---------- */
function Hero({ vehicles, onSearch }: { vehicles: Vehicle[]; onSearch: (f: Partial<Filters>) => void }) {
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const makes = useMemo(() => Array.from(new Set(vehicles.map((v) => v.brand))).sort(), [vehicles]);
  const models = useMemo(
    () => Array.from(new Set(vehicles.filter((v) => !make || v.brand === make).map((v) => v.name))).sort(),
    [vehicles, make]
  );
  const lead = vehicles.find((v) => v.featured && photoOf(v)) ?? vehicles.find((v) => photoOf(v));
  const bg = photoOf(lead);

  return (
    <section className="ph-hero" data-enter>
      {bg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ph-hero-img" src={bg} alt={lead?.name ?? ""} />
      ) : (
        <div className="ph-hero-beams" aria-hidden="true" />
      )}
      <div className="ph-hero-shade" aria-hidden="true" />
      <div className="wrap ph-hero-copy">
        <p className="ph-kicker"><span className="ph-slash" aria-hidden="true">///</span> ACE Prestige Motors · Ilford</p>
        <h1 className="ph-title">Prestige cars,<br />prepared properly.</h1>
        <p className="ph-sub">
          Hand-picked used cars, 120-point inspected and detailed before you collect. Reserve any car online for
          £99, fully refundable.
        </p>
      </div>
      <form
        className="wrap ph-search"
        onSubmit={(e) => { e.preventDefault(); onSearch({ make, model }); }}
        aria-label="Search our stock"
      >
        <label className="ph-field">
          <span className="sr-only">Make</span>
          <select value={make} onChange={(e) => { setMake(e.target.value); setModel(""); }}>
            <option value="">Choose make</option>
            {makes.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="ph-field">
          <span className="sr-only">Model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">Choose model</option>
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <button className="ph-go" type="submit">View stock</button>
      </form>
    </section>
  );
}

/* ---------- makes in stock ---------- */
function Makes({ vehicles, onPick }: { vehicles: Vehicle[]; onPick: (b: string) => void }) {
  const makes = useMemo(() => {
    const c: Record<string, number> = {};
    vehicles.forEach((v) => { c[v.brand] = (c[v.brand] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [vehicles]);
  if (!makes.length) return null;
  return (
    <section className="ph-section ph-makes">
      <div className="wrap">
        <h2 className="ph-h2">Shop by make</h2>
        <div className="ph-make-grid">
          {makes.map(([m, n]) => (
            <button key={m} className="ph-make" onClick={() => onPick(m)}>
              <span className="ph-make-name">{m}</span>
              <span className="ph-make-count">{n} in stock</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- spotlight cards ---------- */
function SpotlightCard({ car }: { car: Vehicle }) {
  const img = photoOf(car);
  return (
    <Link className="ph-card" href={`/prestige/stock/${car.slug}`}>
      <div className="ph-card-photo">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={car.images[0]?.alt ?? car.name} loading="lazy" />
        ) : (
          <div className="ph-card-blank"><Star variant="silver" size={54} /></div>
        )}
        {car.status === "RESERVED" && <span className="ph-badge">Reserved</span>}
        {car.slug.startsWith("example-") && car.status !== "RESERVED" && <span className="ph-badge">Example</span>}
      </div>
      <div className="ph-card-body">
        <h3 className="ph-card-name">{car.name}</h3>
        <p className="ph-card-sub">{car.year} · {car.body}</p>
        <ul className="ph-specs">
          <li>{car.year}</li>
          <li>{fmtMiles(car.mileage)}</li>
          <li>{car.fuel}</li>
          <li>{car.gearbox}</li>
        </ul>
        <span className="ph-divider" aria-hidden="true">///</span>
        <div className="ph-card-foot">
          <strong className="ph-price">{fmt(car.price)}</strong>
          {car.monthly > 0 ? (
            <span className="ph-monthly"><strong>{fmt(car.monthly)}</strong><em>/ month*</em></span>
          ) : (
            <span className="ph-view">View car →</span>
          )}
        </div>
      </div>
    </Link>
  );
}

function Spotlight({ cars }: { cars: Vehicle[] }) {
  return (
    <section className="ph-section" id="stock">
      <div className="wrap">
        <div className="ph-head">
          <h2 className="ph-h2">In the spotlight</h2>
          <Link className="ph-outline" href="/prestige/stock">All stock</Link>
        </div>
        {cars.length ? (
          <>
            <div className="ph-card-grid">
              {cars.map((c) => <SpotlightCard key={c.id} car={c} />)}
            </div>
            {cars.some((c) => c.monthly > 0) && (
              <p className="ph-fine">*Monthly figures are illustrative examples only and not a financial promotion.</p>
            )}
          </>
        ) : (
          <div className="ph-empty">
            <Star variant="silver" size={48} />
            <h3>New stock arriving soon</h3>
            <p>Tell us what you&rsquo;re after and we&rsquo;ll find it for you.</p>
            <a className="ph-solid" href={TEL}>Call {PHONE}</a>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- stats: number tiles alternating with pictures ---------- */
function Stats({ vehicles }: { vehicles: Vehicle[] }) {
  const pics = vehicles.map(photoOf).filter(Boolean) as string[];
  const tiles: [string, string][] = [
    [String(vehicles.length), vehicles.length === 1 ? "car in stock now" : "cars in stock now"],
    ["120", "point inspection on every car"],
    ["£99", "fully refundable reservation"],
  ];
  return (
    <section className="ph-stats" aria-label="ACE Prestige Motors in numbers">
      {tiles.map(([n, l], i) => (
        <div key={i} className={"ph-stat-row" + (i % 2 ? " flip" : "")}>
          <div className="ph-stat">
            <span className={"ph-stat-n" + (i === 1 ? " outline" : "")}>{n}</span>
            <span className="ph-stat-l">{l}</span>
          </div>
          <div className="ph-stat-pic">
            {pics[i + 1] ?? pics[i] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pics[i + 1] ?? pics[i]} alt="" loading="lazy" />
            ) : (
              <div className="ph-stat-mark"><Star variant="silver" size={90} /></div>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

/* ---------- brand band ---------- */
function Band() {
  return (
    <section className="ph-band" id="services">
      <div className="wrap ph-band-inner">
        <h2 className="ph-band-title">More than a car lot</h2>
        <p>
          Every car is checked by SKH Mechanic and detailed by SKH Detailing before it reaches you, with a 14-day
          money-back guarantee and straight answers throughout.
        </p>
        <div className="ph-band-actions">
          <Link className="ph-outline light" href="/prestige/stock">Browse stock</Link>
          <a className="ph-outline light" href={TEL}>Call us</a>
        </div>
      </div>
    </section>
  );
}

/* ---------- finance example + part exchange ---------- */
function FinanceAndPx() {
  const rows: [string, string][] = [
    ["Cash price", "£13,250"],
    ["Deposit", "£1,500"],
    ["Amount of credit", "£11,750"],
    ["Agreement term", "60 months"],
    ["Representative APR", "9.9% APR"],
    ["Monthly payment", "£249"],
    ["Total amount payable", "£16,440"],
  ];
  return (
    <section className="ph-section" id="finance">
      <div className="wrap ph-two">
        <div className="ph-panel">
          <h2 className="ph-h3">Finance, made flexible</h2>
          <p className="ph-muted">How a typical agreement is laid out. Example figures only.</p>
          <div className="ph-fin">
            {rows.map(([k, v]) => (
              <div key={k} className={"ph-fin-row" + (k === "Monthly payment" ? " hi" : "")}>
                <span>{k}</span><strong>{v}</strong>
              </div>
            ))}
          </div>
          <p className="ph-fine">
            Illustrative example only, not a financial promotion. SKH is not yet FCA-authorised; no live finance is
            offered until authorisation is in place.
          </p>
        </div>
        <div className="ph-panel" id="partex">
          <h2 className="ph-h3">Valuation</h2>
          <p className="ph-muted">
            Sell your car to us, or part exchange it against anything in our showroom. A fair, no-obligation
            valuation; we handle the paperwork and settle any outstanding finance.
          </p>
          <div className="ph-steps">
            <div><span>01</span>Tell us the reg and mileage</div>
            <div><span>02</span>We give you a valuation</div>
            <div><span>03</span>Drive away in your next car</div>
          </div>
          <Link className="ph-solid" href="/prestige/valuation">Get a valuation</Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- reviews ---------- */
function Reviews() {
  // Placeholder quotes carried over from the previous page: replace with real reviews.
  const quotes: [string, string, string][] = [
    ["Spotless on collection", "Car was clearly valeted properly and the finance side was painless.", "Danielle R."],
    ["Exactly what I wanted", "Found me the Golf I was after and sorted the part-ex the same day.", "Marcus T."],
    ["No pressure", "Genuinely the easiest car purchase I've made. Straight answers throughout.", "Priya S."],
  ];
  return (
    <section className="ph-section" id="contact">
      <div className="wrap">
        <h2 className="ph-h2 center">Our customers</h2>
        <div className="ph-reviews">
          {quotes.map(([t, q, a]) => (
            <figure key={a} className="ph-review">
              <span className="ph-stars" aria-label="5 out of 5">★★★★★</span>
              <h3>{t}</h3>
              <span className="ph-rule" />
              <blockquote>{q}</blockquote>
              <figcaption>{a}</figcaption>
            </figure>
          ))}
        </div>
        <div className="ph-contact">
          <a className="ph-solid" href={TEL}>Call {PHONE}</a>
          <Link className="ph-outline" href="/prestige/stock">Browse all stock</Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- home ---------- */
export default function PrestigeHome({ vehicles, groupPhoto }: { vehicles: Vehicle[]; groupPhoto: string | null }) {
  const router = useRouter();
  const spotlight = useMemo(() => {
    const f = vehicles.filter((v) => v.featured);
    const rest = vehicles.filter((v) => !v.featured);
    return [...f, ...rest].slice(0, 6);
  }, [vehicles]);
  const goToStock = (f: Partial<Filters>) => router.push("/prestige/stock" + stockQuery(f));

  return (
    <div className="phome">
      <Hero vehicles={vehicles} onSearch={goToStock} />
      <BrandStrip />
      <Welcome groupPhoto={groupPhoto} vehicles={spotlight} />
      <Makes vehicles={vehicles} onPick={(b) => goToStock({ make: b })} />
      <Spotlight cars={spotlight} />
      <Stats vehicles={vehicles} />
      <Band />
      <FinanceAndPx />
      <Reviews />
      <InstagramGrid vehicles={vehicles.filter((v) => v.status !== "SOLD")} />
      <Visit />
    </div>
  );
}
