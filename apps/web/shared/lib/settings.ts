// A business's contact details, hours, socials and announcement: edited in the admin (Website page),
// stored by the API as site settings. Anything not set uses the brand's defaults (sites/<name>/brand.ts).
import { SERVICES } from "@/sites/ace/autocare/services";
import type { Brand } from "./brand";

export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export const DAY_KEYS: Day[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_SHORT: Record<Day, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
const DAY_LONG: Record<Day, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

/** Each day's [open, close] ("HH:MM"), or null when closed. */
export type Week = Record<Day, [string, string] | null>;
export type ClosedDate = { date: string; note: string }; // date "YYYY-MM-DD"

export type Review = { name: string; stars: number; text: string };

export type SiteSettings = {
  week: Week;
  hoursLines: string[]; // grouped for display, e.g. ["Mon–Sat 08:00–20:00", "Sun 10:00–16:00"]
  closedDates: ClosedDate[]; // holiday closures, today onwards
  phone: string; // as shown, e.g. "07398 984736"
  tel: string; // tel: link
  email: string;
  waNumber: string; // international, digits only, e.g. "447398984736"; "" = no WhatsApp
  whatsapp: string; // wa.me link; "" hides every WhatsApp button
  instagram: string; // "" hides the icon, like the three below
  facebook: string;
  tiktok: string;
  youtube: string;
  announcement: string; // "" = no announcement bar (also "" outside its start/end dates)
  announcementLink: string;
  announcementStyle: "dark" | "cyan" | "red";
  autocare: boolean; // ACE only: whether its Autocare pages show
  autocareHidden: string[]; // services ACE has switched off there (ids in sites/ace/autocare/services.ts)
  reviews: Review[]; // real customers' reviews, in the order to show them
};

/** What a brand must bring; anything else is blank until it is set in the admin. */
export type SettingDefaults = { hours: Week; phone: string; email: string; whatsapp: string; instagram: string };

const BLANK = {
  facebook: "", tiktok: "", youtube: "",
  announcement: "", announcement_link: "", announcement_style: "dark", announcement_from: "", announcement_until: "",
  autocare: "off", autocare_hidden: "", reviews: "[]",
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function parseWeek(raw: unknown, usual: Week): Week {
  try {
    const h = typeof raw === "string" ? JSON.parse(raw) : null;
    if (!h || typeof h !== "object") return usual;
    const out = {} as Week;
    for (const d of DAY_KEYS) {
      const v = h[d];
      out[d] = Array.isArray(v) && v.length === 2 && TIME.test(v[0]) && TIME.test(v[1]) ? [v[0], v[1]] : null;
    }
    return DAY_KEYS.some((d) => out[d]) ? out : usual;
  } catch {
    return usual;
  }
}

function parseClosed(raw: unknown, today: string): ClosedDate[] {
  try {
    const list = typeof raw === "string" ? JSON.parse(raw) : [];
    return (Array.isArray(list) ? list : [])
      .filter((x) => x && typeof x.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.date >= today)
      .map((x) => ({ date: x.date, note: typeof x.note === "string" ? x.note : "" }));
  } catch {
    return [];
  }
}

/** Leaves out any review still missing its name or words (one being typed in the dealer kit's preview). */
function parseReviews(raw: string): Review[] {
  try {
    const list = JSON.parse(raw);
    return (Array.isArray(list) ? list : [])
      .filter((x) => typeof x?.name === "string" && x.name.trim() && typeof x.text === "string" && x.text.trim())
      .map((x) => ({ name: x.name.trim(), stars: Math.min(5, Math.max(1, Math.round(Number(x.stars)) || 1)), text: x.text.trim() }));
  } catch {
    return [];
  }
}

/** Days with the same hours side by side become one line: "Mon–Sat 08:00–20:00", "Sun Closed". */
export function weekLines(week: Week): string[] {
  const label = (d: Day) => (week[d] ? `${week[d]![0]}–${week[d]![1]}` : "Closed");
  const lines: string[] = [];
  let i = 0;
  while (i < DAY_KEYS.length) {
    let j = i;
    while (j + 1 < DAY_KEYS.length && label(DAY_KEYS[j + 1]) === label(DAY_KEYS[i])) j++;
    const days = i === j ? DAY_SHORT[DAY_KEYS[i]] : `${DAY_SHORT[DAY_KEYS[i]]}–${DAY_SHORT[DAY_KEYS[j]]}`;
    lines.push(`${days} ${label(DAY_KEYS[i])}`);
    i = j + 1;
  }
  return lines;
}

/** Today's date, time and weekday in the UK, whatever the visitor's or server's own clock zone. */
export function ukNow(at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const day = String(parts.weekday).toLowerCase().slice(0, 3) as Day;
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, day };
}

/** A UK number as typed ("07398 984736", "+44 7398...") to digits with the country code. */
export function intlNumber(n: string): string {
  const d = n.replace(/[^\d]/g, "");
  if (d.startsWith("44")) return d;
  if (d.startsWith("0")) return "44" + d.slice(1);
  return d;
}

export function toSettings(brand: Brand, raw: Record<string, string> = {}, at = new Date()): SiteSettings {
  const usual = { ...BLANK, ...brand.defaults };
  const v = (k: Exclude<keyof typeof usual, "hours">) => {
    const x = raw[k];
    return typeof x === "string" && x.trim() !== "" ? x.trim() : usual[k];
  };
  const phone = v("phone");
  const waNumber = intlNumber(v("whatsapp"));
  const week = parseWeek(raw.hours, usual.hours);
  const today = ukNow(at).date;
  // the announcement only shows between its start and end dates (UK dates, both days included)
  const from = v("announcement_from");
  const until = v("announcement_until");
  const showing = (!from || today >= from) && (!until || today <= until);
  const style = v("announcement_style");
  const hidden = v("autocare_hidden").split(",").filter(Boolean);
  return {
    week,
    hoursLines: weekLines(week),
    closedDates: parseClosed(raw.closed_dates, today),
    phone,
    tel: `tel:${phone.replace(/[^\d+]/g, "")}`,
    email: v("email"),
    waNumber,
    whatsapp: waNumber && `https://wa.me/${waNumber}`,
    instagram: v("instagram"),
    facebook: v("facebook"),
    tiktok: v("tiktok"),
    youtube: v("youtube"),
    announcement: showing ? v("announcement") : "",
    announcementLink: v("announcement_link"),
    announcementStyle: style === "cyan" || style === "red" ? style : "dark",
    autocare: brand.key === "ace" && v("autocare") === "on" && SERVICES.some((x) => !hidden.includes(x.id)),
    autocareHidden: hidden,
    reviews: parseReviews(v("reviews")),
  };
}

/** For error messages: the other ways to get in touch, leaving WhatsApp out when there is none. */
export const otherWays = (s: SiteSettings) => `${s.whatsapp ? "send it on WhatsApp, " : ""}or call us on ${s.phone}`;

/** A WhatsApp link with the message already typed in. */
export const waLink = (s: SiteSettings, text: string) => `${s.whatsapp}?text=${encodeURIComponent(text)}`;

/** "Mon–Sat 08:00–20:00" -> ["Mon–Sat", "08:00–20:00"]: label and times, for the footer's two columns. */
export function splitHours(line: string): [string, string] {
  const i = line.indexOf(" ");
  return i < 0 ? [line, ""] : [line.slice(0, i), line.slice(i + 1)];
}

/** Opening hours for Google: each open day, plus holiday closures as special hours. */
export function hoursForGoogle(s: SiteSettings) {
  const regular = DAY_KEYS.filter((d) => s.week[d]).map((d) => ({
    "@type": "OpeningHoursSpecification", dayOfWeek: DAY_LONG[d], opens: s.week[d]![0], closes: s.week[d]![1],
  }));
  const special = s.closedDates.map((c) => ({
    "@type": "OpeningHoursSpecification", validFrom: c.date, validThrough: c.date, opens: "00:00", closes: "00:00",
  }));
  return { regular, special };
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** "Open now · closes 20:00" or "Closed · opens 10:00 tomorrow", from the hours and closed dates (UK time). */
export function openState(s: SiteSettings, at = new Date()): { open: boolean; text: string } {
  const now = ukNow(at);
  const closure = (date: string) => s.closedDates.find((c) => c.date === date);
  const shut = closure(now.date);
  const today = shut ? null : s.week[now.day];
  if (today && mins(now.time) >= mins(today[0]) && mins(now.time) < mins(today[1])) {
    return { open: true, text: `Open now · closes ${today[1]}` };
  }
  if (today && mins(now.time) < mins(today[0])) {
    return { open: false, text: `Closed · opens ${today[0]} today` };
  }
  const why = shut ? `Closed today${shut.note ? ` (${shut.note})` : ""}` : "Closed";
  // the next day that opens, up to two weeks ahead
  for (let n = 1; n <= 14; n++) {
    const next = ukNow(new Date(at.getTime() + n * 86400000));
    const h = closure(next.date) ? null : s.week[next.day];
    if (h) return { open: false, text: `${why} · opens ${h[0]} ${n === 1 ? "tomorrow" : DAY_SHORT[next.day]}` };
  }
  return { open: false, text: why };
}
