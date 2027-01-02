import { Router, type Request } from "express";
import type { Site } from "../businesses";
import { findValue, recordCost, saveValue, type Saved } from "../savedLookups";
import { cleanReg } from "./vehicleLookup";

// Instant price range for "Sell your car", from Vehicle Data Global's valuation (pay as you go, about 20p + VAT
// a lookup). The key lives only here, in VDG_API_KEY on Railway; without it the website skips the price.
//
// Settings (Railway, all optional apart from the key):
//   INSTANT_VALUE_FIGURE   one end of the range the customer sees (default PartExchange)
//   INSTANT_VALUE_LOW      the other end (default "Auction,TradeAverage": whichever is lower)
//   INSTANT_VALUE_DEDUCT   pounds taken off both (default 0)
//   INSTANT_VALUE_DAILY_CAP  most paid lookups a day across all visitors (default 100)
//   VDG_API_URL, VDG_VALUATION_PACKAGE, VDG_MILEAGE_PARAM  as in the dealer kit
// A value from the last 30 days at about the same mileage is used again without paying, whether it was looked up
// here or in the dealer kit (savedLookups.ts). Answers are kept in memory for the day too.

const router = Router();

export const DEFAULT_URL = "https://uk.api.vehicledataglobal.com/r2/lookup";
const env = (k: string) => process.env[k]?.trim() || "";
const key = () => env("VDG_API_KEY");
const figureKey = () => env("INSTANT_VALUE_FIGURE") || "PartExchange";
const lowKeys = () => (env("INSTANT_VALUE_LOW") || "Auction,TradeAverage").split(",").map((k) => k.trim()).filter(Boolean);
const deduct = () => Math.max(0, Number(env("INSTANT_VALUE_DEDUCT")) || 0);
const dailyCap = () => Math.max(0, Number(env("INSTANT_VALUE_DAILY_CAP")) || 100);

const LIMIT = 5; // paid lookups per visitor per hour
const HOUR = 60 * 60 * 1000;

const hits = new Map<string, number[]>();
let day = "";
let spentToday = 0;
// null offer = no value; low = the bottom of the range (null: only one figure came back); car = its make and model
type Answer = { offer: number | null; low: number | null; car: string | null };
const cache = new Map<string, Answer>(); // by reg|miles, today only

const today = () => new Date().toISOString().slice(0, 10);
function newDay() {
  const d = today();
  if (d !== day) {
    day = d;
    spentToday = 0;
    cache.clear();
  }
}

/** The first value stored under `name` (any letter case) anywhere in a JSON reply (exported for tests). */
export function find(obj: unknown, name: string): unknown {
  const want = name.toLowerCase();
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const hit = find(v, name);
      if (hit !== undefined) return hit;
    }
  } else if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      if (k.toLowerCase() === want && v !== null && v !== "") return v;
    }
    for (const v of Object.values(obj)) {
      const hit = find(v, name);
      if (hit !== undefined) return hit;
    }
  }
  return undefined;
}

/** One of the customer's prices from a VDG reply: the chosen figure less the deduction, rounded down to £10. */
export function offerFrom(body: unknown, figure: string, less: number): number | null {
  const figs = find(body, "ValuationFigures");
  if (!figs || typeof figs !== "object") return null;
  const entry = Object.entries(figs as Record<string, unknown>).find(([k]) => k.toLowerCase() === figure.toLowerCase());
  const v = entry ? Number(entry[1]) : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  const offer = Math.floor((v - less) / 10) * 10;
  return offer > 0 ? offer : null;
}

export type Ends = { figure: string; lows: string[] }; // one end of the range, and what the other end is the lowest of

