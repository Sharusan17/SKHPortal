"use client";

import { useState } from "react";
import Link from "next/link";
import ComingSoon from "@/shared/components/ComingSoon";
import "@/shared/components/sold.css";
import { fmt, isExample, isJustArrived, priceCut, type Vehicle } from "@/shared/lib/cars";
import CarFacts, { makeLine } from "@/shared/components/CarFacts";
import { bestPack, cardStrip } from "@/shared/lib/features";
import { photoProps } from "@/shared/lib/photo";
import { useSite } from "@/shared/components/SiteProvider";

const MAX_SLIDES = 6;

// Stock card: photo slider, name, the facts once, the price, then one button.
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
      <div className="sc-strap">{cardStrip(car)}</div>
      <div className="sc-body">
        <h3 className="sc-name">
          <Link href={href} className="sc-link">{car.name}</Link>
        </h3>
        {makeLine(car) && <p className="sc-sub">{makeLine(car)}</p>}
        <CarFacts car={car} />
        <div className="sc-price">
          <strong>{sold ? "Sold" : fmt(car.price)}</strong>
          {!sold && was && <span className="was">Was <s>{fmt(was)}</s></span>}
          <span className="end">{sold ? "No longer available" : car.monthly > 0 ? <><b>{fmt(car.monthly)}</b> per month*</> : "Pay in full"}</span>
        </div>
        {sold || reserved ? (
          <Link className="sc-reserve ask" href={`${href}?journey=enquire`}>
            <strong>{sold ? "Find me one like this" : "Ask to be next in line"}</strong>
          </Link>
        ) : (
          <Link className="sc-reserve" href={`${href}?journey=reserve`}>
            <strong>Reserve for £99</strong>
            <span>Fully refundable deposit</span>
          </Link>
        )}
      </div>
    </article>
  );
}
