// The dealer kit's saved Vehicle Data Global lookups, so "Sell your car" doesn't pay for a value the business
// already has, and the dealer sees the ones paid for here. The tables belong to the admin
// (apps/admin/api/lookup_store.py) in the business's own section of the database; keep the two in step.
//
// A problem here never stops a customer getting a price: nothing is found or saved, and the lookup goes ahead.
import type { Site } from "./businesses";

/** What's saved: the reply's results, or the words for nothing on record. */
export type Saved = { results: unknown; retained: boolean; doubt?: boolean } | string;

const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DAYS = 30; // a value older than this is looked up again
const NEAR = 1000; // a value is used again for a mileage this near (both as in lookups.py)
const NEVER_KEPT = new Set(["vin", "vinlast5", "enginenumber"]);
const NOW = `to_char(now() AT TIME ZONE 'Europe/London', 'YYYY-MM-DD"T"HH24:MI:SS')`;

function withoutIds(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutIds);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !NEVER_KEPT.has(k.toLowerCase())).map(([k, x]) => [k, withoutIds(x)]));
}

async function trying<T>(site: Site | undefined, run: (section: string, prisma: Site["prisma"]) => Promise<T>): Promise<T | null> {
  if (!site || !PLAIN.test(site.business.adminSchema)) return null;
  const s = `"${site.business.adminSchema}"`;
  try {
    const [there] = await site.prisma.$queryRawUnsafe<{ t: string | null }[]>(`SELECT to_regclass('${s}.lookup_saved')::text AS t`);
    return there?.t ? await run(s, site.prisma) : null; // null: the admin hasn't been updated yet
  } catch (err) {
    console.error("Saved lookups:", err instanceof Error ? err.message : err);
    return null;
  }
}

/** The newest value for this reg from the last 30 days, at about this mileage. */
export async function findValue(site: Site | undefined, reg: string, miles: number): Promise<Saved | null> {
  return trying(site, async (s, prisma) => {
    const [row] = await prisma.$queryRawUnsafe<{ reply: string }[]>(
      `SELECT reply FROM ${s}.lookup_saved WHERE term = $1 AND kind = 'valuation' AND miles BETWEEN $2::int AND $3::int
         AND left(at, 10)::date >= (now() AT TIME ZONE 'Europe/London')::date - ${DAYS} ORDER BY id DESC LIMIT 1`,
      reg, miles - NEAR, miles + NEAR);
    if (!row) return null;
    await cost(s, prisma, reg, 0, true);
    return JSON.parse(row.reply) as Saved;
  });
}

const cost = (s: string, prisma: Site["prisma"], reg: string, paid: number | null, reused: boolean) => prisma.$executeRawUnsafe(
  `INSERT INTO ${s}.lookup_costs (at, kind, term, who, cost, reused) VALUES (${NOW}, 'valuation', $1, 'Website', $2::float8, $3::int)`,
  reg, paid, reused ? 1 : 0);

export async function saveValue(site: Site | undefined, reg: string, miles: number, answer: Saved): Promise<void> {
  await trying(site, (s, prisma) => prisma.$executeRawUnsafe(
    `INSERT INTO ${s}.lookup_saved (at, kind, term, miles, reply) VALUES (${NOW}, 'valuation', $1, $2::int, $3)`,
    reg, miles, JSON.stringify(withoutIds(answer))));
}

/** Adds a paid lookup to the business's cost record. */
export async function recordCost(site: Site | undefined, reg: string, paid: number | null): Promise<void> {
  await trying(site, (s, prisma) => cost(s, prisma, reg, paid, false));
}
