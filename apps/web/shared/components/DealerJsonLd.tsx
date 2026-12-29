import { hoursForGoogle, intlNumber, type SiteSettings } from "@/shared/lib/settings";
import { mapLink } from "@/shared/lib/brand";
import type { Site } from "@/shared/lib/site";

/** The dealer's id in the structured data, so each car can point at who sells it. */
export const dealerId = (site: Site) => `${site.url()}#dealer`;

/** Renders structured data safely (no "</script>" can break out of the tag). */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

/** The website's name for Google, which it shows above the address in results. On the home page only. */
export function SiteJsonLd({ site }: { site: Site }) {
  const { name, alsoKnownAs } = site.brand;
  return (
    <JsonLd data={{
      "@context": "https://schema.org",
      "@type": "WebSite",
      name,
      ...(alsoKnownAs ? { alternateName: alsoKnownAs } : {}),
      url: site.url("/"),
      publisher: { "@id": dealerId(site) },
    }} />
  );
}

// Business details for Google (structured data): name, address, phone, opening hours.
// Shown on every car page through the footer; Google uses it for the business panel and map results.
export default function DealerJsonLd({ site, settings: s }: { site: Site; settings: SiteSettings }) {
  const hours = hoursForGoogle(s);
  const map = mapLink(site.brand);
  return (
    <JsonLd data={{
      "@context": "https://schema.org",
      "@type": "AutoDealer",
      "@id": dealerId(site),
      name: site.brand.name,
      ...(site.brand.alsoKnownAs ? { alternateName: site.brand.alsoKnownAs } : {}),
      url: site.url(),
      logo: site.file(site.brand.logoFile),
      image: site.file(site.brand.shareImage),
      telephone: `+${intlNumber(s.phone)}`,
      email: s.email,
      address: { "@type": "PostalAddress", ...site.brand.postal },
      ...(map ? { hasMap: map } : {}),
      areaServed: { "@type": "Country", name: "United Kingdom" }, // nationwide delivery
      openingHoursSpecification: hours.regular,
      ...(hours.special.length ? { specialOpeningHoursSpecification: hours.special } : {}),
      sameAs: [s.instagram, s.facebook, s.tiktok, s.youtube].filter(Boolean),
      priceRange: "££££",
    }} />
  );
}
