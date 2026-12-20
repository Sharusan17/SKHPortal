import type { Metadata } from "next";
import { ACE_SHARE_IMAGE } from "@/lib/site";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import { getVehicles, vehicleLookupEnabled } from "@/lib/api";
import { isExample } from "@/lib/cars";
import ValuationForm from "./ValuationForm";
import "../ace-pages.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Value my car: sell or part exchange | ACE Prestige Motors" },
  alternates: { canonical: "/prestige/valuation" },
  openGraph: { title: "Car valuation: sell or part exchange | ACE Prestige Motors", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website", images: [ACE_SHARE_IMAGE] },
  twitter: { card: "summary_large_image" },
  description:
    "Get a free, no-obligation valuation from ACE Prestige Motors in Ilford. Sell your car to us or part exchange it against any car in our showroom.",
};

export default async function ValuationPage({ searchParams }: { searchParams: { car?: string } }) {
  const lookup = await vehicleLookupEnabled();
  let cars: { id: string; slug: string; label: string }[] = [];
  try {
    const vehicles = await getVehicles();
    cars = vehicles
      .filter((v) => v.status === "AVAILABLE" && !isExample(v))
      .map((v) => ({ id: v.id, slug: v.slug, label: `${v.name} (${v.year}) · £${v.price.toLocaleString("en-GB")}` }));
  } catch {
    // Stock list unavailable: the form still works, with a free-text box for the car they want.
  }

  return (
    <>
      <PrestigeNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Valuation</p>
            <h1>What’s your car worth?</h1>
            <p>Sell your car to us outright, or part exchange it against any car in our showroom. Free and no obligation. We settle any outstanding finance and handle the paperwork.</p>
          </div>
        </section>
        <div className="wrap ap-body">
          <ValuationForm cars={cars} preselect={searchParams.car ?? ""} lookup={lookup} />
          <aside className="ap-side">
            <div className="ap-card ap-dark">
              <h2>How it works</h2>
              <ol className="ap-steps">
                <li><b>1</b>Tell us your reg, mileage and a little about the car.</li>
                <li><b>2</b>We come back with a valuation, usually the same day.</li>
                <li><b>3</b>Take the money, or put it towards your next car.</li>
              </ol>
            </div>
          </aside>
        </div>
      </main>
      <AceFooter />
    </>
  );
}
