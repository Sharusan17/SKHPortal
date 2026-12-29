import type { Metadata } from "next";
import { headers } from "next/headers";
import NotFoundPage from "@/shared/components/NotFoundPage";
import { SiteProvider } from "@/shared/components/SiteProvider";
import TopBars from "@/shared/components/TopBars";
import { siteMeta } from "@/shared/lib/page";
import { getSettings } from "@/shared/lib/settings-server";
import { siteForHost } from "@/shared/lib/site";

export function generateMetadata(): Metadata {
  return { ...siteMeta(siteForHost(headers().get("host"))), title: { absolute: "Page not found" }, robots: { index: false } };
}

// An address that isn't a page: shown in the look of whichever business's domain it was opened on.
export default async function NotFound() {
  const site = siteForHost(headers().get("host"));
  return (
    <SiteProvider id={site.id} settings={await getSettings(site)}>
      <TopBars />
      <NotFoundPage />
    </SiteProvider>
  );
}
