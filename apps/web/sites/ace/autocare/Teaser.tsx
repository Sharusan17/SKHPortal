"use client";

import Link from "next/link";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import { pagePath } from "./data";
import { Lockup } from "./Lockup";
import { BookLink, Pic, useOffered } from "./parts";
import "./autocare.css";

const TILES: [slug: string, img: string, word: string][] = [
  ["ceramic-coating", "polish", "Protect"], ["detailing", "foam", "Clean"], ["servicing", "workshop", "Service"], ["upgrades", "exhaust", "Upgrade"],
  ["wraps-and-tints", "wrap", "Wrap"], ["body-and-paint", "booth", "Repair"],
];

/** Autocare on ACE's home page. Shows once Autocare is switched on in the admin. */
export default function AutocareTeaser() {
  const site = useSite();
  const { autocare } = useSettings();
  const { pages } = useOffered();
  if (!autocare) return null;
  const tiles = TILES.filter(([slug]) => pages.some((p) => p.slug === slug)).slice(0, 4);
  return (
    <section className="ph-section" id="autocare">
      <div className="wrap ac-home">
        <div>
          <Lockup />
          <h2 className="ph-h2">We look after them too</h2>
          <p className="ac-lead">Whether you bought it from us or not, bring your car in and we’ll look after it.</p>
          <div className="ac-btns"><Link className="ph-solid" href={site.href(pagePath())}>See Autocare</Link><BookLink className="ph-outline">Book in</BookLink></div>
        </div>
        <div className="ac-mos">
          {tiles.map(([slug, img, word]) => <Link key={slug} href={site.href(pagePath(slug))}><Pic name={img} /><b>{word}</b></Link>)}
        </div>
      </div>
    </section>
  );
}
