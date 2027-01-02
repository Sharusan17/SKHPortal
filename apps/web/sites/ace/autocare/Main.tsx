"use client";

import { useState } from "react";
import Link from "next/link";
import { useSite } from "@/shared/components/SiteProvider";
import BrandStrip from "../BrandStrip";
import { Visit } from "../HomeExtras";
import ReviewRow from "../ReviewRow";
import type { Review } from "@/shared/lib/api";
import { bookPath, MAIN_FAQ, MAKES, pagePath } from "./data";
import { RegBox } from "./FindCar";
import { BookLink, Pic, Questions, useOffered, useServiceHref } from "./parts";
import { serviceName, SERVICES } from "./services";

const TILES: Record<string, string> = {
  "ceramic-coating": "A deep shine that lasts, and a car that’s far easier to keep clean.",
  "paint-protection-film": "Clear film that takes the stone chips.",
  servicing: "Done to the maker’s schedule.",
  detailing: "Inside, outside, or both.",
  "wraps-and-tints": "A different look you can undo.",
  "body-and-paint": "The smallest repair that does the job.",
};
const TILE_PIC: Record<string, string> = { "paint-protection-film": "ppf" };

/** The car in the opening picture: pick a part of it to see what can be done there. */
function Hero() {
  const site = useSite();
  const { spots } = useOffered();
  const href = useServiceHref();
  const [id, setId] = useState("paint");
  const spot = spots.find((x) => x.id === id) ?? spots[0];
  return (
    <section className="ac-hero">
      <div className="wrap ac-hero-copy">
        <h1>Prestige care,<br />done properly.</h1>
        <p>Looking after cars in Ilford, inside, outside and underneath. Pick a part of the car to see what we can do.</p>
        <RegBox />
        <Link className="ph-outline ac-all" href={site.href(pagePath("services"))}>See every service</Link>
        <div className="ac-chips">
          {spots.map((x) => <button key={x.id} type="button" aria-pressed={x === spot} onClick={() => setId(x.id)}>{x.label}</button>)}
        </div>
      </div>
      <div className="ac-car">
        <Pic name="hero-studio" alt="Black Porsche 911 in a light studio" eager />
        {spots.map((x) => (
          <button key={x.id} type="button" data-spot={x.id} className={`ac-spot${x.left ? " left" : ""}`} style={{ left: `${x.x}%`, top: `${x.y}%` }}
            aria-pressed={x === spot} onClick={() => setId(x.id)}><span>{x.label}</span></button>
        ))}
      </div>
      {spot && (
        <div className="ac-pick">
          <div className="wrap" aria-live="polite">
            <div><h2>{spot.label}</h2><p>{spot.text}</p></div>
            <div className="ac-tags">
              {spot.go.map((s) => <Link key={s} prefetch={false} href={href(s, SERVICES.find((x) => x.id === s)?.page)}>{serviceName(s)}</Link>)}
            </div>
            <BookLink id={spot.go[0]}>Book it in</BookLink>
          </div>
        </div>
      )}
    </section>
  );
}

export default function Main({ reviews }: { reviews: Review[] }) {
  const site = useSite();
  const { pages, makes } = useOffered();
  const tiles = pages.filter((p) => TILES[p.slug]);
  const upgrades = pages.some((p) => p.slug === "upgrades");
  return (
    <>
      <Hero />
      <BrandStrip label="Makes we look after" link={(make) => {
        const page = MAKES.find((m) => m.make === (make === "Land Rover" ? "Range Rover" : make));
        if (!page) return { href: site.href(bookPath()), label: `Book your ${make} in` };
        return makes.some((m) => m.slug === page.slug) ? { href: site.href(pagePath(page.slug)), label: `${page.make} care` } : null;
      }} />
      {tiles.length > 0 && (
        <section className="ph-section">
          <div className="wrap">
            <div className="ac-top">
              <h2 className="ph-h2">What do you need?</h2>
              <p className="ac-lead">Not sure? Tell us what’s bothering you about the car and we’ll suggest the simplest fix.</p>
            </div>
            <div className="ac-tiles">
              {tiles.map((p) => (
                <Link key={p.slug} className="ac-tile" href={site.href(pagePath(p.slug))}>
                  <Pic name={TILE_PIC[p.slug] ?? p.img} />
                  <div><h3>{p.name}</h3><p>{TILES[p.slug]}</p></div>
                </Link>
              ))}
            </div>
            <Link className="ac-link ac-more" href={site.href(pagePath("services"))}>See every service <i aria-hidden="true">→</i></Link>
          </div>
        </section>
      )}
      <section className="ph-section ac-how">
        <div className="wrap ac-how-in">
          <Pic name="team" alt="Three people fitting film to a grey Porsche" />
          <div>
            <h2 className="ph-h2">How it works</h2>
            <ol className="ac-steps">
              <li><h3>Tell us about the car</h3><p>Your reg, what you’d like done and a few photos if you have them.</p></li>
              <li><h3>Agree the price</h3><p>We look at the car and give you a price. Nothing starts until you say yes.</p></li>
              <li><h3>We do the work</h3><p>If we find something else, we send a photo and ask you first.</p></li>
              <li><h3>Look it over with us</h3><p>We go round the car together before you take the keys.</p></li>
            </ol>
          </div>
        </div>
      </section>
      {upgrades && (
        <section className="ac-wide right">
          <Pic name="m4" alt="Green BMW M4 with its bonnet off" />
          <div className="wrap">
            <div className="in">
              <h2 className="ph-h2">Want more from it?</h2>
              <p>Upgrades set up for the way you drive. We’ll also tell you what isn’t worth the money.</p>
              <Link className="ph-solid" href={site.href(pagePath("upgrades"))}>See upgrades</Link>
            </div>
          </div>
        </section>
      )}
      {reviews.length > 0 && (
        <section className="ph-section ac-reviews">
          <div className="wrap"><ReviewRow title="What customers say" reviews={reviews} /></div>
        </section>
      )}
      <section className="ac-owner">
        <div className="wrap">
          <div><h2>Bought your car from ACE?</h2><p>Tell us when you book and we’ll have its details ready.</p></div>
          <BookLink className="ph-outline light">Book it in</BookLink>
        </div>
      </section>
      <Questions items={MAIN_FAQ} />
      <Visit title="Find us in Ilford" />
    </>
  );
}
