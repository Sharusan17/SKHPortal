import { Router, type Request } from "express";

// Reg lookup for the valuation form, through the DVLA Vehicle Enquiry Service (free).
// The key lives only here, in DVLA_API_KEY on Railway; the browser never sees it.
// Without a key the lookup reports itself off and the website hides the button.

const router = Router();

const DVLA_URL =
  process.env.DVLA_API_URL?.trim() || "https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles";
const key = () => process.env.DVLA_API_KEY?.trim() || "";

const LIMIT = 10; // lookups per visitor per hour
const HOUR = 60 * 60 * 1000;
const CACHE_FOR = 6 * HOUR;

const hits = new Map<string, number[]>();
const cache = new Map<string, { at: number; body: VehicleData | null }>();

export type VehicleData = {
  reg: string;
  make: string | null;
  colour: string | null;
  year: number | null;
  firstRegistered: string | null; // YYYY-MM
  fuel: string | null;
  engineCc: number | null;
  motStatus: string | null;
  motExpiry: string | null;
  taxStatus: string | null;
  taxDue: string | null;
};

const title = (s: unknown) =>
  typeof s === "string" && s.trim()
    ? s.trim().toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase())
    : null;

/** Turn the DVLA's reply into the few fields the website shows (exported for tests). */
export function shape(reg: string, d: Record<string, unknown>): VehicleData {
  const str = (k: string) => (typeof d[k] === "string" && (d[k] as string).trim() ? (d[k] as string).trim() : null);
  const num = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : null);
  const make = str("make");
  return {
    reg,
    // keep short makes like BMW and MG in capitals; title-case the rest (MERCEDES-BENZ → Mercedes-Benz)
    make: make && make.length <= 3 ? make.toUpperCase() : title(make),
    colour: title(d.colour),
    year: num("yearOfManufacture"),
    firstRegistered: str("monthOfFirstRegistration"),
    fuel: title(d.fuelType),
    engineCc: num("engineCapacity"),
    motStatus: str("motStatus"),
    motExpiry: str("motExpiryDate"),
    taxStatus: str("taxStatus"),
    taxDue: str("taxDueDate"),
  };
}

/** UK registrations are 2 to 7 letters and numbers once spaces are taken out. */
export function cleanReg(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const reg = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z0-9]{2,7}$/.test(reg) ? reg : null;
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
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return true;
}

// GET /api/vehicle-lookup: is the lookup switched on? (the website shows the button only if so)
router.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ enabled: !!key() });
});

// POST /api/vehicle-lookup { reg }: the car's DVLA details, or a reason it couldn't be found.
router.post("/", async (req, res) => {
  if (!key()) return res.status(503).json({ error: "off" });
  const reg = cleanReg(req.body?.reg);
  if (!reg) return res.status(400).json({ error: "invalid" });

  const hit = cache.get(reg);
  if (hit && Date.now() - hit.at < CACHE_FOR) {
    return hit.body ? res.json(hit.body) : res.status(404).json({ error: "not_found" });
  }
  if (!allowed(visitor(req))) return res.status(429).json({ error: "busy" });

  try {
    const r = await fetch(DVLA_URL, {
      method: "POST",
      headers: { "x-api-key": key(), "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ registrationNumber: reg }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404 || r.status === 400) {
      cache.set(reg, { at: Date.now(), body: null });
      return res.status(404).json({ error: "not_found" });
    }
    if (r.status === 429) return res.status(429).json({ error: "busy" });
    if (!r.ok) {
      console.error(`DVLA lookup failed: HTTP ${r.status}`);
      return res.status(502).json({ error: "unavailable" });
    }
    const body = shape(reg, (await r.json()) as Record<string, unknown>);
    cache.set(reg, { at: Date.now(), body });
    if (cache.size > 2000) cache.clear();
    res.json(body);
  } catch (err) {
    console.error("DVLA lookup error:", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "unavailable" });
  }
});

export default router;
