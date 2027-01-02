import { Router, type Response } from "express";
import { storedSettings } from "../alerts";
import type { Site } from "../businesses";
import { fromDetails, fromMot, suggest, type Car } from "../carAdvice";
import { findSaved, paidToday, recordCost, saveAnswer, type Found, type Saved } from "../savedLookups";
import { asReply, costOf, DEFAULT_URL, find, NO_PAYMENT, toSave, visitor } from "./instantValuation";
import { cleanReg } from "./vehicleLookup";

// "Find my car" on ACE's Autocare booking form: the car behind a reg, and what may be worth booking for it.
// From Vehicle Data Global, paid for only when a customer presses the button: the MOT history (about 6p + VAT),
// and the DVLA record too (about 15p + VAT) for a car with no MOT yet. Anything already saved, here or in the
// dealer kit, is used first. Only ACE has it, and only while it's switched on in the admin.
//
// Settings (Railway): VDG_API_KEY, as for the instant price. Optional: AUTOCARE_LOOKUP_DAILY_CAP, the most paid
// lookups a day across all visitors (default 50); VDG_API_URL, VDG_MOT_PACKAGE, VDG_CHECK_PACKAGE.

const router = Router();

const env = (k: string) => process.env[k]?.trim() || "";
const dailyCap = () => (/^\d+$/.test(env("AUTOCARE_LOOKUP_DAILY_CAP")) ? Number(env("AUTOCARE_LOOKUP_DAILY_CAP")) : 50);
const PACKAGE = { mot: () => env("VDG_MOT_PACKAGE") || "MotHistoryDetails", check: () => env("VDG_CHECK_PACKAGE") || "VehicleDetails" };
type Kind = keyof typeof PACKAGE;

const PER_HOUR = 5; // cars a visitor can have looked up (and paid for) in an hour
const HOUR = 60 * 60 * 1000;
const KEEP = 30; // days an MOT history, or nothing on record, is used again
const OK = [0, 1, 21, 24, 25], NONE = [2, 14, 26], RETAINED = 21; // as in instantValuation.ts

const hits = new Map<string, number[]>();
const busy = new Map<string, Promise<Result>>(); // one lookup at a time for a car: a second press shares it
let day = "", spent = 0;

export const ukToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

type Result = { car: Car } | { error: "not_found" | "busy" | "unavailable" };
class Stop extends Error { constructor(readonly error: "busy" | "unavailable") { super(error); } }

async function on(site: Site | undefined): Promise<boolean> {
  if (!env("VDG_API_KEY") || site?.look !== "ace") return false;
  try {
    const s = await storedSettings(site);
    return s.autocare === "on" && s.autocare_lookup !== "off";
  } catch {
    return false; // can't tell, so don't spend
  }
}

/** A visitor's turn to pay for a car. */
function allowed(who: string) {
  const now = Date.now();
  const recent = (hits.get(who) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= PER_HOUR) return false;
  if (hits.size > 5000) hits.clear();
  hits.set(who, [...recent, now]);
  return true;
}

const codeOf = (o: unknown) => {
  const c = o && typeof o === "object" ? (o as Record<string, unknown>).StatusCode : undefined;
  return typeof c === "number" ? c : null;
};

/** The results in a saved answer; null if there was nothing, or they're for the last car that wore the plate. */
function resultsOf(saved: Saved): Record<string, unknown> | null {
  const body = asReply(saved);
  const results = find(body, "Results");
  return !results || typeof results !== "object" || body.ResponseInformation.StatusCode === RETAINED ? null : results as Record<string, unknown>;
}
const docOf = (results: Record<string, unknown> | null, name: string) => {
  const d = results?.[name], code = codeOf(d);
  return d && typeof d === "object" && (code === null || OK.includes(code)) ? d : null;
};

