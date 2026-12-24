// The businesses this API serves. One service and one database run them all, and each has its own section
// (Postgres schema) for its website's cars, enquiries, reservations and settings. The list lives in
// portal.businesses, which the admin reads too (apps/admin/api/site_info.py); keep the two in step.
//
// Every request says which business it is for (?business=ace). It gets that business's database client
// and nothing else, so a route can't reach another's data.
import { Prisma, PrismaClient } from "@prisma/client";
import type { Request, Response } from "express";

export type Business = { id: number; key: string; name: string; adminSchema: string; siteSchema: string };

/** Which website is asking: a business's own, or "prestige": ACE's pages inside the SKH site, from before
 *  ACE had its own domain. Those read and save in SKH's section, as they always have. */
export type Look = "skh" | "ace" | "prestige";
export type Site = { business: Business; look: Look; prisma: PrismaClient };

const SKH: Business = { id: 1, key: "skh", name: "SKH Inc", adminSchema: "admin", siteSchema: "public" };
const ACE: Business = { id: 2, key: "ace", name: "ACE Prestige Motors", adminSchema: "ace_admin", siteSchema: "ace_site" };
const LOCK_KEY = 727274; // shared with the admin, so two services starting together queue
const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The database address with the business's section picked. */
export function databaseUrl(schema: string, base = process.env.DATABASE_URL ?? ""): string {
  const url = new URL(base);
  url.searchParams.set("schema", schema);
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "5");
  return url.toString();
}

/** Checks this is the shared database, makes the list if it isn't there, and returns it. Stops before any
 *  change if the database was set up for ACE alone (the old separate copy). */
export async function register(tx: Prisma.TransactionClient): Promise<Business[]> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY}::bigint)`;
  const [lock] = await tx.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('business_lock.owner')::text AS t`;
  const [owner] = lock.t ? await tx.$queryRaw<{ business: string }[]>`SELECT business FROM business_lock.owner WHERE id = 1` : [];
  if (owner && owner.business !== SKH.key) {
    throw new Error(`This database was set up for ${owner.business.toUpperCase()} alone. Nothing was changed. Point DATABASE_URL at the main database.`);
  }
  await tx.$executeRawUnsafe("CREATE SCHEMA IF NOT EXISTS portal");
  await tx.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS portal.businesses (
    id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    admin_schema TEXT NOT NULL UNIQUE, site_schema TEXT NOT NULL UNIQUE)`);
  const mine = new URL(process.env.DATABASE_URL ?? "").searchParams.get("schema"); // in case SKH's was given another name
  for (const b of [{ ...SKH, siteSchema: mine || SKH.siteSchema }, ACE]) {
    await tx.$executeRaw`INSERT INTO portal.businesses (id, key, name, admin_schema, site_schema)
      VALUES (${b.id}, ${b.key}, ${b.name}, ${b.adminSchema}, ${b.siteSchema}) ON CONFLICT DO NOTHING`;
  }
  const rows = await tx.$queryRaw<Business[]>`
    SELECT id, key, name, admin_schema AS "adminSchema", site_schema AS "siteSchema" FROM portal.businesses ORDER BY id`;
  for (const b of rows) if (!PLAIN.test(b.siteSchema)) throw new Error("Business sections must be plain schema names.");
  return rows;
}

const open = new Map<string, { business: Business; prisma: PrismaClient }>();

/** Switches a business on, once its section is ready. */
export function serve(business: Business): void {
  open.set(business.key, { business, prisma: new PrismaClient({ datasourceUrl: databaseUrl(business.siteSchema) }) });
}
export const served = () => [...open.keys()];

/** The site a request is for, or null if it names one that isn't here. Pages from before there were two
 *  businesses may not say; they can only be SKH's. */
export function findSite(query: Request["query"]): Site | null {
  const key = query.business === undefined ? "skh" : String(query.business);
  const hit = open.get(key);
  if (!hit) return null;
  if (key !== "skh") return { ...hit, look: key as Look };
  const look = query.look === undefined ? (process.env.ACE_URL?.trim() ? "skh" : "prestige") : String(query.look);
  return look === "skh" || look === "prestige" ? { ...hit, look } : null;
}

/** The site this request is for (set by the check in index.ts, which every /api route is behind). */
export const siteOf = (res: Response) => res.locals.site as Site;