/** Both ends of the customer's range, lowest first whichever figure that is; low is null with only one price to show. */
export function rangeFrom(body: unknown, { figure, lows }: Ends, less: number): { offer: number; low: number | null } | null {
  const prices = (names: string[]) => names.map((f) => offerFrom(body, f, less)).filter((v): v is number => v !== null);
  const got = [...prices([figure]), ...prices(lows).sort((a, b) => a - b).slice(0, 1)];
  if (!got.length) return null;
  const offer = Math.max(...got), low = Math.min(...got);
  return { offer, low: low < offer ? low : null };
}

/** The car's make and model as VDG describes it ("Audi A3 Sportback 35 TFSI S Line"), or null. */
export function carFrom(doc: unknown): string | null {
  const name = find(doc, "VehicleDescription");
  return typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, 120) || null : null;
}

const OK_CODES = [0, 1, 21, 24, 25]; // there may be a price, perhaps with a warning
const NONE_CODES = [2, 14, 26]; // nothing on record for this reg (same lists as the dealer kit)
const RETAINED = 21; // the plate is on retention: the details are for the last car that wore it
export const NO_PAYMENT = 3; // the account is out of credit

/**
 * What a VDG reply means (exported for tests): a price; "none", a real "no value" worth remembering for
 * the day; or "failed" (no credit, a key or supplier problem), which must be tried again next time.
 */
export function readReply(status: number, body: unknown, ends: Ends, less: number):
  { kind: "offer"; offer: number; low: number | null; car: string | null } | { kind: "none"; car: string | null } | { kind: "failed"; code: number | null } {
  const code = (o: unknown) => {
    const c = o && typeof o === "object" ? (o as Record<string, unknown>).StatusCode : undefined;
    return typeof c === "number" ? c : null;
  };
  // their own code says more than the HTTP status, so it comes first
  const main = code(find(body, "ResponseInformation"));
  if (main !== null && NONE_CODES.includes(main)) return { kind: "none", car: null };
  if (main !== null && !OK_CODES.includes(main)) return { kind: "failed", code: main };
  if (status < 200 || status >= 300) return { kind: "failed", code: main };
  const results = find(body, "Results");
  // Never offer money for what may be another car: the team values this one. The warning may sit on the
  // reply or on only one of its documents.
  const docs = results && typeof results === "object" ? Object.values(results) : [];
  if (main === RETAINED || docs.some((d) => code(d) === RETAINED)) return { kind: "none", car: null };
  // the reply can be fine while the valuation inside it failed
  const doc = find(results, "ValuationDetails");
  const inner = code(doc);
  if (inner !== null && NONE_CODES.includes(inner)) return { kind: "none", car: carFrom(doc) };
  if (!doc || (inner !== null && !OK_CODES.includes(inner))) return { kind: "failed", code: inner };
  const range = rangeFrom(doc, ends, less);
  const car = carFrom(doc);
  return range ? { kind: "offer", ...range, car } : { kind: "none", car };
}

const codeOf = (o: unknown) => (o && typeof o === "object" ? (o as Record<string, unknown>).StatusCode : undefined);

/** A reply as the dealer kit saves it. */
export function toSave(body: unknown, reg: string): Saved {
  const results = find(body, "Results");
  if (!results || typeof results !== "object") return `Vehicle Data Global has nothing for ${reg}.`;
  const codes = [codeOf(find(body, "ResponseInformation")), ...Object.values(results).map(codeOf)];
  return { results, retained: codes.includes(RETAINED), doubt: codes.includes(24) };
}

/** A saved reply, back in the shape Vehicle Data Global sends. */
export const asReply = (saved: Saved) => (typeof saved === "string" ? { ResponseInformation: { StatusCode: NONE_CODES[0] } }
  : { ResponseInformation: { StatusCode: saved.retained ? RETAINED : 0 }, Results: saved.results });

