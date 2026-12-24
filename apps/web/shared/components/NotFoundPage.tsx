"use client";

import Link from "next/link";
import CarNav from "./CarNav";
import CarFooter from "./CarFooter";
import { useSettings, useSite } from "@/shared/components/SiteProvider";
import "@/shared/pages/prestige.css";
import "@/shared/pages/car-pages.css";

// The "page not found" page: a dead link or a sold car's old address still leads somewhere useful.
export default function NotFoundPage({ car = false }: { car?: boolean }) {
  const site = useSite();
  const info = useSettings();
  return (
    <>
      <CarNav />
      <main className="ap">
        <section className="ap-hero ap-404">
          <div className="wrap">
            <p className="ap-kicker">Error 404</p>
            <h1>{car ? "This car has driven off" : "We can’t find that page"}</h1>
            <p>
              {car
                ? "It may have been sold or taken off the website. Have a look at what’s in stock now, or tell us what you’re after and we’ll find one like it."
                : "The link may be old or mistyped. Try our stock, or get in touch and we’ll help."}
            </p>
            <div className="ap-404-links">
              <Link className="ap-404-btn solid" href={site.href("/stock")}>Browse our stock</Link>
              <Link className="ap-404-btn" href={site.href()}>{site.brand.short} home</Link>
              <Link className="ap-404-btn" href={site.href("/sell-your-car")}>Sell your car</Link>
            </div>
            <p className="ap-404-contact">
              Need a hand? Call <a href={info.tel}>{info.phone}</a>{info.whatsapp && <> or <a href={info.whatsapp} target="_blank" rel="noopener noreferrer">message us on WhatsApp</a></>}.
            </p>
          </div>
        </section>
      </main>
      <CarFooter />
    </>
  );
}
