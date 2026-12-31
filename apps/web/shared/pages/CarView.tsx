"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import FinanceCalc from "@/shared/components/FinanceCalc";
import SentPanel from "@/shared/components/SentPanel";
import CarCard from "@/shared/components/CarCard";
import ComingSoon from "@/shared/components/ComingSoon";
import "@/shared/components/sold.css";
import { fmt, fmtMiles, isExample, isJustArrived, priceCut, stockQuery, type Vehicle } from "@/shared/lib/cars";
import { photoProps, sized } from "@/shared/lib/photo";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { waLink } from "@/shared/lib/settings";
import { WaIcon } from "@/shared/components/CarFooter";
import { createReservation, createEnquiry, recordView } from "@/shared/lib/api";
import ShareCar from "@/shared/components/ShareCar";
import { featureGroups } from "@/shared/lib/features";
import RegPlate from "@/shared/components/RegPlate";
import { Check, PackageCheck } from "lucide-react";

type Stage = "view" | "reserving" | "reserved" | "enquiring" | "enquired";

// SKH's own divisions are named on SKH's cars only: the two websites never mention each other.
const PREPARED = {
  skh: ["120-point mechanical inspection, road-tested by SKH Mechanic", "Showroom-grade valet & detail by SKH Detailing"],
  ace: ["120-point mechanical inspection and road test", "Showroom-grade valet & detail"],
};
const INCLUDED = [
  "14-day money-back guarantee",
  "HPI-clear history, finance-ready paperwork",
  "£99 fully-refundable online reservation",
  "Nationwide delivery available",
];

const TRUST = [
  "Best-price guarantee on every car",
  "Passed our 120-point inspection",
  "Road-tested by in-house specialists",
  "Recent MOT & service where required",
];

