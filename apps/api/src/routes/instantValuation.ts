import { Router, type Request } from "express";
import { cleanReg } from "./vehicleLookup";

// Instant price for "Sell your car", from Vehicle Data Global's valuation (pay as you go, about 20p + VAT
// a lookup). The key lives only here, in VDG_API_KEY on Railway; without it the website skips the price.
//
// Settings (Railway, all optional apart from the key):
//   INSTANT_VALUE_FIGURE   which VDG figure the customer sees (default PartExchange; e.g. TradeAverage)
//   INSTANT_VALUE_DEDUCT   pounds taken off that figure (default 0)
//   INSTANT_VALUE_DAILY_CAP  most paid lookups a day across all visitors (default 100)
//   VDG_API_URL, VDG_VALUATION_PACKAGE, VDG_MILEAGE_PARAM  as in the dealer kit
// VDG's terms allow keeping lookup data only until midnight, so answers are cached in memory for the
// day and never stored.

const router = Router();

const DEFAULT_URL = "https://uk.api.vehicledataglobal.com/r2/lookup";
const env = (k: string) => process.env[k]?.trim() || "";
const key = () => env("VDG_API_KEY");
const figureKey = () => env("INSTANT_VALUE_FIGURE") || "PartExchange";
const deduct = () => Math.max(0, Number(env("INSTANT_VALUE_DEDUCT")) || 0);
const dailyCap = () => Math.max(0, Number(env("INSTANT_VALUE_DAILY_CAP")) || 100);

const LIMIT = 5; // paid lookups per visitor per hour
const HOUR = 60 * 60 * 1000;

const hits = new Map<string, number[]>();
let day = "";
let spentToday = 0;
const cache = new Map<string, number | null>(); // reg|miles -> figure (null = no value), today only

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

/** The customer's price from a VDG reply: the chosen figure less the deduction, rounded down to £10. */
export function offerFrom(body: unknown, figure: string, less: number): number | null {
  const figs = find(body, "ValuationFigures");
  if (!figs || typeof figs !== "object") return null;
  const entry = Object.entries(figs as Record<string, unknown>).find(([k]) => k.toLowerCase() === figure.toLowerCase());
  const v = entry ? Number(entry[1]) : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  const offer = Math.floor((v - less) / 10) * 10;
  return offer > 0 ? offer : null;
}

export function cleanMiles(raw: unknown): number | null {
  const n = Number(String(raw ?? "").replace(/[,\s]/g, ""));
  return Number.isInteger(n) && n >= 0 && n <= 500_000 ? n : null;
}

function visitor(req: Request) {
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

// POST /api/instant-valuation { reg, mileage } -> { reg, mileage, offer } or { error }
router.post("/", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!key()) return res.status(503).json({ error: "off" });
  const reg = cleanReg(req.body?.reg);
  const miles = cleanMiles(req.body?.mileage);
  if (!reg || miles === null) return res.status(400).json({ error: "invalid" });

  newDay();
  const ck = `${reg}|${miles}`;
  if (cache.has(ck)) {
    const offer = cache.get(ck);
    return offer ? res.json({ reg, mileage: miles, offer }) : res.status(404).json({ error: "no_value" });
  }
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
    if (r.status === 404) {
      cache.set(ck, null);
      return res.status(404).json({ error: "no_value" });
    }
    if (!r.ok) {
      console.error(`Instant valuation failed: HTTP ${r.status}`);
      return res.status(502).json({ error: "unavailable" });
    }
    const offer = offerFrom(await r.json(), figureKey(), deduct());
    cache.set(ck, offer);
    if (cache.size > 2000) cache.clear();
    return offer ? res.json({ reg, mileage: miles, offer }) : res.status(404).json({ error: "no_value" });
  } catch (err) {
    console.error("Instant valuation error:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "unavailable" });
  }
});

export default router;
