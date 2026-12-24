import type { Metadata } from "next";
import { SiteProvider } from "@/shared/components/SiteProvider";
import TopBars from "@/shared/components/TopBars";
import { pageSite } from "@/shared/lib/page";
import { getSettings } from "@/shared/lib/settings-server";

type Props = { params: { site: string } };

export const dynamic = "force-dynamic";

export function generateMetadata({ params }: Props): Metadata {
  const site = pageSite(params);
  const { icon, appleIcon } = site.brand;
  return {
    metadataBase: new URL(site.file("/")),
    icons: { icon, ...(appleIcon ? { apple: appleIcon } : {}) },
    ...(site.preview ? { robots: { index: false, follow: false } } : {}),
  };
}

// Every car page of every business. `site` says whose (see shared/lib/site.ts): its settings from the admin
// (hours, contact details, socials) for all components, the announcement bar, and the owner toolbar.
export default async function SiteLayout({ params, children }: Props & { children: React.ReactNode }) {
  const site = pageSite(params);
  return (
    <SiteProvider id={site.id} settings={await getSettings(site)}>
      <TopBars />
      {children}
    </SiteProvider>
  );
}
