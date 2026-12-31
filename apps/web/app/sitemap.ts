import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getVehicles } from "@/shared/lib/api";
import { isExample } from "@/shared/lib/cars";
import { siteForHost } from "@/shared/lib/site";
import { getSettings } from "@/shared/lib/settings-server";
import { offered, pagePath } from "@/sites/ace/autocare/data";
import { DIVISIONS } from "@/sites/skh/divisions";

// Every page Google should know about on this domain, including each car for sale. Rebuilt on every
// request, so new cars appear as soon as they are published from the admin.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const site = siteForHost(headers().get("host"));
  const group: MetadataRoute.Sitemap = site.id === "ace" ? [] : [
    { url: site.file("/"), changeFrequency: "monthly", priority: 0.6 },
    ...DIVISIONS.map((d) => ({ url: site.file(`/divisions/${d.slug}`), changeFrequency: "monthly" as const, priority: 0.4 })),
  ];
  const { autocare, autocareHidden } = await getSettings(site);
  const care = offered(autocareHidden);
  const autocarePages = !autocare || !care.groups.length ? [] : ["", "services", "book", ...care.pages.map((p) => p.slug), ...care.makes.map((m) => m.slug)];
  const pages: MetadataRoute.Sitemap = [
    // SKH's home page is the group page, already listed
    ...(site.id === "skh" ? [] : [{ url: site.url(), lastModified: now, changeFrequency: "daily" as const, priority: 1 }]),
    { url: site.url("/stock"), lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: site.url("/sell-your-car"), changeFrequency: "monthly", priority: 0.7 },
    { url: site.url("/source-a-car"), changeFrequency: "monthly", priority: 0.7 },
    { url: site.url("/after-sale"), changeFrequency: "monthly", priority: 0.5 },
    { url: site.url("/contact"), changeFrequency: "monthly", priority: 0.6 },
    ...autocarePages.map((slug) => ({ url: site.url(pagePath(slug)), changeFrequency: "monthly" as const, priority: slug ? 0.6 : 0.8 })),
    ...group,
  ];
  let cars: MetadataRoute.Sitemap = [];
  try {
    // example cars are shown on the site but kept out of Google
    cars = (await getVehicles(site)).filter((v) => !isExample(v)).map((v) => ({
      url: site.url(`/stock/${v.slug}`),
      ...(Number.isNaN(Date.parse(v.updatedAt)) ? {} : { lastModified: new Date(v.updatedAt) }),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  } catch {
    // backend down: still serve the fixed pages
  }
  return [...pages, ...cars];
}
