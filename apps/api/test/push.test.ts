import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { after, before, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import webpush from "web-push";
import type { Site } from "../src/businesses";
import { push } from "../src/push";

// Alerts sent for website messages. Needs a local Postgres: PORTAL_TEST_DATABASE_URL. Nothing is really sent.
const URL_ = process.env.PORTAL_TEST_DATABASE_URL;
const skip = URL_ ? false : "needs PORTAL_TEST_DATABASE_URL";
const schema = `push_${Date.now()}`;
let prisma: PrismaClient, site: Site;
const message = { title: "New car enquiry", body: `Ali: ${"x".repeat(400)}`, tag: "enquiry:1", url: "/admin/inbox" };

if (URL_) {
  before(async () => {
    prisma = new PrismaClient({ datasourceUrl: URL_ });
    site = { business: { id: 9, key: "ace", name: "ACE", adminSchema: schema, siteSchema: "public" }, look: "ace", prisma };
    await prisma.$executeRawUnsafe(`CREATE SCHEMA ${schema}`);
  });
  after(async () => {
    await prisma.$executeRawUnsafe(`DROP SCHEMA ${schema} CASCADE`);
    await prisma.$disconnect();
  });
}

const sending = async (kind: "messages" | "reservations", fail: Record<string, number> = {}) => {
  const sent: { to: string; data: Record<string, unknown>; options: webpush.RequestOptions }[] = [];
  await push(site, kind, message, (async (sub, data, options) => {
    const to = sub.endpoint.split("/").pop()!;
    sent.push({ to, data: JSON.parse(String(data)), options: options! });
    if (fail[to]) throw Object.assign(new Error("no"), { statusCode: fail[to] });
  }) as typeof webpush.sendNotification);
  return sent.sort((a, b) => a.to.localeCompare(b.to));
};

test("nothing happens before the admin has made its tables", { skip }, async () => {
  assert.deepEqual(await sending("messages"), []);
});

test("everyone who wants it gets it, and gone devices are forgotten", { skip }, async () => {
  const run = (sql: string) => prisma.$executeRawUnsafe(sql.replace(/@/g, `${schema}.`));
  await run(`CREATE TABLE @users (id SERIAL, email TEXT, active INTEGER, role TEXT)`);
  await run(`CREATE TABLE @app_settings (key TEXT, value TEXT)`);
  await run(`CREATE TABLE @alert_prefs (email TEXT, prefs TEXT)`);
  await run(`CREATE TABLE @push_devices (id SERIAL, email TEXT, owner INTEGER, endpoint TEXT, p256dh TEXT, auth TEXT)`);
  await run(`INSERT INTO @users (email, active, role) VALUES ('Sam', 1, 'user'), ('off', 0, 'user'), ('quiet', 1, 'user'), ('mo', 1, 'marketer')`);
  await run(`INSERT INTO @app_settings VALUES ('push_keys', '{"public":"P","private":"K"}')`);
  await run(`INSERT INTO @alert_prefs VALUES ('quiet', '{"messages":false,"sound":false}')`);
  await run(`INSERT INTO @push_devices (email, owner, endpoint, p256dh, auth) VALUES ('boss', 1, 'https://p/boss', 'k', 'a'),
    ('sam', 0, 'https://p/sam', 'k', 'a'), ('off', 0, 'https://p/off', 'k', 'a'), ('mo', 0, 'https://p/mo', 'k', 'a'), ('quiet', 0, 'https://p/quiet', 'k', 'a')`);
  const got = await sending("messages", { sam: 410, boss: 500 });
  assert.deepEqual(got.map((g) => g.to), ["boss", "sam"]);
  assert.equal(got[0].data.icon, "ace");
  assert.equal(got[0].data.silent, false);
  assert.equal(String(got[0].data.body).length, 140);
  const next = await sending("reservations");
  assert.deepEqual(next.map((g) => [g.to, g.data.silent]), [["boss", false], ["quiet", true]]); // sam's device was gone
});

test("the keys the admin makes work here", { skip }, () => {
  const api = path.resolve(__dirname, "../../admin/api");
  const made = JSON.parse(execFileSync("python", ["-c", "import alerts, json; print(json.dumps([alerts._new_keys(), alerts._new_keys()]))"], { cwd: api, encoding: "utf8" }));
  const r = webpush.generateRequestDetails({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: made[1].public, auth: "AAAAAAAAAAAAAAAAAAAAAA" } },
    "{}", { vapidDetails: { subject: "https://www.skhinc.co.uk", publicKey: made[0].public, privateKey: made[0].private } });
  assert.match(String(r.headers.Authorization), /^vapid t=/);
});
