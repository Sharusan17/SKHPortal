import { hoursForGoogle, intlNumber, type SiteSettings } from "@/shared/lib/settings";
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

// Business details for Google (structured data): name, address, phone, opening hours.
// Shown on every car page through the footer; Google uses it for the business panel and map results.
export default function DealerJsonLd({ site, settings: s }: { site: Site; settings: SiteSettings }) {
  const hours = hoursForGoogle(s);
  return (
    <JsonLd data={{
      "@context": "https://schema.org",
      "@type": "AutoDealer",
      "@id": dealerId(site),
      name: site.brand.name,
      url: site.url(),
      logo: site.file(site.brand.logoFile),
      image: site.file(site.brand.shareImage),
      telephone: `+${intlNumber(s.phone)}`,
      email: s.email,
      address: { "@type": "PostalAddress", ...site.brand.postal },
      openingHoursSpecification: hours.regular,
      ...(hours.special.length ? { specialOpeningHoursSpecification: hours.special } : {}),
      sameAs: [s.instagram, s.facebook, s.tiktok, s.youtube].filter(Boolean),
      priceRange: "££££",
    }} />
  );
}
