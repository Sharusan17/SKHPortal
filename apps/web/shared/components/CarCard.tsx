"use client";

import { useState } from "react";
import Link from "next/link";
import ComingSoon from "@/shared/components/ComingSoon";
import "@/shared/components/sold.css";
import { fmt, fmtMiles, isExample, isJustArrived, priceCut, type Vehicle } from "@/shared/lib/cars";
import { bestPack, highlights } from "@/shared/lib/features";
import { photoProps } from "@/shared/lib/photo";
import { useSite } from "@/shared/components/SiteProvider";

const MAX_SLIDES = 6;

// Stock card: photo slider, title, spec chips, then price and monthly boxes.
export default function CarCard({ car }: { car: Vehicle }) {
  const site = useSite();
  const sold = car.status === "SOLD";
  const reserved = car.status === "RESERVED";
  const example = isExample(car);
  const was = priceCut(car);
  const fresh = isJustArrived(car);
  const pack = bestPack(car);
  const slides = car.images.slice(0, MAX_SLIDES);
  const [i, setI] = useState(0);
  const href = site.href(`/stock/${car.slug}`);

  const go = (step: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setI((n) => (n + step + slides.length) % slides.length);
  };

  return (
    <article className={"sc" + (sold ? " is-sold" : "")}>
      <div className="sc-photo">
        {slides.length ? (
          <div className="sc-track" style={{ transform: `translateX(-${i * 100}%)` }}>
            {slides.map((img) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={img.id} {...photoProps(img.url, "(max-width: 620px) 92vw, (max-width: 1000px) 46vw, 30vw", [480, 800, 1200])} alt={img.alt ?? car.name} loading="lazy" decoding="async" />
            ))}
          </div>
        ) : (
          <ComingSoon car={car} />
        )}
        {slides.length > 1 && (
          <>
            <button className="sc-arrow prev" onClick={go(-1)} aria-label="Previous photo">‹</button>
            <button className="sc-arrow next" onClick={go(1)} aria-label="Next photo">›</button>
            <span className="sc-dots" aria-hidden="true">
              {slides.map((s, n) => <i key={s.id} className={n === i ? "on" : ""} />)}
            </span>
          </>
        )}
        {site.brand.town && <span className="sc-loc">{site.brand.town}</span>}
        {pack && <span className="sc-pack">{pack}</span>}
        {sold && <span className="sold-banner">Sold</span>}
        {reserved && <span className="sc-status">Reserved</span>}
        {example && !sold && !reserved && <span className="sc-status example">Example</span>}
        {!sold && !reserved && was && <span className="sc-status cut">Price reduced</span>}
        {!sold && !reserved && !was && fresh && <span className="sc-status new">Just arrived</span>}
        {car.featured && !example && !sold && !reserved && !was && !fresh && <span className="sc-status feat">Featured</span>}
      </div>
      <div className="sc-strap">{highlights(car)}</div>
      <div className="sc-body">
        <h3 className="sc-name">
          <Link href={href} className="sc-link">{car.name}</Link>
        </h3>
        <p className="sc-sub">{car.brand} · {car.year} {car.body}</p>
        <div className="sc-chips">
          <span>{car.year}</span>
          <span>{fmtMiles(car.mileage)}</span>
          <span>{car.fuel}</span>
          <span>{car.gearbox}</span>
        </div>
        <div className="sc-boxes">
          <div className="sc-box price">
            <strong>{sold ? "Sold" : fmt(car.price)}</strong>
            <span>{sold ? "No longer available" : was ? <>Was <s>{fmt(was)}</s></> : "Pay in full"}</span>
          </div>
          {!sold && car.monthly > 0 ? (
            <div className="sc-box mo">
              <strong>{fmt(car.monthly)}<i>*</i></strong>
              <span>Per month</span>
            </div>
          ) : (
            <div className="sc-box mo">
              <strong className="sm">{sold ? "Similar?" : reserved ? "On hold" : "£99"}</strong>
              <span>{sold ? "Ask us to source one" : reserved ? "Ask to be next" : "Reserves it online"}</span>
            </div>
          )}
        </div>
        {!sold && !reserved && (
          <Link className="sc-reserve" href={`${href}?journey=reserve`}>
            <strong>Reserve for £99</strong>
            <span>Fully refundable deposit</span>
          </Link>
        )}
      </div>
    </article>
  );
}
