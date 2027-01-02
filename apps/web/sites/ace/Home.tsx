"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import ComingSoon from "@/shared/components/ComingSoon";
import FinanceCalc from "@/shared/components/FinanceCalc";
import { useRouter } from "next/navigation";
import Star from "@/shared/components/Star";
import { Visit, Welcome } from "./HomeExtras";
import AutocareTeaser from "./autocare/Teaser";
import BrandStrip from "./BrandStrip";
import InstagramGrid from "./InstagramGrid";
import type { InstaPost } from "@/shared/lib/api";
import BodyTypes from "@/shared/pages/BodyTypes";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { fmt, fmtMiles, isJustArrived, priceCut, stockQuery, type Filters, type Vehicle } from "@/shared/lib/cars";
import type { Review } from "@/shared/lib/settings";
import { photoProps } from "@/shared/lib/photo";
import { bestPack, highlights } from "@/shared/lib/features";
import "@/shared/components/sold.css";


// The Land Rover Defender behind the headline. It stays the same whatever is in stock.
const HERO = "https://images.unsplash.com/photo-1785845030054-e14928fd7e99?auto=format&fit=crop&w=1600&q=80";

/** ACE's name as it's drawn in the logo, without the line and "Prestige Motors" under it. White, for dark grounds. */
const AceWord = ({ alt = "" }: { alt?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className="ph-ace" src="/logos/ace-word.webp" alt={alt} width={343} height={96} decoding="async" />
);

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

  return (
    <section className="ph-hero" data-enter>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="ph-hero-img" {...photoProps(HERO, "100vw", [800, 1200, 1600, 2000])} alt="Land Rover Defender" fetchPriority="high" />
      <div className="ph-hero-shade" aria-hidden="true" />
      <div className="wrap ph-hero-copy">
        <p className="ph-kicker"><AceWord alt="ACE" /> Prestige Motors · Ilford</p>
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
          <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!make}>
            <option value="">{make ? "Any model" : "Choose a make first"}</option>
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <button className="ph-go" type="submit">View stock</button>
      </form>
    </section>
  );
}

/* ---------- spotlight cards ---------- */
function SpotlightCard({ car }: { car: Vehicle }) {
  const site = useSite();
  const img = photoOf(car);
  const pack = bestPack(car);
  const sold = car.status === "SOLD"; // then a SOLD banner and no price
  return (
    <Link className="ph-card" href={site.href(`/stock/${car.slug}`)}>
      <div className="ph-card-photo">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img {...photoProps(img, "(max-width: 620px) 78vw, (max-width: 1000px) 46vw, (max-width: 1279px) 32vw, 25vw", [480, 640, 800, 1200])} alt={car.images[0]?.alt ?? car.name} loading="lazy" decoding="async" />
        ) : (
          <ComingSoon car={car} />
        )}
        {sold && <span className="sold-banner">Sold</span>}
        {car.status === "RESERVED" && <span className="ph-badge">Reserved</span>}
        {car.slug.startsWith("example-") && car.status === "AVAILABLE" && <span className="ph-badge">Example</span>}
        {car.status === "AVAILABLE" && priceCut(car) && <span className="ph-badge cut">Price reduced</span>}
        {car.status === "AVAILABLE" && !priceCut(car) && isJustArrived(car) && <span className="ph-badge new">Just arrived</span>}
        {pack && <span className="ph-pack">{pack}</span>}
        <span className="ph-card-cta" aria-hidden="true">View car <span>→</span></span>
      </div>
      <div className="ph-strip">{highlights(car)}</div>
      <div className="ph-card-body">
        <h3 className="ph-card-name">{car.name}</h3>
        <p className="ph-card-sub">{car.year} · {car.body}</p>
        <ul className="ph-specs">
          <li>{car.year}</li>
          <li>{fmtMiles(car.mileage)}</li>
          <li>{car.fuel}</li>
          <li>{car.gearbox}</li>
        </ul>
        <span className="ph-divider" aria-hidden="true"><AceWord /></span>
        <div className="ph-card-foot">
          <strong className="ph-price">{priceCut(car) && <s className="ph-was">{fmt(priceCut(car)!)}</s>}{sold ? "Sold" : fmt(car.price)}</strong>
          {!sold && car.monthly > 0 ? (
            <span className="ph-monthly"><strong>{fmt(car.monthly)}</strong><em>/ month*</em></span>
          ) : (
            <span className="ph-view">View car →</span>
          )}
        </div>
      </div>
    </Link>
  );
}

