import { ACE_ADDRESS, ACE_EMAIL, ACE_INSTAGRAM, ACE_PHONE } from "@/lib/ace";
import { SITE_URL } from "@/lib/site";

// Business details for Google (structured data): name, address, phone, opening hours.
// Shown on every ACE page through the footer; Google uses it for the business panel and map results.
export const ACE_BUSINESS = {
  "@type": "AutoDealer",
  "@id": `${SITE_URL}/prestige#dealer`,
  name: "ACE Prestige Motors",
  url: `${SITE_URL}/prestige`,
  logo: `${SITE_URL}/logos/ace-logo-square.jpg`,
  image: `${SITE_URL}/prestige/opengraph-image.png`,
  telephone: `+44${ACE_PHONE.replace(/\s/g, "").slice(1)}`,
  email: ACE_EMAIL,
  address: {
    "@type": "PostalAddress",
    streetAddress: ACE_ADDRESS.split(", Ilford")[0],
    addressLocality: "Ilford",
    addressRegion: "Essex",
    postalCode: "IG6 3UJ",
    addressCountry: "GB",
  },
  openingHoursSpecification: [
    { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], opens: "08:00", closes: "20:00" },
    { "@type": "OpeningHoursSpecification", dayOfWeek: "Sunday", opens: "10:00", closes: "16:00" },
  ],
  sameAs: [ACE_INSTAGRAM],
  priceRange: "££££",
};

/** Renders structured data safely (no "</script>" can break out of the tag). */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export default function AceJsonLd() {
  return <JsonLd data={{ "@context": "https://schema.org", ...ACE_BUSINESS }} />;
}
