import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import { pageMeta, pageSite } from "@/shared/lib/page";
import ReviewForm from "@/sites/ace/ReviewForm";
import "@/sites/ace/home.css";
import "@/sites/ace/review-form.css";

type Props = { params: { site: string }; searchParams: { for?: string | string[] } };

// Reached from the link ACE sends its customers, so it isn't in the menus or on Google.
export function generateMetadata({ params }: Props): Metadata {
  return {
    ...pageMeta(pageSite(params), "/leave-a-review", {
      title: "Leave us a review | ACE Prestige Motors",
      share: "Leave ACE a review",
      description: "Bought a car from ACE or had work done? Tell us how it went. It takes about a minute.",
    }),
    robots: { index: false, follow: false },
  };
}

export default function LeaveReviewPage({ params, searchParams }: Props) {
  if (pageSite(params).business !== "ace") notFound(); // ACE's own reviews only
  return (
    <>
      <CarNav />
      <main className="phome"><ReviewForm start={searchParams.for === "autocare" ? "autocare" : undefined} /></main>
      <CarFooter />
    </>
  );
}