/** What a lookup cost in pounds, less any refund, or null if the reply doesn't say (as _billing in lookups.py). */
export function costOf(body: unknown): number | null {
  const b = find(body, "BillingInformation") as Record<string, unknown> | undefined;
  const cost = typeof b?.TransactionCost === "number" ? b.TransactionCost : null;
  if (cost === null) return null;
  if (b?.BillingResult != null && b.BillingResult !== 0 && b.BillingResult !== 50) return 0;
  return Math.max(0, Math.round((cost - Math.abs(Number(b?.RefundAmount) || 0)) * 1e4) / 1e4);
}

export function cleanMiles(raw: unknown): number | null {
  const n = Number(String(raw ?? "").replace(/[,\s]/g, ""));
  return Number.isInteger(n) && n >= 0 && n <= 500_000 ? n : null;
}

export function visitor(req: Request) {
  const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  return fwd || req.socket.remoteAddress || "unknown";
}

function allowed(who: string) {
  const now = Date.now();
  const recent = (hits.get(who) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= LIMIT) {
    hits.set(who, recent);
    return false;
  }
  recent.push(now);
  hits.set(who, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

// GET /api/instant-valuation: is the instant price switched on?
router.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ enabled: !!key() });
});

// POST /api/instant-valuation { reg, mileage } -> { reg, mileage, low, offer, car } or { error } (with the car if we know it)
router.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!key()) return res.status(503).json({ error: "off" });
  const reg = cleanReg(req.body?.reg);
  const miles = cleanMiles(req.body?.mileage);
  if (!reg || miles === null) return res.status(400).json({ error: "invalid" });

  newDay();
  const ck = `${reg}|${miles}`;
  const send = ({ offer, low, car }: Answer) =>
    offer ? res.json({ reg, mileage: miles, low, offer, car }) : res.status(404).json({ error: "no_value", car });
  const site = res.locals.site as Site | undefined; // the business's own saved values
  const ends = { figure: figureKey(), lows: lowKeys() };
  const answerFrom = (reply: Exclude<ReturnType<typeof readReply>, { kind: "failed" }>): Answer =>
    reply.kind === "offer" ? { offer: reply.offer, low: reply.low, car: reply.car } : { offer: null, low: null, car: reply.car };
  const saved = await findValue(site, reg, miles);
  if (saved !== null) {
    const reply = readReply(200, asReply(saved), ends, deduct());
    if (reply.kind !== "failed") return send(answerFrom(reply));
  }
  const known = cache.get(ck);
  if (known) return send(known);
  if (spentToday >= dailyCap()) return res.status(429).json({ error: "busy" });
  if (!allowed(visitor(req))) return res.status(429).json({ error: "busy" });

  try {
    const url = new URL(env("VDG_API_URL") || DEFAULT_URL);
    url.searchParams.set("ApiKey", key());
    url.searchParams.set("PackageName", env("VDG_VALUATION_PACKAGE") || "ValuationDetails");
    url.searchParams.set("Vrm", reg);
    url.searchParams.set(env("VDG_MILEAGE_PARAM") || "Mileage", String(miles));
    spentToday++;
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    const body: unknown = await r.json().catch(() => null);
    const reply = readReply(r.status, body, ends, deduct());
    const paid = costOf(body);
    if (reply.kind !== "failed" || paid) await recordCost(site, reg, paid);
    if (reply.kind === "failed") {
      // Not remembered: the same car gets its price as soon as the problem is fixed.
      if (reply.code === NO_PAYMENT) spentToday = Math.max(0, spentToday - 1); // nothing was charged
      console.error(`Instant valuation failed: HTTP ${r.status}, Vehicle Data Global code ${reply.code ?? "none"}`
        + (reply.code === NO_PAYMENT ? " (couldn't take payment: top up the account)" : ""));
      return res.status(502).json({ error: "unavailable" });
    }
    const answer = answerFrom(reply);
    await saveValue(site, reg, miles, toSave(body, reg));
    if (cache.size > 2000) cache.clear();
    cache.set(ck, answer);
    return send(answer);
  } catch (err) {
    console.error("Instant valuation error:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "unavailable" });
  }
});

export default router;
