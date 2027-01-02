// What a customer booking Autocare is shown about their car, and what may be worth having looked at, from a
// Vehicle Data Global reply. Nothing here makes a lookup. Every suggestion gives its reason, and says no more
// than the car's record does.

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []) as Obj[];
const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const day = (v: unknown) => /^\d{4}-\d{2}-\d{2}/.exec(text(v))?.[0] ?? null;

export type Test = { date: string; miles: number | null; passed: boolean; notes: string[]; failures: string[] }; // notes: advisories
export type Car = {
  name: string; colour: string; fuel: string; year: number | null;
  motDue: string | null; // YYYY-MM-DD
  lastMot: Test | null;
  milesAYear: number | null;
};
export type Suggestion = { id: string; why: string }; // id: a service in apps/web/sites/ace/autocare/services.ts

/** "PORSCHE 911 CARRERA 4S" -> "Porsche 911 Carrera 4S": short words and ones with numbers in stay as they are. */
const nice = (s: string) => s.split(" ").map((w) => (w.length <= 3 || /\d/.test(w) ? w
  : w.toLowerCase().replace(/(^|[-/])\S/g, (c) => c.toUpperCase()))).join(" ");
const plain = (s: string) => s.toLowerCase().replace(/(^|[\s-/])\S/g, (c) => c.toUpperCase());

function milesOf(reading: unknown, unit: unknown): number | null {
  const digits = String(reading ?? "").replace(/[,\s]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  return text(unit).toLowerCase().startsWith("k") ? Math.round(Number(digits) * 0.621371) : Number(digits);
}

/** MOT wording without the manual's section numbers at the end: "Tyre worn (5.2.3 (e))" -> "Tyre worn". */
const note = (s: string) => s.replace(/\s*[([]\s*\d+(\.\d+)+[\s\S]*$/, "").replace(/[.\s]+$/, "").slice(0, 140);

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** The car from its MOT history, or null if the reply doesn't say what it is. */
export function fromMot(mot: unknown): Car | null {
  const m = obj(mot);
  const name = nice([text(m.Make), text(m.Model)].filter(Boolean).join(" "));
  if (!text(m.Make)) return null;
  const tests = list(m.MotTestDetailsList)
    // a retest can carry the same time as the fail it follows: the pass comes after it
    .sort((a, b) => text(a.TestDate).localeCompare(text(b.TestDate)) || Number(!!a.TestPassed) - Number(!!b.TestPassed))
    .flatMap((t): (Test & { expiry: string | null })[] => {
      const date = day(t.TestDate);
      if (!date) return [];
      const passed = t.TestPassed === true;
      const said = (advice: boolean) => [...new Set(list(t.AnnotationList)
        .filter((a) => /^(ADVISORY|MINOR)$/i.test(text(a.Type)) === advice).map((a) => note(text(a.Text))).filter(Boolean))];
      return [{ date, miles: milesOf(t.OdometerReading, t.OdometerUnit), passed, notes: said(true), failures: passed ? [] : said(false), expiry: day(t.ExpiryDate) }];
    });
  const last = tests.at(-1);
  const first = tests.find((t) => t.miles !== null && last && daysBetween(t.date, last.date) >= 300);
  const years = first && last ? daysBetween(first.date, last.date) / 365 : 0;
  const ayear = first && last?.miles ? Math.round((last.miles - first.miles!) / years / 1000) * 1000 : 0;
  return {
    name, colour: plain(text(m.Colour)), fuel: plain(text(m.FuelType)),
    year: Number(day(m.FirstUsedDate)?.slice(0, 4)) || null,
    motDue: day(m.MotDueDate) ?? [...tests].reverse().find((t) => t.expiry)?.expiry ?? null,
    lastMot: last ? { date: last.date, miles: last.miles, passed: last.passed, notes: last.notes, failures: last.failures } : null,
    milesAYear: ayear > 0 ? ayear : null,
  };
}

/** The car from its DVLA record: for one with no MOT yet. */
export function fromDetails(results: unknown): Car | null {
  const v = obj(obj(results).VehicleDetails), id = obj(v.VehicleIdentification);
  const make = text(id.DvlaMake);
  if (!make) return null;
  return {
    name: nice([make, text(id.DvlaModel)].filter(Boolean).join(" ")),
    colour: plain(text(obj(obj(v.VehicleHistory).ColourDetails).CurrentColour)), fuel: plain(text(id.DvlaFuelType)),
    year: Number(id.YearOfManufacture) || Number((day(id.DateFirstRegisteredInUk) ?? "").slice(0, 4)) || null,
    motDue: null, lastMot: null, milesAYear: null,
  };
}

// MOT wording -> the service that deals with it
const WORDS: [id: string, rx: RegExp][] = [
  ["brakes", /\bbrak(e|es|ing)\b/i],
  ["tyres", /\btyres?\b/i],
  ["suspension", /suspension|shock absorber|\bsprings?\b|ball joint|\bbush(es)?\b|wishbone|steering|track rod|anti-?roll|drop link|wheel bearing/i],
  ["headlights", /(head ?lamp|head ?light)s?\b.*(lens|discolou?r|cloud|haz[ey]|oxid|deteriorat)|lens.*(head ?lamp|head ?light)/i],
  ["diagnostics", /warning (lamp|light)|malfunction|engine management|emissions?\b/i],
  ["servicing", /\boil\b|exhaust|coolant/i],
];
const MOT_SOON = 60; // days
const MOST = 5;

const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const month = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** What may be worth booking, most useful first. `today` is the UK date. */
export function suggest(car: Car, today: string): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (id: string, why: string) => { if (!out.some((s) => s.id === id)) out.push({ id, why }); };
  const due = car.motDue && daysBetween(today, car.motDue);
  if (car.motDue && typeof due === "number" && due <= MOT_SOON) {
    add("mot", due < 0 ? `The record shows its MOT ran out on ${long(car.motDue)}.` : `Its MOT is due by ${long(car.motDue)}.`);
  }
  const last = car.lastMot;
  if (last) {
    const failed = `It failed its MOT in ${month(last.date)} for`, noted = `Its MOT in ${month(last.date)} noted`;
    const points = [...last.failures.map((n) => [failed, n]), ...last.notes.map((n) => [noted, n])];
    let other = "";
    for (const [lead, n] of points) {
      const ids = WORDS.filter(([, rx]) => rx.test(n)).map(([id]) => id);
      if (!ids.length) other ||= `${lead}: “${n}”.`;
      for (const id of ids) add(id, `${lead}: “${n}”.`);
    }
    if (other) add("mot", other);
  }
  const age = car.year ? Number(today.slice(0, 4)) - car.year : null;
  const electric = /^(battery |pure )?electric(ity)?$/i.test(car.fuel);
  if (age !== null && age >= 2 && !electric) {
    const miles = last?.miles ? `It had done ${last.miles.toLocaleString("en-GB")} miles by its last MOT${car.milesAYear ? `, about ${car.milesAYear.toLocaleString("en-GB")} a year` : ""}. ` : "";
    add("servicing", `${miles}Worth booking if it hasn’t been serviced in the last year.`);
  }
  if (age !== null && age <= 1) add("ppf-front", "It’s nearly new, which is the best time to protect the paint from stone chips.");
  if (age !== null && age >= 10) add("headlights", "Headlights often turn cloudy on cars over ten years old. Worth a look.");
  return out.slice(0, MOST);
}
