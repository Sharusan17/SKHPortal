import type { MetadataRoute } from "next";
import { getVehicles } from "@/lib/api";
import { isExample } from "@/lib/cars";
import { DIVISIONS } from "@/lib/divisions";
import { SITE_URL } from "@/lib/site";

// Every page Google should know about, including each car for sale. Rebuilt on every request,
// so new cars appear as soon as they are published from the dealer kit.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/prestige`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/prestige/stock`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/prestige/sell-your-car`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/prestige/source-a-car`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/prestige/after-sale`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/prestige/contact`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 0.6 },
    ...DIVISIONS.map((d) => ({ url: `${SITE_URL}/divisions/${d.slug}`, changeFrequency: "monthly" as const, priority: 0.4 })),
  ];
  let cars: MetadataRoute.Sitemap = [];
  try {
    // example cars are shown on the site but kept out of Google
    cars = (await getVehicles()).filter((v) => !isExample(v)).map((v) => ({
      url: `${SITE_URL}/prestige/stock/${v.slug}`,
      ...(Number.isNaN(Date.parse(v.updatedAt)) ? {} : { lastModified: new Date(v.updatedAt) }),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  } catch {
    // backend down: still serve the fixed pages
  }
  return [...pages, ...cars];
}
