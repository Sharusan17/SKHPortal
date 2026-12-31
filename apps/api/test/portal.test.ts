import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { after, before, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import { buildAlert, buildConfirmation, fromAddress, readEmailSettings, senderFor } from "../src/alerts";

// Two businesses on one service and one database. Needs a local Postgres: PORTAL_TEST_DATABASE_URL.
const URL_ = process.env.PORTAL_TEST_DATABASE_URL;
const skip = URL_ ? false : "needs PORTAL_TEST_DATABASE_URL";
const PORT = 3951;
const name = `api_${Date.now()}`;
const at = (db: string, schema = "public") => { const u = new URL(URL_!); u.pathname = `/${db}`; u.searchParams.set("schema", schema); return u.toString(); };
const node = (url: string, args: string[], extra = {}) => ({ cmd: process.execPath, args, opts: { env: { ...process.env, DATABASE_URL: url, RESEND_API_KEY: "", CORS_ORIGIN: "https://skh.example", ...extra } } });
const START = ["-r", "ts-node/register/transpile-only", "src/start.ts"];

let admin: PrismaClient, skh: PrismaClient, ace: PrismaClient, api: ChildProcess;
const get = async (path: string, init?: RequestInit) => {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, init);
  return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
};
const post = (path: string, body: object) => get(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const car = (price: number) => ({ id: "same-id", slug: "same-car-1", name: "Same Car", brand: "Audi", body: "SUV", fuel: "Petrol", gearbox: "Manual", year: 2020, mileage: 1, price, monthly: 1, description: "x" });

if (URL_) {
  before(async () => {
    admin = new PrismaClient({ datasourceUrl: URL_ });
    await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    // SKH's database as it is today: made by the version before this one, with a car and saved settings in it.
    const old = node(at(name), [require.resolve("prisma/build/index.js"), "migrate", "deploy"]);
    assert.equal(spawnSync(old.cmd, old.args, old.opts).status, 0);
    skh = new PrismaClient({ datasourceUrl: at(name) });
    await skh.$executeRawUnsafe("CREATE SCHEMA business_lock");
    await skh.$executeRawUnsafe("CREATE TABLE business_lock.owner (id INTEGER PRIMARY KEY, business TEXT NOT NULL)");
    await skh.$executeRawUnsafe("INSERT INTO business_lock.owner VALUES (1, 'skh')");
    await skh.vehicle.create({ data: car(1000) });
    await skh.siteSetting.createMany({ data: [{ key: "phone", value: "020 1111 1111" }, { key: "skh.phone", value: "020 2222 2222" }, { key: "alert_email", value: "secret@test.local" }] });
    const run = node(at(name), START, { PORT: String(PORT), ACE_URL: "https://www.ace.example" });
    api = spawn(run.cmd, run.args, { ...run.opts, stdio: ["ignore", "ignore", "inherit"] });
    for (let i = 0; i < 100; i++) {
      if (await get("/health").then((r) => r.status === 200, () => false)) break;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    ace = new PrismaClient({ datasourceUrl: at(name, "ace_site") });
    await ace.vehicle.create({ data: car(2000) });
  }, { timeout: 90000 });
  after(async () => {
    api?.kill();
    await Promise.all([skh, ace].map((c) => c?.$disconnect()));
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.$disconnect();
  });
}

test("both are up and each sees only its own car, with many requests at once", { skip }, async () => {
  assert.deepEqual((await get("/health")).body.businesses, ["skh", "ace"]);
  const jobs = Array.from({ length: 80 }, (_, i) => (i % 2 ? ["ace", 2000] : ["skh", 1000]) as const);
  await Promise.all(jobs.map(async ([b, price]) => assert.equal((await get(`/api/vehicles/same-car-1?business=${b}`)).body.price, price)));
  assert.equal((await get("/api/vehicles/same-car-1")).body.price, 1000); // the website before this change
});

test("no example cars are left on either website", { skip }, async () => {
  const examples = async (b: string) => (await get(`/api/vehicles?business=${b}`)).body.map((v: { slug: string }) => v.slug).filter((s: string) => s.startsWith("example-"));
  assert.deepEqual([await examples("skh"), await examples("ace")], [[], []]);
});

test("an unknown business gets nothing", { skip }, async () => {
  for (const q of ["business=nope", "business=", "business=ace&business=skh", "business=skh&look=ace"]) {
    assert.equal((await get(`/api/vehicles?${q}`)).status, 404, q);
  }
});

test("a reservation or enquiry lands only in its own business", { skip }, async () => {
  const who = { name: "A", email: "a@test.local", phone: "1", vehicleId: "same-id" };
  const r = await post("/api/reservations?business=ace", who);
  assert.equal(r.status, 201);
  assert.match(r.body.ref, /^ACE-/);
  assert.equal((await post("/api/enquiries?business=skh", { ...who, message: "hi" })).status, 201);
  assert.deepEqual([await skh.reservation.count(), await ace.reservation.count()], [0, 1]);
  assert.deepEqual([await skh.enquiry.count(), await ace.enquiry.count()], [1, 0]);
  assert.equal((await get("/api/vehicles/same-car-1?business=skh")).body.status, "AVAILABLE");
});

test("each website gets its own contact details", { skip }, async () => {
  const phone = async (q: string) => (await get(`/api/settings?${q}`)).body;
  assert.deepEqual(await phone("business=skh&look=skh"), { phone: "020 2222 2222" });
  assert.deepEqual(await phone("business=skh&look=prestige"), { phone: "020 1111 1111" });
  assert.deepEqual(await phone("business=ace"), {});
});

test("both domains may call it, others may not", { skip }, async () => {
  const allowed = async (o: string) => (await get("/health", { headers: { Origin: o } })).headers.get("access-control-allow-origin");
  for (const o of ["https://skh.example", "https://www.ace.example", "https://ace.example"]) assert.equal(await allowed(o), o);
  assert.equal(await allowed("https://bad.example"), null);
});

test("a database set up for ACE alone is refused, unchanged", { skip }, async () => {
  await skh.$executeRawUnsafe("UPDATE business_lock.owner SET business = 'ace'");
  await skh.$executeRawUnsafe("ALTER SCHEMA portal RENAME TO portal_kept");
  const run = node(at(name), START, { PORT: "3952" });
  const out = spawnSync(run.cmd, run.args, { ...run.opts, encoding: "utf8", timeout: 40000 });
  assert.equal(out.status, 1);
  assert.match(out.stderr, /set up for ACE alone/);
  const [p] = await skh.$queryRawUnsafe<{ t: string | null }[]>("SELECT to_regnamespace('portal')::text AS t");
  assert.equal(p.t, null);
});

test("emails carry the right name and never the other's details", () => {
  const s = readEmailSettings({}, senderFor("skh"));
  assert.deepEqual([s.alertTo, s.contactEmail, s.whatsapp], ["info@skhinc.co.uk", "info@skhinc.co.uk", false]);
  const mail = JSON.stringify([buildAlert(senderFor("skh"), "x", []), buildConfirmation(senderFor("skh"), "enquiry", "A", [], s)]);
  assert.ok(!/ACE|aceprestige|WhatsApp/.test(mail));
  for (const look of ["ace", "prestige"] as const) {
    assert.match(buildAlert(senderFor(look), "x", []).subject, /^ACE website/);
    assert.equal(readEmailSettings({}, senderFor(look)).alertTo, "aceprestigemotors@outlook.com");
  }
});

test("SKH's emails still have a sender when only ALERT_FROM is set", () => {
  const before = { a: process.env.ALERT_FROM, s: process.env.SKH_ALERT_FROM };
  try {
    delete process.env.SKH_ALERT_FROM;
    process.env.ALERT_FROM = "ACE Prestige Motors <hello@ace.example>";
    assert.equal(fromAddress(senderFor("skh")), "SKH Inc <hello@ace.example>");
    assert.equal(fromAddress(senderFor("ace")), "ACE Prestige Motors <hello@ace.example>");
    process.env.ALERT_FROM = "hello@ace.example";
    assert.equal(fromAddress(senderFor("skh")), "SKH Inc <hello@ace.example>");
    process.env.SKH_ALERT_FROM = "SKH <hi@skh.example>";
    assert.equal(fromAddress(senderFor("skh")), "SKH <hi@skh.example>");
  } finally {
    for (const [k, v] of [["ALERT_FROM", before.a], ["SKH_ALERT_FROM", before.s]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test("an Autocare booking has its own switch and its own words", () => {
  const ace = senderFor("ace");
  assert.equal(readEmailSettings({}, ace).alertOn.autocare, true);
  const off = readEmailSettings({ alert_autocare: "off" }, ace).alertOn;
  assert.deepEqual([off.autocare, off.enquiry], [false, true]);
  const mail = buildConfirmation(ace, "autocare", "Sam", [], readEmailSettings({}, ace));
  assert.match(mail.subject, /booking request/);
  assert.match(JSON.stringify(mail), /isn't booked until we've spoken to you|isn&#39;t booked until|isn’t booked until/);
  assert.ok(!/SKH/.test(JSON.stringify(mail)));
});

test("an Autocare booking with a photo is kept for ACE", { skip }, async () => {
  const r = await post("/api/enquiries?business=ace", { name: "Sam", email: "s@test.local", phone: "1", division: "autocare", message: "Autocare booking request", photos: ["data:image/jpeg;base64,/9j/4AAQSkZJRg=="] });
  assert.equal(r.status, 201);
  assert.equal(await ace.enquiry.count({ where: { division: "autocare" } }), 1);
  assert.equal(await skh.enquiry.count({ where: { division: "autocare" } }), 0);
});
