import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { siteForHost } from "@/shared/lib/site";

export const dynamic = "force-dynamic"; // one per domain

export default function robots(): MetadataRoute.Robots {
  const site = siteForHost(headers().get("host"));
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/admin/"] },
    sitemap: site.file("/sitemap.xml"),
    host: new URL(site.file("/")).origin,
  };
}