// Sideways rolling row of cards (cars, reviews): moves on by one card every few seconds, pauses while hovered,
// focused or touched, and stays still for people who ask for reduced motion. Swipe, arrows or dots move it by hand.
// With roll={false} it only moves by hand.
type Slide = { key: string; node: ReactNode };
function Carousel({ slides, label, noun, roll = true }: { slides: Slide[]; label: string; noun: string; roll?: boolean }) {
  const count = slides.length;
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [stops, setStops] = useState(count);   // one dot per position the row can stop at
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
      const n = s ? Math.max(1, count - Math.round((t.clientWidth + 1) / s) + 1) : count;
      setStops(n);
      setActive(end ? n - 1 : s ? Math.round(t.scrollLeft / s) : 0);
      setAtEnd(end);
    };
    onScroll();
    t.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    if (!roll || window.matchMedia("(prefers-reduced-motion: reduce)").matches || count < 2) {
      return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
    }
    const timer = window.setInterval(() => {
      if (paused.current || document.hidden || Date.now() < resumeAt.current) return;
      const r = t.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;                      // only roll while on screen
      go(1);
    }, 3800);
    return () => { t.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); window.clearInterval(timer); };
  }, [count, go, roll]);

  const fits = atEnd && active === 0; // every card already visible: no controls needed
  return (
    <div
      className="ph-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={label}
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
      onFocus={() => { paused.current = true; }}
      onBlur={() => { paused.current = false; }}
      onPointerDown={hold}
      onTouchStart={hold}
    >
      <div className="ph-car-track" ref={track}>
        {slides.map((s, i) => (
          <div className="ph-car-slide" key={s.key} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}>
            {s.node}
          </div>
        ))}
      </div>
      {!fits && (
        <div className="ph-car-ctrl">
          <button className="ph-car-arrow" onClick={() => { hold(); go(-1); }} aria-label={`Previous ${noun}`}>‹</button>
          <div className="ph-car-dots">
            {slides.slice(0, stops).map((s, i) => (
              <button key={s.key} className={i === active ? "on" : ""} onClick={() => { hold(); goTo(i); }} aria-label={`Go to position ${i + 1} of ${stops}`} aria-current={i === active} />
            ))}
          </div>
          <button className="ph-car-arrow" onClick={() => { hold(); go(1); }} aria-label={`Next ${noun}`}>›</button>
        </div>
      )}
    </div>
  );
}

const CarCarousel = ({ cars, ...rest }: { cars: Vehicle[]; label: string; roll?: boolean }) => (
  <Carousel noun="car" slides={cars.map((c) => ({ key: c.id, node: <SpotlightCard car={c} /> }))} {...rest} />
);