/** Pays for one lookup and saves the answer. Throws Stop when there's no answer to be had today. */
async function buy(site: Site | undefined, kind: Kind, reg: string): Promise<Saved> {
  // the record outlives a restart; the count in memory covers one that isn't recorded yet
  const recorded = await paidToday(site, ["mot", "check"]);
  // nothing may wait between here and spent++, or presses at the same moment could all pass the limit
  const today = ukToday();
  if (day !== today) { day = today; spent = 0; }
  spent = Math.max(spent, recorded);
  if (spent >= dailyCap()) throw new Stop("busy");
  spent++;
  const url = new URL(env("VDG_API_URL") || DEFAULT_URL);
  url.searchParams.set("ApiKey", env("VDG_API_KEY"));
  url.searchParams.set("PackageName", PACKAGE[kind]());
  url.searchParams.set("Vrm", reg);
  const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  const body: unknown = await r.json().catch(() => null);
  const code = codeOf(find(body, "ResponseInformation")), paid = costOf(body);
  const none = code !== null && NONE.includes(code);
  const good = none || (r.ok && code !== null && OK.includes(code) && !!find(body, "Results"));
  if (good || paid) await recordCost(site, reg, paid, kind);
  if (!good) {
    if (code === NO_PAYMENT) spent = Math.max(0, spent - 1); // nothing was charged
    console.error(`Autocare car lookup failed: HTTP ${r.status}, Vehicle Data Global code ${code ?? "none"}`
      + (code === NO_PAYMENT ? " (couldn't take payment: top up the account)" : ""));
    throw new Stop("unavailable");
  }
  const answer = none ? `Vehicle Data Global has nothing for ${reg}.` : toSave(body, reg);
  await saveAnswer(site, kind, reg, null, answer);
  return answer;
}

/** Whether a saved MOT history will do: for a month, and after that until the next test could have been taken. */
export function motStillGood(saved: Found, today: string): boolean {
  const age = (Date.parse(today) - Date.parse(saved.at.slice(0, 10))) / 86400000;
  if (age <= KEEP) return true;
  const due = fromMot(docOf(resultsOf(saved.reply), "MotHistoryDetails"))?.motDue;
  return !!due && (Date.parse(due) - Date.parse(today)) / 86400000 > KEEP;
}

async function look(site: Site | undefined, reg: string, who: string): Promise<Result> {
  let asked = false;
  const pay = (kind: Kind) => {
    if (!asked && !allowed(who)) throw new Stop("busy");
    asked = true;
    return buy(site, kind, reg);
  };
  const today = ukToday();
  // the dealer kit's full history check holds both documents, so it will do for either
  const history = await findSaved(site, reg, "history");
  const use = (row: Found | null, name: string) => (row && docOf(resultsOf(row.reply), name) ? row : null);

  let row = await findSaved(site, reg, "mot");
  const other = use(history, "MotHistoryDetails");
  if (other && (!row || other.at > row.at)) row = other;
  if (row && !motStillGood(row, today)) row = null;
  if (row) await recordCost(site, reg, 0, "mot", true);
  const mot = row?.reply ?? await pay("mot");
  if (typeof mot !== "string" && mot.retained) return { error: "not_found" };
  const car = fromMot(docOf(resultsOf(mot), "MotHistoryDetails"));
  if (car) return { car };

  const kept = (r: Found | null) => r && (docOf(resultsOf(r.reply), "VehicleDetails") || (Date.parse(today) - Date.parse(r.at.slice(0, 10))) / 86400000 <= KEEP) ? r : null;
  const record = use(history, "VehicleDetails") ?? kept(await findSaved(site, reg, "check"));
  if (record) await recordCost(site, reg, 0, "check", true);
  const details = resultsOf(record?.reply ?? await pay("check"));
  const found = docOf(details, "VehicleDetails") ? fromDetails(details) : null;
  return found ? { car: found } : { error: "not_found" };
}

const siteIn = (res: Response) => res.locals.site as Site | undefined;

// GET /api/autocare-car: is "Find my car" switched on?
router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ enabled: await on(siteIn(res)) });
});

// POST /api/autocare-car { reg } -> { reg, name, colour, fuel, year, motDue, lastMot, suggestions } or { error }
router.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const site = siteIn(res);
  if (!(await on(site))) return res.status(503).json({ error: "off" });
  const reg = cleanReg(req.body?.reg);
  // they charge for failed lookups too, so it has to look like a reg
  if (!reg || !/[A-Z]/.test(reg) || !/\d/.test(reg)) return res.status(400).json({ error: "invalid" });
  const going = busy.get(reg) ?? look(site, reg, visitor(req)).catch((err): Result => {
    if (err instanceof Stop) return { error: err.error };
    console.error("Autocare car lookup error:", err instanceof Error ? err.name : "unknown"); // never the address: it holds the key
    return { error: "unavailable" };
  }).finally(() => busy.delete(reg));
  busy.set(reg, going);
  const r = await going;
  if ("error" in r) return res.status({ not_found: 404, busy: 429, unavailable: 502 }[r.error]).json({ error: r.error });
  const { name, colour, fuel, year, motDue, lastMot } = r.car;
  res.json({ reg, name, colour, fuel, year, motDue, suggestions: suggest(r.car, ukToday()),
    lastMot: lastMot && { date: lastMot.date, miles: lastMot.miles, passed: lastMot.passed } });
});

export default router;
