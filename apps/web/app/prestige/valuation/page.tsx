import { redirect } from "next/navigation";

// The valuation page is now "Sell your car". Old links (and ?car= part-exchange links) carry on working.
export default function ValuationRedirect({ searchParams }: { searchParams: { car?: string } }) {
  redirect("/prestige/sell-your-car" + (searchParams.car ? `?car=${encodeURIComponent(searchParams.car)}` : ""));
}
