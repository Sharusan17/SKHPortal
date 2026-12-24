import type { Metadata } from "next";
import { pageMeta, pageSite } from "@/shared/lib/page";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import SourcingForm, { type SourcingPrefill } from "@/shared/pages/SourcingForm";
import "@/shared/pages/car-pages.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { name } = site.brand;
  return pageMeta(site, "/source-a-car", {
    title: `Car sourcing: we find the car you want | ${name}`,
    share: `Car sourcing | ${name}`,
    description: `Can't find the car you want? Tell ${name} what you're after and we'll search for it. A 10% deposit secures the car once we find it, and you pay the rest on collection.`,
  });
}

type Params = { [k in keyof SourcingPrefill]?: string };

export default function SourcingPage({ searchParams }: { searchParams: Params }) {
  const pick = (k: keyof SourcingPrefill) => (typeof searchParams[k] === "string" ? searchParams[k]!.slice(0, 60) : "");
  const prefill: SourcingPrefill = {
    make: pick("make"), model: pick("model"), budget: pick("budget"), fuel: pick("fuel"),
    gearbox: pick("gearbox"), year: pick("year"), yearTo: pick("yearTo"), mileageFrom: pick("mileageFrom"), mileage: pick("mileage"), body: pick("body"),
  };

  return (
    <>
      <CarNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Car sourcing</p>
            <h1>Can’t find it? We’ll find it.</h1>
            <p>Tell us the car you want and we’ll do the running around for you. We search trusted trade sources and auctions, check every car properly, and only ask for a deposit once we’ve found the right one.</p>
          </div>
        </section>
        <div className="wrap ap-body">
          <SourcingForm prefill={prefill} />
          <aside className="ap-side">
            <div className="ap-card ap-dark">
              <h2>How it works</h2>
              <ol className="ap-steps">
                <li><b>1</b>Tell us the make, model, budget and anything you must have.</li>
                <li><b>2</b>We search and send you the cars we find, with photos and history.</li>
                <li><b>3</b>Found the one? A 10% deposit secures it while we prepare it.</li>
                <li><b>4</b>Pay the balance when you collect, or we deliver nationwide.</li>
              </ol>
            </div>
            <div className="ap-card">
              <h2>Good to know</h2>
              <ul className="ap-list">
                <li>No charge to ask. You don’t pay anything until we’ve found a car you want.</li>
                <li>The deposit is 10% of the agreed price and comes off the final balance.</li>
                <li>We can take your current car in part exchange.</li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
      <CarFooter />
    </>
  );
}
