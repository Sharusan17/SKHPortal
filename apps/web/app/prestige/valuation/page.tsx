import { redirect } from "next/navigation";
import { aceHref } from "@/lib/site";

// The valuation page is now "Sell your car". Old links (and ?car= part-exchange links) carry on working.
export default function ValuationRedirect({ searchParams }: { searchParams: { car?: string } }) {
  redirect(aceHref("/sell-your-car") + (searchParams.car ? `?car=${encodeURIComponent(searchParams.car)}` : ""));
}
