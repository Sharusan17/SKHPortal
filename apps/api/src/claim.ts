// Runs before the migrations on every start: checks this database belongs to this business, and marks a
// new one. A service set up as the other business stops here, before anything is changed. The admin does
// the same check on the same table (apps/admin/api/site_info.py); keep the two in step.
import "dotenv/config";
import type { Prisma } from "@prisma/client";
import { business } from "./business";
import { prisma } from "./db";

const LOCK_KEY = 727274;

export async function claim(tx: Prisma.TransactionClient): Promise<void> {
  const want = business();
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY}::bigint)`;
  const [table] = await tx.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('business_lock.owner')::text AS t`;
  const [row] = table.t ? await tx.$queryRaw<{ business: string }[]>`SELECT business FROM business_lock.owner WHERE id = 1` : [];
  if (row?.business === want) return;
  if (row) {
    throw new Error(`This database belongs to ${row.business.toUpperCase()}, but this service is set up as ${want.toUpperCase()}. Nothing was changed. Check DATABASE_URL and BUSINESS.`);
  }
  // The first database was SKH's, from before marking: only SKH may take one that has data in it.
  if (want !== "skh") {
    const [used] = await tx.$queryRaw<{ t: string | null }[]>`
      SELECT COALESCE(to_regclass('admin.business'), to_regclass('public."Vehicle"'))::text AS t`;
    if (used.t) {
      throw new Error(`This database already holds another business's data, so ${want.toUpperCase()} can't use it. Nothing was changed. Give it its own new database.`);
    }
  }
  await tx.$executeRawUnsafe("CREATE SCHEMA IF NOT EXISTS business_lock");
  await tx.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS business_lock.owner (id INTEGER PRIMARY KEY CHECK (id = 1), business TEXT NOT NULL)");
  await tx.$executeRaw`INSERT INTO business_lock.owner (id, business) VALUES (1, ${want})`;
}

if (require.main === module) {
  prisma
    .$transaction(claim, { maxWait: 15000, timeout: 30000 }) // room for a slow first connection, or the admin holding the lock
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      console.error(err instanceof Error ? err.message : err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
