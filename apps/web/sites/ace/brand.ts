import type { Brand } from "@/shared/lib/brand";

export const ACE: Brand = {
  key: "ace",
  name: "ACE Prestige Motors",
  short: "ACE",
  spoken: "ACE Prestige",
  area: "Ilford, Essex",
  town: "Ilford",
  address: { lines: ["Unit E1 11, 17 Fowler Rd", "Ilford, IG6 3UJ"], text: "Unit E1 11, 17 Fowler Rd, Ilford, IG6 3UJ" },
  postal: {
    streetAddress: "Unit E1 11, 17 Fowler Rd", addressLocality: "Ilford", addressRegion: "Essex", postalCode: "IG6 3UJ", addressCountry: "GB",
  },
  logo: { src: "/logos/ace-logo.webp", width: 420, height: 174 },
  logoFile: "/logos/ace-logo.png",
  icon: "/prestige/icon.png",
  appleIcon: "/prestige/apple-icon.png",
  shareImage: "/prestige/opengraph-image.png",
  partOf: { name: "SKH Inc", href: "https://www.skhinc.co.uk" },
  defaults: {
    hours: {
      mon: ["08:00", "20:00"], tue: ["08:00", "20:00"], wed: ["08:00", "20:00"], thu: ["08:00", "20:00"],
      fri: ["08:00", "20:00"], sat: ["08:00", "20:00"], sun: ["10:00", "16:00"],
    },
    phone: "07398 984736",
    email: "aceprestigemotors@outlook.com",
    whatsapp: "07398 984736",
    instagram: "https://www.instagram.com/4c3prestigemotors",
  },
};
