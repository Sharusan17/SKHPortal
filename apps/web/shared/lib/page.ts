import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteNamed, type Site } from "./site";

/** The site a page in app/site/[site] is being shown for; an unknown one is a page that doesn't exist. */
export function pageSite(params: { site: string }): Site {
  return siteNamed(params.site) ?? notFound();
}

const shareImage = (site: Site) => ({ url: site.file(site.brand.shareImage), width: 1200, height: 630, alt: site.brand.name });

/** Title, description, Google address and share preview for one page of a site. */
export function pageMeta(site: Site, path: string, m: {
  title: string; description: string; share?: string; images?: { url: string; width: number; height?: number; alt: string }[];
}): Metadata {
  const images = m.images ?? [shareImage(site)];
  const share = m.share ?? m.title;
  return {
    title: { absolute: m.title },
    description: m.description,
    alternates: { canonical: site.url(path) },
    openGraph: { title: share, description: m.description, siteName: site.brand.name, locale: "en_GB", type: "website", images },
    twitter: { card: "summary_large_image", title: share, description: m.description, images: images.map((i) => i.url) },
  };
}
