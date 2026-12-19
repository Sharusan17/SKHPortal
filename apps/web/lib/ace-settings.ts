// ACE contact details, hours, socials and announcement: edited in the dealer kit (Website page),
// stored by the API as site settings. Anything not set uses the defaults here, so the website
// looks the same as before until something is changed.
import { ACE_ADDRESS } from "./ace";

export type AceSettings = {
  hoursWeekday: string; // e.g. "Mon–Sat 08:00–20:00"
  hoursSunday: string; // e.g. "Sun 10:00–16:00"
  phone: string; // as shown, e.g. "07398 984736"
  tel: string; // tel: link
  email: string;
  waNumber: string; // international, digits only, e.g. "447398984736"
  whatsapp: string; // wa.me link
  instagram: string;
  facebook: string; // "" hides the icon
  tiktok: string;
  youtube: string;
  announcement: string; // "" = no announcement bar
  announcementLink: string;
  address: string;
};

const DEFAULTS = {
  hours_weekday: "Mon–Sat 08:00–20:00",
  hours_sunday: "Sun 10:00–16:00",
  phone: "07398 984736",
  email: "aceprestigemotors@outlook.com",
  whatsapp: "07398 984736",
  instagram: "https://www.instagram.com/4c3prestigemotors",
  facebook: "",
  tiktok: "",
  youtube: "",
  announcement: "",
  announcement_link: "",
};

/** A UK number as typed ("07398 984736", "+44 7398...") to digits with the country code. */
export function intlNumber(n: string): string {
  const d = n.replace(/[^\d]/g, "");
  if (d.startsWith("44")) return d;
  if (d.startsWith("0")) return "44" + d.slice(1);
  return d;
}

export function toSettings(raw: Record<string, string> = {}): AceSettings {
  const v = (k: keyof typeof DEFAULTS) => {
    const x = raw[k];
    return typeof x === "string" && x.trim() !== "" ? x.trim() : DEFAULTS[k];
  };
  const phone = v("phone");
  const waNumber = intlNumber(v("whatsapp"));
  return {
    hoursWeekday: v("hours_weekday"),
    hoursSunday: v("hours_sunday"),
    phone,
    tel: `tel:${phone.replace(/[^\d+]/g, "")}`,
    email: v("email"),
    waNumber,
    whatsapp: `https://wa.me/${waNumber}`,
    instagram: v("instagram"),
    facebook: v("facebook"),
    tiktok: v("tiktok"),
    youtube: v("youtube"),
    announcement: v("announcement"),
    announcementLink: v("announcement_link"),
    address: ACE_ADDRESS,
  };
}

export const DEFAULT_SETTINGS = toSettings();

/** A WhatsApp link with the message already typed in. */
export const waLink = (s: AceSettings, text: string) => `${s.whatsapp}?text=${encodeURIComponent(text)}`;

/** "Mon–Sat 08:00–20:00" -> ["Mon–Sat", "08:00–20:00"]: label and times, for the footer's two columns. */
export function splitHours(line: string): [string, string] {
  const m = line.match(/^(.*?)\s+(\d.*|closed.*)$/i);
  return m ? [m[1], m[2]] : [line, ""];
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Opening hours for Google, read from lines like "Mon–Sat 08:00–20:00"; lines it can't read are left out. */
export function hoursForGoogle(lines: string[]) {
  const out: { "@type": string; dayOfWeek: string[]; opens: string; closes: string }[] = [];
  for (const line of lines) {
    const m = line.match(/^([A-Za-z]{3})[a-z]*(?:\s*[–-]\s*([A-Za-z]{3})[a-z]*)?\s+(\d{1,2}[:.]\d{2})\s*[–-]\s*(\d{1,2}[:.]\d{2})/);
    if (!m) continue;
    const a = DAYS.findIndex((d) => d.startsWith(m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()));
    const b = m[2] ? DAYS.findIndex((d) => d.startsWith(m[2][0].toUpperCase() + m[2].slice(1).toLowerCase())) : a;
    if (a < 0 || b < a) continue;
    const t = (x: string) => x.replace(".", ":").padStart(5, "0");
    out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: DAYS.slice(a, b + 1), opens: t(m[3]), closes: t(m[4]) });
  }
  return out;
}
