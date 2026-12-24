import { ACE_ADDRESS } from "@/lib/ace";
import { DEFAULT_SETTINGS, hoursForGoogle, intlNumber, type AceSettings } from "@/lib/ace-settings";
import { absolute, aceHref, SITE_URL } from "@/lib/site";

// Business details for Google (structured data): name, address, phone, opening hours.
// Shown on every ACE page through the footer; Google uses it for the business panel and map results.
export const ACE_BUSINESS_ID = absolute(aceHref("#dealer"));

export function aceBusiness(s: AceSettings = DEFAULT_SETTINGS) {
  const hours = hoursForGoogle(s);
  return {
    "@type": "AutoDealer",
    "@id": ACE_BUSINESS_ID,
    name: "ACE Prestige Motors",
    url: absolute(aceHref()),
    logo: `${SITE_URL}/logos/ace-dark.svg`,
    image: `${SITE_URL}/prestige/opengraph-image.png`,
    telephone: `+${intlNumber(s.phone)}`,
    email: s.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: ACE_ADDRESS.split(", Ilford")[0],
      addressLocality: "Ilford",
      addressRegion: "Essex",
      postalCode: "IG6 3UJ",
      addressCountry: "GB",
    },
    openingHoursSpecification: hours.regular,
    ...(hours.special.length ? { specialOpeningHoursSpecification: hours.special } : {}),
    sameAs: [s.instagram, s.facebook, s.tiktok, s.youtube].filter(Boolean),
    priceRange: "££££",
  };
}

/** Renders structured data safely (no "</script>" can break out of the tag). */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export default function AceJsonLd({ settings }: { settings?: AceSettings }) {
  return <JsonLd data={{ "@context": "https://schema.org", ...aceBusiness(settings) }} />;
}
