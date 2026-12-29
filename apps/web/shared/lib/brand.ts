import type { SettingDefaults } from "./settings";

/** Everything that makes one business's website different from another's. One file each: sites/<name>/brand.ts. */
export type Brand = {
  key: "skh" | "ace";
  name: string; // "ACE Prestige Motors"
  short: string; // "ACE"
  spoken: string; // "Every car at ___ is hand-picked"
  /** where it is, as shown in the menu bar */
  area: string;
  /** the showroom's town; null leaves town labels out */
  town: string | null;
  /** the showroom; null hides the map, address and directions */
  address: { lines: [string, string]; text: string } | null;
  /** other names people search for it by */
  alsoKnownAs?: string[];
  /** for Google */
  postal: Record<string, string>;
  logo: { src: string; width: number; height: number };
  /** a square-ish logo file for Google */
  logoFile: string;
  icon: string;
  appleIcon?: string;
  shareImage: string;
  /** used until the business sets its own on the admin's Website page */
  defaults: SettingDefaults;
};

export const directionsTo = (b: Brand) =>
  b.address && `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${b.name}, ${b.address.text}`)}`;
export const mapOf = (b: Brand) =>
  b.address && `https://maps.google.com/maps?q=${encodeURIComponent(b.address.text)}&z=15&output=embed`;
/** The showroom on Google Maps, found by its name and address. */
export const mapLink = (b: Brand) =>
  b.address && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${b.address.text}`)}`;
