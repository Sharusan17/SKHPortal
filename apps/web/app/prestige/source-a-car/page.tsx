import type { Metadata } from "next";
import { aceHref, ACE_SHARE_IMAGE } from "@/lib/site";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import SourcingForm, { type SourcingPrefill } from "./SourcingForm";
import "../ace-pages.css";

export const metadata: Metadata = {
  title: { absolute: "Car sourcing: we find the car you want | ACE Prestige Motors" },
  alternates: { canonical: aceHref("/source-a-car") },
  openGraph: { title: "Car sourcing | ACE Prestige Motors", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website", images: [ACE_SHARE_IMAGE] },
  twitter: { card: "summary_large_image" },
  description:
    "Can't find the car you want? Tell ACE Prestige Motors what you're after and we'll search for it. A 10% deposit secures the car once we find it, and you pay the rest on collection.",
};

type Params = { [k in keyof SourcingPrefill]?: string };

export default function SourcingPage({ searchParams }: { searchParams: Params }) {
  const pick = (k: keyof SourcingPrefill) => (typeof searchParams[k] === "string" ? searchParams[k]!.slice(0, 60) : "");
  const prefill: SourcingPrefill = {
    make: pick("make"), model: pick("model"), budget: pick("budget"), fuel: pick("fuel"),
    gearbox: pick("gearbox"), year: pick("year"), yearTo: pick("yearTo"), mileageFrom: pick("mileageFrom"), mileage: pick("mileage"), body: pick("body"),
  };

  return (
    <>
      <PrestigeNav />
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
      <AceFooter />
    </>
  );
}
