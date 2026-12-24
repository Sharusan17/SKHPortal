import type { Metadata } from "next";
import { pageMeta, pageSite } from "@/shared/lib/page";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import { getVehicles, instantValuationEnabled, vehicleLookupEnabled } from "@/shared/lib/api";
import { isExample } from "@/shared/lib/cars";
import SellCarForm from "@/shared/pages/SellCarForm";
import "@/shared/pages/car-pages.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { name, town } = site.brand;
  return pageMeta(site, "/sell-your-car", {
    title: `Sell your car: free valuation | ${name}`,
    share: `Sell your car or part exchange it | ${name}`,
    description: `Get a free, no-obligation valuation from ${name}${town ? ` in ${town}` : ""}. Sell your car to us or part exchange it against any car in our showroom.`,
  });
}

export default async function SellYourCarPage({ params, searchParams }: Props & { searchParams: { car?: string } }) {
  const site = pageSite(params);
  const [lookup, instant] = await Promise.all([vehicleLookupEnabled(site), instantValuationEnabled(site)]);
  let cars: { id: string; slug: string; label: string }[] = [];
  try {
    const vehicles = await getVehicles(site);
    cars = vehicles
      .filter((v) => v.status === "AVAILABLE" && !isExample(v))
      .map((v) => ({ id: v.id, slug: v.slug, label: `${v.name} (${v.year}) · £${v.price.toLocaleString("en-GB")}` }));
  } catch {
    // Stock list unavailable: the form still works, with a free-text box for the car they want.
  }

  return (
    <>
      <CarNav />
      <main className="ap">
        <section className="ap-hero">
          <div className="wrap">
            <p className="ap-kicker">Sell your car</p>
            <h1>What’s your car worth?</h1>
            <p>Enter your reg and mileage for a free, no-obligation valuation. Sell your car to us outright or part exchange it against any car in our showroom. We settle any outstanding finance and handle the paperwork.</p>
          </div>
        </section>
        <div className="wrap ap-body">
          <SellCarForm cars={cars} preselect={searchParams.car ?? ""} lookup={lookup} instant={instant} />
          <aside className="ap-side">
            <div className="ap-card ap-dark">
              <h2>How it works</h2>
              <ol className="ap-steps">
                <li><b>1</b>Enter your reg and mileage, and check it’s your car.</li>
                <li><b>2</b>Tell us a little about it, then we come back with a valuation, usually the same day.</li>
                <li><b>3</b>Take the money, or put it towards your next car.</li>
              </ol>
            </div>
          </aside>
        </div>
        {/* More about selling to us (brands we buy, questions and answers) goes here, under the form. */}
      </main>
      <CarFooter />
    </>
  );
}
