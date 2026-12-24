import { redirect } from "next/navigation";
import { pageSite } from "@/shared/lib/page";

// The valuation page is now "Sell your car". Old links (and ?car= part-exchange links) carry on working.
export default function ValuationRedirect({ params, searchParams }: { params: { site: string }; searchParams: { car?: string } }) {
  redirect(pageSite(params).href("/sell-your-car") + (searchParams.car ? `?car=${encodeURIComponent(searchParams.car)}` : ""));
}
