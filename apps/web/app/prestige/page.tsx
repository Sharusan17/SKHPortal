import type { Metadata } from "next";
import PrestigeNav from "@/components/PrestigeNav";
import SiteFooter from "@/components/SiteFooter";
import PrestigeHome from "./PrestigeHome";
import { getVehicles } from "@/lib/api";
import "./prestige.css";
import "./home.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "ACE Prestige Motors — Quality used cars, finance-ready" },
  description:
    "Hand-picked used cars, fully inspected and detailed before you collect. Browse the ACE Prestige Motors showroom or reserve online for £99, fully refundable.",
};

export default async function PrestigePage() {
  const vehicles = await getVehicles();

  return (
    <>
      <PrestigeNav dark />
      <PrestigeHome vehicles={vehicles} />
      <SiteFooter brand="ace" />
    </>
  );
}
