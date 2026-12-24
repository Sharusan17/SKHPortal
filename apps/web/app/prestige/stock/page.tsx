import type { Metadata } from "next";
import { aceHref, ACE_SHARE_IMAGE } from "@/lib/site";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import Inventory from "./Inventory";
import { getVehicles } from "@/lib/api";
import { EMPTY_FILTERS, type Filters } from "@/lib/cars";
import "../prestige.css";
import "./stock.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Used cars for sale in Ilford | ACE Prestige Motors" },
  alternates: { canonical: aceHref("/stock") },
  openGraph: { title: "Browse our stock | ACE Prestige Motors", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website", images: [ACE_SHARE_IMAGE] },
  twitter: { card: "summary_large_image" },
  description:
    "Browse the full ACE Prestige Motors showroom. Hand-picked, 120-point inspected used cars. Filter by make, model, body type and price.",
};

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
}

export default async function StockPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const priceMax = Number(first(searchParams.priceMax));
  const monthlyMax = Number(first(searchParams.monthlyMax));
  const num = (k: string) => { const n = Number(first(searchParams[k])); return n > 0 ? n : 0; };
  const initial: Filters = {
    ...EMPTY_FILTERS,
    make: first(searchParams.make),
    model: first(searchParams.model),
    body: first(searchParams.body),
    priceMax: priceMax > 0 ? priceMax : EMPTY_FILTERS.priceMax,
    monthlyMax: monthlyMax > 0 ? monthlyMax : 0,
    yearMin: num("yearMin"),
    yearMax: num("yearMax"),
    mileageMin: num("mileageMin"),
    mileageMax: num("mileageMax"),
  };

  const vehicles = await getVehicles({ sold: true });
  const showSold = first(searchParams.sold) === "1";

  return (
    <>
      <PrestigeNav />
      {/* keyed on the search, so a menu link to another search starts fresh */}
      <Inventory key={JSON.stringify(initial) + showSold} vehicles={vehicles} initial={initial} initialShowSold={showSold} />
      <AceFooter />
    </>
  );
}
