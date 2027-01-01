"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useSite } from "@/shared/components/SiteProvider";
import { pagePath } from "./data";
import { Lockup } from "./Lockup";
import { BookLink, Pic, useOffered } from "./parts";
import "./autocare.css";

const TILES: [slug: string, img: string, word: string][] = [
  ["ceramic-coating", "polish", "Protect"], ["detailing", "foam", "Clean"], ["servicing", "workshop", "Service"], ["upgrades", "exhaust", "Upgrade"],
  ["wraps-and-tints", "wrap", "Wrap"], ["body-and-paint", "booth", "Repair"],
];

/** Glides a section's parts in one after another, once, as it scrolls into view. Only hides them if they're still
 *  below the screen, so nothing blinks, and does nothing for people who ask for less motion. */
function useGlideIn() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    el.classList.add("wait");
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      el.classList.replace("wait", "in");
      io.disconnect();
    }, { rootMargin: "0px 0px -18% 0px" });
    io.observe(el);
    return () => { io.disconnect(); el.classList.remove("wait"); };
  }, []);
  return ref;
}

/** Autocare on ACE's home page, under the band. Home shows it once Autocare is switched on in the admin. */
export default function AutocareTeaser() {
  const site = useSite();
  const { pages } = useOffered();
  const box = useGlideIn();
  const tiles = TILES.filter(([slug]) => pages.some((p) => p.slug === slug)).slice(0, 4);
  return (
    <section className="ph-section ac-light" id="autocare" ref={box}>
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
