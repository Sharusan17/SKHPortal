import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { siteNamed, type Site } from "./site";

/** The site a page in app/site/[site] is being shown for; an unknown one is a page that doesn't exist. */
export function pageSite(params: { site: string }): Site {
  return siteNamed(params.site) ?? notFound();
}

/** Proves to Google Search Console that ACE's site is ours. Takes the code, or the whole tag Google gives. */
const aceGoogleCode = () => {
  const given = (process.env.ACE_GOOGLE_VERIFICATION ?? "").trim();
  return given.match(/content=["']([^"']+)/)?.[1] ?? given;
};

/** What a page shows when it sets nothing itself, in place of the SKH group's from app/layout.tsx. */
export function siteMeta(site: Site): Metadata {
  const { name, area, icon, appleIcon } = site.brand;
  const description = `Used cars from ${name}, ${area}.`;
  const code = site.id === "ace" ? aceGoogleCode() : "";
  return {
    metadataBase: new URL(site.file("/")),
    title: { absolute: name },
    description,
    openGraph: { title: name, description, siteName: name, locale: "en_GB", type: "website" },
    ...(code ? { verification: { google: code } } : {}),
    icons: { icon, ...(appleIcon ? { apple: appleIcon } : {}) },
  };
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
