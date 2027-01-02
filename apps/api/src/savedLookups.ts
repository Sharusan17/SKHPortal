// The dealer kit's saved Vehicle Data Global lookups, so "Sell your car" and Autocare's "Find my car" don't pay
// for what the business already has, and the dealer sees the ones paid for here. The tables belong to the admin
// (apps/admin/api/lookup_store.py) in the business's own section of the database; keep the two in step.
//
// A problem here never stops a customer getting an answer: nothing is found or saved, and the lookup goes ahead.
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
    await cost(s, prisma, "valuation", reg, 0, true);
    return JSON.parse(row.reply) as Saved;
  });
}

export type Found = { at: string; reply: Saved };

/** The newest saved answer of a kind for this reg, however old. */
export async function findSaved(site: Site | undefined, reg: string, kind: string): Promise<Found | null> {
  return trying(site, async (s, prisma) => {
    const [row] = await prisma.$queryRawUnsafe<{ at: string; reply: string }[]>(
      `SELECT at, reply FROM ${s}.lookup_saved WHERE term = $1 AND kind = $2 ORDER BY id DESC LIMIT 1`, reg, kind);
    return row ? { at: row.at, reply: JSON.parse(row.reply) as Saved } : null;
  });
}

/** How many of these kinds the website has paid for today (UK date). */
export async function paidToday(site: Site | undefined, kinds: string[]): Promise<number> {
  return (await trying(site, async (s, prisma) => {
    const [row] = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM ${s}.lookup_costs WHERE who = 'Website' AND reused = 0 AND kind = ANY($1)
         AND left(at, 10) = to_char(now() AT TIME ZONE 'Europe/London', 'YYYY-MM-DD')`, kinds);
    return row.n;
  })) ?? 0;
}

const cost = (s: string, prisma: Site["prisma"], kind: string, reg: string, paid: number | null, reused: boolean) => prisma.$executeRawUnsafe(
  `INSERT INTO ${s}.lookup_costs (at, kind, term, who, cost, reused) VALUES (${NOW}, $4, $1, 'Website', $2::float8, $3::int)`,
  reg, paid, reused ? 1 : 0, kind);

export const saveValue = (site: Site | undefined, reg: string, miles: number, answer: Saved) => saveAnswer(site, "valuation", reg, miles, answer);

export async function saveAnswer(site: Site | undefined, kind: string, reg: string, miles: number | null, answer: Saved): Promise<void> {
  await trying(site, (s, prisma) => prisma.$executeRawUnsafe(
    `INSERT INTO ${s}.lookup_saved (at, kind, term, miles, reply) VALUES (${NOW}, $4, $1, $2::int, $3)`,
    reg, miles, JSON.stringify(withoutIds(answer)), kind));
}

/** Adds a lookup to the business's cost record: one paid for, or a saved one used again. */
export async function recordCost(site: Site | undefined, reg: string, paid: number | null, kind = "valuation", reused = false): Promise<void> {
  await trying(site, (s, prisma) => cost(s, prisma, kind, reg, paid, reused));
}
