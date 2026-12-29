import type { Metadata } from "next";
import { pageMeta, pageSite } from "@/shared/lib/page";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import Inventory from "@/shared/pages/Inventory";
import { getVehicles } from "@/shared/lib/api";
import { EMPTY_FILTERS, type Filters } from "@/shared/lib/cars";
import "@/shared/pages/prestige.css";
import "@/shared/pages/stock.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { name, town } = site.brand;
  return pageMeta(site, "/stock", {
    title: `Used cars for sale${town ? ` in ${town}` : ""} | ${name}`,
    share: `Browse our stock | ${name}`,
    description: `Browse the full ${name} showroom${town ? ` in ${town}` : ""}. Hand-picked, 120-point inspected used cars. Filter by make, model, body type and price.`,
  });
}

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] ?? "" : v ?? "";
}

export default async function StockPage({
  params,
  searchParams,
}: Props & {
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

  const vehicles = await getVehicles(pageSite(params), { sold: true });
  const showSold = first(searchParams.sold) !== "0"; // on unless the link says ?sold=0

  return (
    <>
      <CarNav />
      {/* keyed on the search, so a menu link to another search starts fresh */}
      <Inventory key={JSON.stringify(initial) + showSold} vehicles={vehicles} initial={initial} initialShowSold={showSold} />
      <CarFooter />
    </>
  );
}
