// What runs on Railway: brings each business's section up to date, then starts the API. A problem with SKH's
// stops the start (Railway keeps the last good version running). A problem with another business's leaves only
// that one switched off.
import "dotenv/config";
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { databaseUrl, register, serve } from "./businesses";

function migrate(schema: string) {
  const run = spawnSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl(schema) },
  });
  if (run.status !== 0) throw new Error(`its database section (${schema}) couldn't be brought up to date`);
}

async function main() {
  const db = new PrismaClient();
  // room for a slow first connection, or the admin holding the lock
  const businesses = await db.$transaction(register, { maxWait: 15000, timeout: 30000 }).finally(() => db.$disconnect());
  for (const b of businesses) {
    try {
      migrate(b.siteSchema);
      serve(b);
    } catch (err) {
      if (b.key === "skh") throw err;
      console.error(`${b.name} is switched off: ${err instanceof Error ? err.message : err}. The others are not affected.`);
    }
  }
  await import("./index");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
