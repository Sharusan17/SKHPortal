"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Star from "@/components/Star";
import { Visit, Welcome } from "./HomeExtras";
import BrandStrip from "./BrandStrip";
import InstagramGrid, { type InstaPost } from "./InstagramGrid";
import BodyTypes from "./BodyTypes";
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
        <span className="ph-card-cta" aria-hidden="true">View car <span>→</span></span>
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

// Sideways rolling row of car cards: moves on by one card every few seconds, pauses while hovered,
// focused or touched, and stays still for people who ask for reduced motion. Swipe, arrows or dots move it by hand.
function SpotlightCarousel({ cars }: { cars: Vehicle[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [stops, setStops] = useState(cars.length);   // one dot per position the row can stop at
  const paused = useRef(false);
  const resumeAt = useRef(0);

  const step = () => {
    const t = track.current;
    const card = t?.firstElementChild as HTMLElement | null;
    return card && t ? card.offsetWidth + parseFloat(getComputedStyle(t).columnGap || "0") : 0;
  };
  const go = useCallback((dir: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
    const s = step();
    const last = s ? Math.max(0, Math.ceil((t.scrollWidth - t.clientWidth) / s - 0.05)) : 0;
    const now = s ? Math.round(t.scrollLeft / s) : 0;
    let next = now + dir;
    if (dir === 1 && end) next = 0;                     // back to the start
    else if (dir === -1 && t.scrollLeft <= 4) next = last;
    next = Math.min(Math.max(next, 0), last);
    setActive(next);
    t.scrollTo({ left: next * s, behavior: "smooth" });
  }, []);
  const goTo = (i: number) => { setActive(i); track.current?.scrollTo({ left: i * step(), behavior: "smooth" }); };
  const hold = () => { resumeAt.current = Date.now() + 6000; };

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const onScroll = () => {
      const s = step();
      const end = t.scrollLeft + t.clientWidth >= t.scrollWidth - 4;
      const n = s ? Math.max(1, cars.length - Math.round((t.clientWidth + 1) / s) + 1) : cars.length;
      setStops(n);
      setActive(end ? n - 1 : s ? Math.round(t.scrollLeft / s) : 0);
      setAtEnd(end);
    };
    onScroll();
    t.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || cars.length < 2) {
      return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
    }
    const timer = window.setInterval(() => {
      if (paused.current || document.hidden || Date.now() < resumeAt.current) return;
      const r = t.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;                      // only roll while on screen
      go(1);
    }, 3800);
    return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); window.clearInterval(timer); };
  }, [cars.length, go]);

  const fits = atEnd && active === 0; // every card already visible: no controls needed
  return (
    <div
      className="ph-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="Cars in the spotlight"
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
      onFocus={() => { paused.current = true; }}
      onBlur={() => { paused.current = false; }}
      onPointerDown={hold}
      onTouchStart={hold}
    >
      <div className="ph-car-track" ref={track}>
        {cars.map((c, i) => (
          <div className="ph-car-slide" key={c.id} aria-roledescription="slide" aria-label={`${i + 1} of ${cars.length}`}>
            <SpotlightCard car={c} />
          </div>
        ))}
      </div>
      {!fits && (
        <div className="ph-car-ctrl">
          <button className="ph-car-arrow" onClick={() => { hold(); go(-1); }} aria-label="Previous car">‹</button>
          <div className="ph-car-dots">
            {cars.slice(0, stops).map((c, i) => (
              <button key={c.id} className={i === active ? "on" : ""} onClick={() => { hold(); goTo(i); }} aria-label={`Go to position ${i + 1} of ${stops}`} aria-current={i === active} />
            ))}
          </div>
          <button className="ph-car-arrow" onClick={() => { hold(); go(1); }} aria-label="Next car">›</button>
        </div>
      )}
    </div>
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
        {!cars.length && (
          <div className="ph-empty">
            <Star variant="silver" size={48} />
            <h3>New stock arriving soon</h3>
            <p>Tell us what you&rsquo;re after and we&rsquo;ll find it for you.</p>
            <a className="ph-solid" href={TEL}>Call {PHONE}</a>
          </div>
        )}
      </div>
      {cars.length > 0 && (
        <>
          {/* the row runs the full width of the screen, past the page margin */}
          <div className="ph-car-wide">
            <SpotlightCarousel cars={cars} />
          </div>
          {cars.some((c) => c.monthly > 0) && (
            <div className="wrap">
              <p className="ph-fine">*Monthly figures are illustrative examples only and not a financial promotion.</p>
            </div>
          )}
        </>
      )}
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
export default function PrestigeHome({ vehicles, groupPhoto, instagram = [] }: { vehicles: Vehicle[]; groupPhoto: string | null; instagram?: InstaPost[] }) {
  const router = useRouter();
  const spotlight = useMemo(() => {
    const f = vehicles.filter((v) => v.featured);
    const rest = vehicles.filter((v) => !v.featured);
    return [...f, ...rest].slice(0, 10);
  }, [vehicles]);
  const goToStock = (f: Partial<Filters>) => router.push("/prestige/stock" + stockQuery(f));

  return (
    <div className="phome">
      <Hero vehicles={vehicles} onSearch={goToStock} />
      <BrandStrip />
      <Welcome groupPhoto={groupPhoto} vehicles={spotlight.slice(0, 6)} />
      <Makes vehicles={vehicles} onPick={(b) => goToStock({ make: b })} />
      <Spotlight cars={spotlight} />
      <BodyTypes vehicles={vehicles} />
      <Stats vehicles={vehicles} />
      <Band />
      <FinanceAndPx />
      <Reviews />
      <InstagramGrid vehicles={vehicles.filter((v) => v.status !== "SOLD")} posts={instagram} />
      <Visit />
    </div>
  );
}
