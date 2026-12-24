import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import PrestigeNav from "@/components/PrestigeNav";
import AceFooter from "@/components/AceFooter";
import PrestigeHome from "./PrestigeHome";
import { getInstagramPosts, getVehicles } from "@/lib/api";
import "./prestige.css";
import "./home.css";
import { aceHref } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "ACE Prestige Motors | Prestige used cars in Ilford, Essex" },
  alternates: { canonical: aceHref() },
  openGraph: { title: "ACE Prestige Motors | Quality used cars, finance-ready", siteName: "ACE Prestige Motors", locale: "en_GB", type: "website" },
  twitter: { card: "summary_large_image" },
  description:
    "Hand-picked used cars, fully inspected and detailed before you collect. Browse the ACE Prestige Motors showroom or reserve online for £99, fully refundable.",
};

export default async function PrestigePage() {
  const [vehicles, instagram] = await Promise.all([getVehicles(), getInstagramPosts()]);
  // The editor's group photo of the cars: drop it in public/prestige/showroom.jpg to use it.
  const groupPhoto = fs.existsSync(path.join(process.cwd(), "public", "prestige", "showroom.jpg"))
    ? "/prestige/showroom.jpg"
    : null;

  return (
    <>
      <PrestigeNav dark />
      <PrestigeHome vehicles={vehicles} groupPhoto={groupPhoto} instagram={instagram} />
      <AceFooter />
    </>
  );
}
