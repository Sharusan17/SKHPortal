import type { Brand } from "@/shared/lib/brand";

export const SKH: Brand = {
  key: "skh",
  name: "SKH Inc",
  short: "SKH",
  spoken: "SKH",
  area: "Lancashire",
  // SKH's car showroom address isn't known yet: fill these in and the map, address and directions appear.
  town: null,
  address: null,
  postal: { addressRegion: "Lancashire", addressCountry: "GB" },
  logo: { src: "/skh/wordmark.png", width: 600, height: 133 },
  logoFile: "/logos/skh.png",
  icon: "/skh/icon.svg",
  shareImage: "/skh/share.png",
  partOf: null,
  // the same details as the group site's footer; WhatsApp and Instagram stay hidden until they are set
  defaults: {
    hours: {
      mon: ["08:00", "18:00"], tue: ["08:00", "18:00"], wed: ["08:00", "18:00"], thu: ["08:00", "18:00"],
      fri: ["08:00", "18:00"], sat: ["08:00", "18:00"], sun: ["10:00", "16:00"],
    },
    phone: "07398 984736",
    email: "info@skhinc.co.uk",
    whatsapp: "",
    instagram: "",
  },
};
