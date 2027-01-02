"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import ComingSoon from "@/shared/components/ComingSoon";
import FinanceCalc from "@/shared/components/FinanceCalc";
import { useRouter } from "next/navigation";
import Star from "@/shared/components/Star";
import { Visit, Welcome } from "./HomeExtras";
import AutocareTeaser from "./autocare/Teaser";
import BrandStrip from "./BrandStrip";
import Carousel from "./Carousel";
import InstagramGrid from "./InstagramGrid";
import ReviewRow from "./ReviewRow";
import type { InstaPost, Review } from "@/shared/lib/api";
import BodyTypes from "@/shared/pages/BodyTypes";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { fmt, fmtMiles, isJustArrived, priceCut, stockQuery, type Filters, type Vehicle } from "@/shared/lib/cars";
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
// With no reviews yet, only the buttons show.
function Reviews({ reviews }: { reviews: Review[] }) {
  const site = useSite();
  const { phone: PHONE, tel: TEL } = useSettings();
  return (
    <section className="ph-section" id="contact" aria-label={reviews.length ? undefined : "Get in touch"}>
      <div className="wrap">
        <ReviewRow title="Our customers" reviews={reviews} />
        <div className="ph-contact">
          <a className="ph-solid" href={TEL}>Call {PHONE}</a>
          <Link className="ph-outline" href={site.href("/stock")}>Browse all stock</Link>
        </div>
      </div>
    </section>
  );
}

/* ---------- home ---------- */
export default function AceHome({ vehicles, sold = [], groupPhoto, instagram = [], reviews = [] }: { vehicles: Vehicle[]; sold?: Vehicle[]; groupPhoto: string | null; instagram?: InstaPost[]; reviews?: Review[] }) {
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
      <Reviews reviews={reviews} />
      <InstagramGrid posts={instagram} />
      <Visit />
    </div>
  );
}