function Spotlight({ cars }: { cars: Vehicle[] }) {
  const site = useSite();
  const { phone: PHONE, tel: TEL } = useSettings();
  return (
    <section className="ph-section" id="stock">
      <div className="wrap">
        <div className="ph-head">
          <h2 className="ph-h2">In the spotlight</h2>
          <Link className="ph-outline" href={site.href("/stock")}>All stock</Link>
        </div>
        {cars.length === 0 && (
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
            <CarCarousel cars={cars} label="Cars in the spotlight" />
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

/* ---------- recently sold: its own row under the spotlight, there only once something has sold ---------- */
function RecentlySold({ cars }: { cars: Vehicle[] }) {
  if (!cars.length) return null;
  return (
    <section className="ph-section ph-sold" id="sold">
      <div className="wrap">
        <div className="ph-head">
          <h2 className="ph-h2">Recently sold</h2>
        </div>
      </div>
      <div className="ph-car-wide">
        <CarCarousel cars={cars} label="Recently sold cars" roll={false} />
      </div>
    </section>
  );
}

/* ---------- stats: number tiles alternating with pictures ---------- */
// They stay the same whatever is in stock: a grey BMW M4, a dark green Audi RS6 and a black Porsche Macan.
const STAT_PICS = ["1617531653635-4b0e357c091b", "1743264533237-1705eeda29e1", "1661914132349-095cd34f37aa"]
  .map((id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=80`);

function Stats({ vehicles }: { vehicles: Vehicle[] }) {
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...photoProps(STAT_PICS[i], "(max-width: 720px) 100vw, 50vw", [400, 800, 1200, 1600])} alt="" loading="lazy" decoding="async" />
          </div>
        </div>
      ))}
    </section>
  );
}

/* ---------- brand band ---------- */
function Band() {
  const site = useSite();
  const { phone: PHONE, tel: TEL } = useSettings();
  return (
    <section className="ph-band" id="services">
      <div className="wrap ph-band-inner">
        <h2 className="ph-band-title">More than a car lot</h2>
        <p>
          Every car is inspected, road-tested and professionally detailed before it reaches you, with straight
          answers throughout.
        </p>
        <div className="ph-band-actions">
          <Link className="ph-outline light" href={site.href("/stock")}>Browse stock</Link>
          <a className="ph-outline light" href={TEL}>Call us</a>
        </div>
      </div>
    </section>
  );
}

/* ---------- budget calculator + part exchange ---------- */
function FinanceAndPx() {
  const site = useSite();
  return (
    <section className="ph-section" id="finance">
      <div className="wrap ph-two">
        <div className="ph-panel">
          <h2 className="ph-h3">Work out a monthly budget</h2>
          <p className="ph-muted">Put in a price, your deposit and your own interest rate to see roughly what you&rsquo;d pay each month.</p>
          <FinanceCalc theme="dark" />
        </div>
        <div className="ph-panel" id="partex">
          <h2 className="ph-h3">Sell your car</h2>
          <p className="ph-muted">
            Sell your car to us, or part exchange it against anything in our showroom. A fair, no-obligation
            valuation; we handle the paperwork and settle any outstanding finance.
          </p>
          <div className="ph-steps">
            <div><span>01</span>Tell us the reg and mileage</div>
            <div><span>02</span>We give you a valuation</div>
            <div><span>03</span>Drive away in your next car</div>
          </div>
          <Link className="ph-solid" href={site.href("/sell-your-car")}>Value my car</Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- reviews ---------- */
// A long review is cut to five lines until it is opened, so it can't make the whole row tall.
function ReviewCard({ name, stars, text }: Review) {
  const long = text.length > 200;
  const [open, setOpen] = useState(false);
  return (
    <figure className="ph-review">
      <span className="ph-stars" role="img" aria-label={`${stars} out of 5 stars`}>{"★".repeat(stars)}<span>{"★".repeat(5 - stars)}</span></span>
      <blockquote className={long && !open ? "cut" : undefined}>{text}</blockquote>
      {long && <button type="button" className="ph-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Read less" : "Read more"}</button>}
      <figcaption>{name}</figcaption>
    </figure>
  );
}

// Real customers' reviews, added on the dealer kit's Website page. With none yet, only the buttons show.
function Reviews() {
  const site = useSite();
  const { phone: PHONE, tel: TEL, reviews } = useSettings();
  return (
    <section className="ph-section" id="contact" aria-label={reviews.length ? undefined : "Get in touch"}>
      <div className="wrap">
        {reviews.length > 0 && (
          <div className="ph-reviews">
            <h2 className="ph-h2 center">Our customers</h2>
            <Carousel label="Customer reviews" noun="review" roll={false} slides={reviews.map((r, i) => ({
              key: String(i),
              node: <ReviewCard {...r} />,
            }))} />
          </div>
        )}
        <div className="ph-contact">
          <a className="ph-solid" href={TEL}>Call {PHONE}</a>
          <Link className="ph-outline" href={site.href("/stock")}>Browse all stock</Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- home ---------- */
export default function AceHome({ vehicles, sold = [], groupPhoto, instagram = [] }: { vehicles: Vehicle[]; sold?: Vehicle[]; groupPhoto: string | null; instagram?: InstaPost[] }) {
  const site = useSite();
  const { autocare } = useSettings();
  const router = useRouter();
  // Only cars for sale, featured ones first. Sold ones have their own row underneath.
  const spotlight = useMemo(() => {
    const f = vehicles.filter((v) => v.featured);
    const rest = vehicles.filter((v) => !v.featured);
    return [...f, ...rest].slice(0, 10);
  }, [vehicles]);
  const gone = useMemo(() => [...sold].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10), [sold]);
  const goToStock = (f: Partial<Filters>) => router.push(site.href("/stock") + stockQuery(f));

  return (
    <div className="phome">
      <Hero vehicles={vehicles} onSearch={goToStock} />
      <BrandStrip />
      <Welcome groupPhoto={groupPhoto} vehicles={spotlight.slice(0, 6)} />
      <Spotlight cars={spotlight} />
      <RecentlySold cars={gone} />
      <BodyTypes vehicles={vehicles} />
      <Stats vehicles={vehicles} />
      {/* Autocare carries straight on from the band, so the two share one background */}
      {autocare ? <div className="ac-flow"><Band /><AutocareTeaser /></div> : <Band />}
      <FinanceAndPx />
      <Reviews />
      <InstagramGrid posts={instagram} />
      <Visit />
    </div>
  );
}
