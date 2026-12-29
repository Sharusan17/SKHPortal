import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CarNav from "@/shared/components/CarNav";
import CarFooter from "@/shared/components/CarFooter";
import AceHome from "@/sites/ace/Home";
import { SiteJsonLd } from "@/shared/components/DealerJsonLd";
import { getInstagramPosts, getVehicles } from "@/shared/lib/api";
import { pageMeta, pageSite } from "@/shared/lib/page";
import "@/shared/pages/prestige.css";
import "@/sites/ace/home.css";

type Props = { params: { site: string } };

export function generateMetadata({ params }: Props): Metadata {
  return pageMeta(pageSite(params), "", {
    title: "ACE Prestige Motors | Prestige used cars in Ilford, Essex",
    share: "ACE Prestige Motors | Quality used cars, finance-ready",
    description:
      "Hand-picked used cars, fully inspected and detailed before you collect. Browse the ACE Prestige Motors showroom in Ilford or reserve online for £99, fully refundable.",
  });
}

/** ACE's home page. SKH's is the group page (app/page.tsx), so its car site starts at the stock. */
export default async function SiteHome({ params }: Props) {
  const site = pageSite(params);
  if (site.brand.key !== "ace") redirect(site.href("/stock"));
  const [vehicles, instagram] = await Promise.all([getVehicles(site, { sold: true }), getInstagramPosts(site)]);
  // The editor's group photo of the cars: drop it in public/prestige/showroom.jpg to use it.
  const groupPhoto = fs.existsSync(path.join(process.cwd(), "public", "prestige", "showroom.jpg"))
    ? "/prestige/showroom.jpg"
    : null;

  return (
    <>
      <CarNav />
      <AceHome vehicles={vehicles.filter((v) => v.status !== "SOLD")} sold={vehicles.filter((v) => v.status === "SOLD")} groupPhoto={groupPhoto} instagram={instagram} />
      <CarFooter />
      <SiteJsonLd site={site} />
    </>
  );
}