export default function CarView({ car, related }: { car: Vehicle; related: Vehicle[] }) {
  const site = useSite();
  const info = useSettings();
  const waWithText = (t: string) => waLink(info, t);
  const [stage, setStage] = useState<Stage>("view");
  const [active, setActive] = useState(0);
  const [more, setMore] = useState(false);
  const [ref, setRef] = useState("");
  const [form, setForm] = useState({ name: "", email: "", phone: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => recordView(site, car.slug), [site, car.slug]);
  // phone bar: shown once the price box has scrolled out of view
  const [boxGone, setBoxGone] = useState(false);
  useEffect(() => {
    const box = document.getElementById("cv-box");
    if (!box || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setBoxGone(!e.isIntersecting), { rootMargin: "-70px 0px 0px 0px" });
    io.observe(box);
    return () => io.disconnect();
  }, []);

  const sold = car.status === "SOLD";
  const example = isExample(car);
  const available = car.status === "AVAILABLE" && !example;
  const images = car.images;
  const share = {
    title: `${car.year} ${car.name} | ${site.brand.name}`,
    text: `Take a look at this ${example ? car.name : `${car.year} ${car.name}${sold ? "" : `, ${fmt(car.price)}`}`} at ${site.brand.name}`,
  };
  const hasImages = images.length > 0;
  // Only fold the description when it's long enough to need it.
  const longDesc = (car.description?.length ?? 0) > 260;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const step = (n: number) => setActive((i) => (i + n + images.length) % images.length);
  const open = (s: Stage) => {
    setError("");
    setStage(s);
    document.getElementById("cv-box")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Arriving from a stock card's Reserve button (?journey=reserve): open the reserve form straight away.
  // Example listings can be reserved too, to try it out (they stay on sale afterwards).
  const reservable = car.status === "AVAILABLE";
  useEffect(() => {
    if (!reservable || new URLSearchParams(window.location.search).get("journey") !== "reserve") return;
    setStage("reserving");
    setTimeout(() => document.getElementById("cv-box")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }, [reservable]);

  const features = featureGroups(car.features);
  const packs = car.packs ?? [];
  // above the price: its packs, or up to three ticked features when it has none
  const badges = packs.length ? packs.map((p) => p.name) : features.flatMap((g) => g.items.map((i) => i.label)).slice(0, 3);
  const specs: [string, string | number][] = [
    ["Make", car.brand],
    ["Model", car.name],
    ["Year", car.year],
    ["Mileage", fmtMiles(car.mileage)],
    ["Fuel", car.fuel],
    ["Gearbox", car.gearbox],
    ["Body style", car.body],
    ...(car.colour ? [["Colour", car.colour] as [string, string]] : []),
    ...(car.engineCc ? [["Engine size", `${(car.engineCc / 1000).toFixed(1)}L`] as [string, string]] : []),
    ...(car.mpg ? [["MPG", car.mpg] as [string, number]] : []),
    ...(car.seats ? [["Seats", car.seats] as [string, number]] : []),
    ["Price", sold ? "Sold" : fmt(car.price)],
  ];

  async function submitReservation(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await createReservation(site, { name: form.name, email: form.email, phone: form.phone, vehicleId: car.id });
      setRef(res.ref);
      setStage("reserved");
    } catch {
      setError(`Something went wrong. Please try again, or call us on ${info.phone}.`);
    } finally {
      setBusy(false);
    }
  }

  async function submitEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await createEnquiry(site, {
        name: form.name,
        email: form.email,
        phone: form.phone,
        division: "prestige",
        message: form.message || `Enquiry about ${car.name}`,
        vehicleId: car.id,
      });
      setStage("enquired");
    } catch {
      setError(`Something went wrong. Please try again, or call us on ${info.phone}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="sr-crumbs">
        <div className="wrap">
          <Link href={site.href()}>Home</Link>
          <span>/</span>
          <Link href={site.href("/stock")}>Used cars</Link>
          <span>/</span>
          <Link href={site.href("/stock") + stockQuery({ make: car.brand })}>Used {car.brand}</Link>
          <span>/</span>
          <strong>{car.name}</strong>
        </div>
      </div>

      <section className="cv">
        <div className="wrap">
          <div className="cv-backrow">
            <Link className="cv-back" href={site.href("/stock")}>‹ Back to results</Link>
            {/* phones: share sits here; computers get the floating button in the corner */}
            <ShareCar inline {...share} />
          </div>

          <div className="cv-top">
            {/* ---- gallery ---- */}
            <div className="cv-gallery">
              <div className="cv-stage">
                {hasImages ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img {...photoProps(images[active].url, "(max-width: 1000px) 100vw, 62vw", [800, 1200, 1600])} alt={images[active].alt ?? car.name} fetchPriority={active === 0 ? "high" : undefined} />
                ) : (
                  <ComingSoon car={car} />
                )}
                {images.length > 1 && (
                  <>
                    <button className="sc-arrow prev" onClick={() => step(-1)} aria-label="Previous photo">‹</button>
                    <button className="sc-arrow next" onClick={() => step(1)} aria-label="Next photo">›</button>
                  </>
                )}
                {site.brand.town && <span className="sc-loc">{site.brand.town}</span>}
                {hasImages && <span className="cv-counter">{active + 1} / {images.length}</span>}
                {example && !sold && <span className="sc-status example">Example</span>}
                {sold && <span className="sold-banner big">Sold</span>}
                {!example && !sold && !available && <span className="sc-status">Reserved</span>}
              </div>
              {images.length > 1 && (
                <div className="cv-thumbs">
                  {images.map((img, i) => (
                    <button
                      key={img.id}
                      className={"cv-thumb" + (i === active ? " on" : "")}
                      onClick={() => setActive(i)}
                      aria-label={`Photo ${i + 1}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={sized(img.url, 240)} alt="" loading="lazy" decoding="async" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* ---- price box ---- */}
            <aside className="cv-box" id="cv-box">
              <div className="cv-titlerow">
                <h1 className="cv-title">{car.name}</h1>
                {car.reg && <RegPlate reg={car.reg} />}
              </div>
              <p className="sc-sub">{car.brand} · {car.year} {car.body}</p>
              <div className="sc-chips">
                <span>{car.year}</span>
                <span>{fmtMiles(car.mileage)}</span>
                <span>{car.fuel}</span>
                <span>{car.gearbox}</span>
                <span>{car.body}</span>
              </div>

              {/* split price: cash on dark, monthly on cyan; status tag above */}
              <span className="cv-price-tag">{sold ? "Sold" : example ? "Example listing · not for sale" : car.status === "RESERVED" ? "Reserved · ask to be next in line" : priceCut(car) ? "Price reduced" : isJustArrived(car) ? "Just arrived" : "Available now"}</span>
              {badges.length > 0 && (
                <div className="cv-has">
                  <h2>{packs.length ? "Packs on this car" : "Key features"}</h2>
                  <ul>{badges.map((b) => <li key={b}><Check size={16} strokeWidth={2.6} aria-hidden="true" />{b}</li>)}</ul>
                </div>
              )}
              <div className={"cv-split" + (!sold && car.monthly > 0 ? "" : " one")}>
                <div className="cv-split-cash">
                  <span>{sold ? "This car has found a new home" : priceCut(car) ? <>Was <s>{fmt(priceCut(car)!)}</s></> : "Pay in full"}</span>
                  <strong>{sold ? "Sold" : fmt(car.price)}</strong>
                </div>
                {!sold && car.monthly > 0 && (
                  <div className="cv-split-mo">
                    <span>Per month*</span>
                    <strong>{fmt(car.monthly)}</strong>
                  </div>
                )}
              </div>
              {!sold && car.monthly > 0 && <p className="cv-split-fine">*Illustrative example only, not a financial promotion.</p>}

              {stage === "view" && example && (
                <>
                  <p className="cv-example">This is an example listing to show how cars look on our website. You can try reserving it, and we&rsquo;ll be in touch to find you one like it.</p>
                  <div className="cv-cta">
                    {info.whatsapp
                      ? <a className="cv-btn solid" href={info.whatsapp} target="_blank" rel="noopener noreferrer">Ask about one on WhatsApp</a>
                      : <button className="cv-btn solid" onClick={() => open("enquiring")}>Ask about one</button>}
                    {reservable ? (
                      <button className="cv-btn outline" onClick={() => open("reserving")}>
                        Reserve for £99 <small>(fully refundable)</small>
                      </button>
                    ) : (
                      <a className="cv-btn outline" href={site.href("/stock")}>See all stock</a>
                    )}
                  </div>
                  <a className="cv-call" href={info.tel}>Or call {info.phone}</a>
                </>
              )}

              {stage === "view" && !example && (
                <>
                  <div className="cv-cta">
                    <button className="cv-btn solid" onClick={() => open("enquiring")}>
                      {sold ? "Find me one like this" : "Enquire now"}
                    </button>
                    {available && (
                      <button className="cv-btn outline" onClick={() => open("reserving")}>
                        Reserve for £99 <small>(fully refundable)</small>
                      </button>
                    )}
                  </div>
                  <a className="cv-call" href={info.tel}>Or call {info.phone}</a>
                  {available && <a className="cv-call" href={site.href(`/sell-your-car?car=${car.slug}`)}>Part exchange your car against this one</a>}
                  {!sold && car.monthly > 0 && (
                    <p className="cdp-note">*Monthly figures are illustrative examples only and not a financial promotion. {site.brand.short} is not yet FCA-authorised; no live finance is offered until authorisation is in place.</p>
                  )}
                </>
              )}

              {stage === "reserving" && (
                <form className="cd-form cv-form" onSubmit={submitReservation}>
                  <span className="cd-eyebrow">Reserve · {car.name}</span>
                  <p className="cd-sub">Pop your details in and we’ll be in touch to confirm. The £99 is fully refundable and comes off the price.</p>
                  <label className="cd-field"><span>Full name</span><input required type="text" placeholder="Your name" value={form.name} onChange={set("name")} /></label>
                  <label className="cd-field"><span>Phone</span><input required type="tel" placeholder="07…" value={form.phone} onChange={set("phone")} /></label>
                  <label className="cd-field"><span>Email</span><input required type="email" placeholder="you@email.com" value={form.email} onChange={set("email")} /></label>
                  {error && <p className="cd-error">{error}</p>}
                  <div className="cd-actions">
                    <button className="cv-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Confirm reservation"}</button>
                    <button className="cv-btn outline" type="button" onClick={() => setStage("view")} disabled={busy}>Back</button>
                  </div>
                </form>
              )}

              {stage === "reserved" && (
                <div className="cv-form">
                  <SentPanel
                    title="Reserved. Nicely done."
                    reference={ref ?? undefined}
                    steps={[
                      "We call you to confirm, usually the same day.",
                      "We take your £99 deposit, fully refundable, and agree a viewing or collection time.",
                      "Pay the balance when you collect and drive away.",
                    ]}
                    actions={<>
                      <a className="cv-btn solid" href={info.tel}>Call us now</a>
                      <Link className="cv-btn outline" href={site.href("/stock")}>Keep browsing</Link>
                    </>}
                  >
                    We’ve held the <strong>{car.name}</strong> for you, so nobody else can reserve it.
                  </SentPanel>
                </div>
              )}

              {stage === "enquiring" && (
                <form className="cd-form cv-form" onSubmit={submitEnquiry}>
                  <span className="cd-eyebrow">Enquire · {car.name}</span>
                  <p className="cd-sub">Ask us anything: spec, history, finance or part-exchange.</p>
                  <label className="cd-field"><span>Full name</span><input required type="text" placeholder="Your name" value={form.name} onChange={set("name")} /></label>
                  <label className="cd-field"><span>Email</span><input required type="email" placeholder="you@email.com" value={form.email} onChange={set("email")} /></label>
                  <label className="cd-field"><span>Phone (optional)</span><input type="tel" placeholder="07…" value={form.phone} onChange={set("phone")} /></label>
                  <label className="cd-field"><span>Message</span><input type="text" placeholder="Is this still available?" value={form.message} onChange={set("message")} /></label>
                  {error && <p className="cd-error">{error}</p>}
                  <div className="cd-actions">
                    <button className="cv-btn solid" type="submit" disabled={busy}>{busy ? "Sending…" : "Send enquiry"}</button>
                    <button className="cv-btn outline" type="button" onClick={() => setStage("view")} disabled={busy}>Back</button>
                  </div>
                </form>
              )}

              {stage === "enquired" && (
                <div className="cv-form">
                  <SentPanel
                    title="Enquiry sent. Thank you."
                    steps={[
                      "We reply by phone, WhatsApp or email, usually the same day.",
                      "We answer your questions and can send a walk-round video.",
                      "Book a viewing, or reserve it online for £99.",
                    ]}
                    actions={<>
                      <a className="cv-btn solid" href={info.tel}>Call us now</a>
                      <Link className="cv-btn outline" href={site.href("/stock")}>Keep browsing</Link>
                    </>}
                  >
                    Thanks {form.name.split(" ")[0] || "there"}. We’ve got your enquiry about the <strong>{car.name}</strong>.
                  </SentPanel>
                </div>
              )}
            </aside>
          </div>

          {/* ---- main packs: the trim and the packs it came with ---- */}
          {packs.length > 0 && (
            <div className="cv-card cv-packs-card">
              <h2 className="cv-h2">Main packs</h2>
              <ul className="cv-packs">
                {packs.map((p) => (
                  <li key={p.name}>
                    <PackageCheck size={20} strokeWidth={2} aria-hidden="true" />
                    <div>
                      <h3>{p.name}</h3>
                      {p.includes.length > 0 && <p>{p.includes.join(", ")}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ---- features: full width, the groups side by side ---- */}
          {features.length > 0 && (
            <div className="cv-card cv-feat-card">
              <h2 className="cv-h2">Features &amp; comfort</h2>
              <div className="cv-feat">
                {features.map((g) => (
                  <section key={g.group} className={"cv-feat-g " + g.tone} aria-label={g.group}>
                    <h3>{g.group}<span>{g.items.length}</span></h3>
                    <ul>
                      {g.items.map((f) => (
                        <li key={f.key}><span className="cv-feat-ic">{f.icon}</span>{f.label}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          )}


          {/* ---- details ---- */}
          <div className="cv-lower">
            <div className="cv-main">
              <div className="cv-card">
                <h2 className="cv-h2">Description</h2>
                <div className={"cv-desc" + (more || !longDesc ? " open" : "")}>
                  {car.description && <p>{car.description}</p>}
                  <p>
                    Every car at {site.brand.spoken} is hand-picked, fully inspected and detailed before it reaches the
                    showroom. Reserve online for £99 (fully refundable), or get in touch to arrange a viewing or
                    a no-obligation part-exchange valuation.
                  </p>
                </div>
                {longDesc && (
                  <button className="cv-more" onClick={() => setMore((m) => !m)}>{more ? "Read less" : "Read more"}</button>
                )}
                <ul className="cv-trust">
                  {TRUST.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>

              <div className="cv-card">
                <h2 className="cv-h2">Specification</h2>
                <div className="cv-spec">
                  {specs.map(([k, v]) => (
                    <div key={k}><span>{k}</span><strong>{v}</strong></div>
                  ))}
                </div>
              </div>

              {!sold && (
                <div className="cv-card" id="budget">
                  <h2 className="cv-h2">Work out a monthly budget</h2>
                  <FinanceCalc price={car.price} />
                </div>
              )}
            </div>

            <aside className="cv-aside">
              <div className="cv-card cv-viewing">
                <h2 className="cv-h2">Book a viewing</h2>
                <p>Can’t call right now? Send us a message and we’ll arrange a viewing or call you back.</p>
                <button className="cv-btn solid" onClick={() => open("enquiring")}>Book a viewing</button>
                <a className="cv-btn outline" href={info.tel}>Call {info.phone}</a>
              </div>
              <div className="cv-card">
                <h2 className="cv-h2">Included with every car</h2>
                <ul className="cv-included">
                  {[...PREPARED[site.brand.key], ...INCLUDED].map((it) => <li key={it}>{it}</li>)}
                </ul>
              </div>
            </aside>
          </div>

          {related.length > 0 && (
            <div className="cv-similar">
              <div className="cv-similar-head">
                <h2 className="cv-h2">Similar vehicles</h2>
                <Link href={site.href("/stock")}>View all stock ›</Link>
              </div>
              <div className="sr-grid">
                {related.map((v) => <CarCard key={v.id} car={v} />)}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* lets the owner toolbar link this car to the dealer kit */}
      <span hidden data-ace-vehicle={car.id} />

      {/* phones and tablets: price, WhatsApp and Call stay at the bottom while reading */}
      <ShareCar {...share} />
      <div className={"cv-mbar" + (boxGone && stage === "view" ? " on" : "")} aria-hidden={!boxGone}>
        <button className="cv-mbar-price" onClick={() => document.getElementById("cv-box")?.scrollIntoView({ behavior: "smooth", block: "start" })} tabIndex={boxGone ? 0 : -1}>
          <span>{car.name}</span>
          <strong>{sold ? "Sold" : fmt(car.price)}</strong>
        </button>
        {info.whatsapp && <a className="cv-mbar-btn wa" href={waWithText(example || sold ? `Hi, I'm interested in a car like the ${car.name}.` : `Hi, I'm interested in the ${car.year} ${car.name} (${fmt(car.price)}).`)} target="_blank" rel="noopener noreferrer" tabIndex={boxGone ? 0 : -1}>
          <WaIcon size={18} /> WhatsApp
        </a>}
        <a className="cv-mbar-btn call" href={info.tel} tabIndex={boxGone ? 0 : -1} aria-label={`Call ${info.phone}`}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>
          Call
        </a>
      </div>
    </>
  );
}
