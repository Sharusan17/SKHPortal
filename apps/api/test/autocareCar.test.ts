import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { PrismaClient } from "@prisma/client";
import express from "express";
import type { Site } from "../src/businesses";
import { fromDetails, fromMot, suggest, type Car } from "../src/carAdvice";
import router, { motStillGood, ukToday } from "../src/routes/autocareCar";

// "Find my car" on the Autocare booking form. Vehicle Data Global is a stand-in: no real key, no paid lookups,
// and every car is made up.
const OK = { StatusCode: 0 };
const iso = (days: number) => new Date(Date.parse(ukToday()) + days * 86400000).toISOString().slice(0, 10);
const MOT = { ...OK, MotDueDate: "2027-02-27T00:00:00", Make: "PORSCHE", Model: "911 CARRERA 4S", FuelType: "Petrol", Colour: "BLACK", FirstUsedDate: "2016-03-01T00:00:00",
  MotTestDetailsList: [
    { TestDate: "2026-02-28T10:00:00", TestPassed: true, ExpiryDate: "2027-02-27T00:00:00", OdometerReading: "41,200", OdometerUnit: "Miles", AnnotationList: [
      { Type: "Advisory", Text: "Nearside Front Brake disc worn, pitted or scored, but not seriously weakened (1.1.14 (a) (ii))" },
      { Type: "Advisory", Text: "Offside rear tyre worn close to legal limit" }, { Type: "Advisory", Text: "Windscreen damaged" }] },
    { TestDate: "2024-02-28T10:00:00", TestPassed: true, ExpiryDate: "2025-02-27T00:00:00", OdometerReading: "50000", OdometerUnit: "Kilometers", AnnotationList: null }] };
const VEHICLE = { ...OK, VehicleIdentification: { DvlaMake: "AUDI", DvlaModel: "A3 SPORTBACK", DvlaFuelType: "PETROL", YearOfManufacture: 2026, Vin: "SECRET" },
  VehicleHistory: { ColourDetails: { CurrentColour: "GREY" } } };
const ids = (car: Car, today: string) => suggest(car, today).map((s) => s.id);

test("the car and its last MOT come out of the history", () => {
  assert.deepEqual(fromMot(MOT), { name: "Porsche 911 Carrera 4S", colour: "Black", fuel: "Petrol", year: 2016, motDue: "2027-02-27", milesAYear: 5000,
    lastMot: { date: "2026-02-28", miles: 41200, passed: true, failures: [], notes: [
      "Nearside Front Brake disc worn, pitted or scored, but not seriously weakened", "Offside rear tyre worn close to legal limit", "Windscreen damaged"] } });
  assert.equal(fromMot({ ...MOT, Make: null }), null);
  assert.deepEqual(fromDetails({ VehicleDetails: VEHICLE }), { name: "Audi A3 Sportback", colour: "Grey", fuel: "Petrol", year: 2026, motDue: null, lastMot: null, milesAYear: null });
  assert.equal(fromDetails({}), null);
});

test("each suggestion has its reason from the record", () => {
  const car = fromMot(MOT)!;
  assert.deepEqual(ids(car, "2026-06-01"), ["brakes", "tyres", "mot", "servicing", "headlights"]);
  const [brakes] = suggest(car, "2026-06-01");
  assert.equal(brakes.why, "Its MOT in February 2026 noted: “Nearside Front Brake disc worn, pitted or scored, but not seriously weakened”.");
  assert.match(suggest(car, "2026-06-01")[3].why, /41,200 miles by its last MOT, about 5,000 a year/);
  assert.match(suggest(car, "2027-01-20")[0].why, /MOT is due by 27 February 2027/);
  assert.match(suggest(car, "2027-03-01")[0].why, /ran out on 27 February 2027/);
});

test("a fail is called a fail, and an advisory on the same test isn't", () => {
  const car = fromMot({ ...MOT, MotTestDetailsList: [{ TestDate: "2026-02-28T10:00:00", TestPassed: false, AnnotationList: [
    { Type: "Advisory", Text: "Offside rear tyre worn" }, { Type: "Major", Text: "Steering rack has excessive play" }] }] })!;
  const [first, second] = suggest(car, "2026-06-01");
  assert.deepEqual([first.id, second.id], ["suspension", "tyres"]);
  assert.match(first.why, /^It failed its MOT in February 2026 for: “Steering/);
  assert.match(second.why, /^Its MOT in February 2026 noted/);
});

test("a nearly new car is offered paint protection, and an electric one no oil service", () => {
  const bare = { name: "Tesla Model 3", colour: "", motDue: null, lastMot: null, milesAYear: null };
  assert.deepEqual(ids({ ...bare, fuel: "Petrol", year: 2026 }, "2026-06-01"), ["ppf-front"]);
  assert.deepEqual(ids({ ...bare, fuel: "Electricity", year: 2021 }, "2026-06-01"), []);
  assert.deepEqual(ids({ ...bare, fuel: "", year: null }, "2026-06-01"), []);
});

test("every service suggested is one the website has", { skip: !existsSync(join(__dirname, "../../web")) }, () => {
  const web = readFileSync(join(__dirname, "../../web/sites/ace/autocare/services.ts"), "utf8");
  const advice = readFileSync(join(__dirname, "../src/carAdvice.ts"), "utf8");
  const used = [...advice.matchAll(/(?:add\(|^ {2}\[)"([a-z-]+)"/gm)].map((m) => m[1]);
  assert.ok(used.length >= 10);
  for (const id of used) assert.ok(web.includes(`s("${id}"`), id);
});

test("a saved MOT history is used for a month, then until the next test could be due", () => {
  const at = (days: number, due: string) => ({ at: iso(-days) + "T09:00:00", reply: { results: { MotHistoryDetails: { ...MOT, MotDueDate: due } }, retained: false } });
  assert.equal(motStillGood(at(30, iso(5)), ukToday()), true);
  assert.equal(motStillGood(at(31, iso(5)), ukToday()), false);
  assert.equal(motStillGood(at(200, iso(90)), ukToday()), true);
  assert.equal(motStillGood({ at: iso(-31), reply: "nothing" }, ukToday()), false);
});

// ---- the route, with saved lookups in a local Postgres: PORTAL_TEST_DATABASE_URL
const URL_ = process.env.PORTAL_TEST_DATABASE_URL;
const skip = URL_ ? false : "needs PORTAL_TEST_DATABASE_URL";
const SECTION = `care_test_${process.pid}`;
const listen = (s: Server) => new Promise<number>((ok) => s.listen(0, "127.0.0.1", () => ok((s.address() as AddressInfo).port)));
let calls: string[] = [], base = "", settings: Record<string, string> = {}, look = "ace";
let vdg: Server, api: Server, db: PrismaClient;
const ask = async (reg: string, who = reg) => {
  const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": who }, body: JSON.stringify({ reg }) });
  return { status: r.status, body: (await r.json()) as { name?: string; error?: string; suggestions?: { id: string }[] } };
};
const costs = () => db.$queryRawUnsafe<{ kind: string; cost: number; reused: number }[]>(`SELECT kind, cost, reused FROM ${SECTION}.lookup_costs ORDER BY id`);

before(async () => {
  if (skip) return;
  db = new PrismaClient({ datasourceUrl: URL_ });
  await db.$executeRawUnsafe(`CREATE SCHEMA ${SECTION}`);
  // as in apps/admin/api/lookup_store.py
  await db.$executeRawUnsafe(`CREATE TABLE ${SECTION}.lookup_saved (id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    at TEXT NOT NULL, kind TEXT NOT NULL, term TEXT NOT NULL, miles INTEGER, reply TEXT NOT NULL)`);
  await db.$executeRawUnsafe(`CREATE TABLE ${SECTION}.lookup_costs (id INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, at TEXT NOT NULL,
    kind TEXT NOT NULL, term TEXT NOT NULL, who TEXT NOT NULL DEFAULT '', cost DOUBLE PRECISION, reused INTEGER NOT NULL DEFAULT 0)`);
  vdg = createServer((q, res) => {
    const u = new URL(q.url!, "http://x"), pack = u.searchParams.get("PackageName")!, reg = u.searchParams.get("Vrm")!;
    calls.push(`${pack} ${reg}`);
    const mot = pack === "MotHistoryDetails";
    const code = reg === "RT22AAA" ? 1 : reg === "RT11AAA" ? 21 : reg === "NC11AAA" ? 3 : reg === "ZZ11AAA" || (mot && reg === "NW26AAA") ? 2 : 0;
    res.end(JSON.stringify({ ResponseInformation: { StatusCode: code }, BillingInformation: code === 3 ? {} : { BillingResult: 0, TransactionCost: mot ? 0.06 : 0.15 },
      Results: code === 2 || code === 3 ? null : mot ? { MotHistoryDetails: { ...MOT, MotDueDate: iso(200), StatusCode: reg === "RT22AAA" ? 21 : 0 } } : { VehicleDetails: VEHICLE } }));
  });
  process.env.VDG_API_URL = `http://127.0.0.1:${await listen(vdg)}/`;
  process.env.VDG_API_KEY = "test";
  const prisma = { $queryRawUnsafe: db.$queryRawUnsafe.bind(db), $executeRawUnsafe: db.$executeRawUnsafe.bind(db),
    siteSetting: { findMany: async () => Object.entries(settings).map(([key, value]) => ({ key, value })) } };
  api = createServer(express().use(express.json()).use((_q, res, next) => {
    res.locals.site = { business: { adminSchema: SECTION }, look, prisma } as unknown as Site; next();
  }).use("/v", router));
  base = `http://127.0.0.1:${await listen(api)}/v`;
});
beforeEach(() => { calls = []; settings = { autocare: "on" }; look = "ace"; delete process.env.AUTOCARE_LOOKUP_DAILY_CAP; });
after(async () => {
  if (skip) return;
  vdg.close(); api.close();
  await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS ${SECTION} CASCADE`);
  await db.$disconnect();
});

test("only ACE, only while it's on, and only for something like a reg", { skip }, async () => {
  const enabled = async () => ((await (await fetch(base)).json()) as { enabled: boolean }).enabled;
  assert.equal(await enabled(), true);
  settings.autocare_lookup = "off";
  assert.equal(await enabled(), false);
  assert.equal((await ask("AB12CDE")).status, 503);
  settings = {};
  assert.equal(await enabled(), false);
  settings = { autocare: "on" }; look = "skh";
  assert.equal((await ask("AB12CDE")).status, 503);
  look = "ace";
  for (const bad of ["", "HELLO", "12345", "TOOLONG123"]) assert.equal((await ask(bad)).status, 400);
  assert.deepEqual(calls, []);
});

test("a car is paid for once, even when asked for twice at the same time, and saved without its VIN", { skip }, async () => {
  const both = await Promise.all([ask("ab12 cde"), ask("AB12CDE")]);
  for (const r of both) assert.equal(r.body.name, "Porsche 911 Carrera 4S");
  assert.equal((await ask("AB12CDE", "someone else")).body.suggestions![0].id, "brakes");
  assert.deepEqual(calls, ["MotHistoryDetails AB12CDE"]);
  assert.deepEqual((await costs()).map((c) => [c.kind, c.cost, c.reused]), [["mot", 0.06, 0], ["mot", 0, 1]]);
});

test("a car with no MOT yet comes from its DVLA record, and isn't paid for again", { skip }, async () => {
  assert.equal((await ask("NW26AAA")).body.name, "Audi A3 Sportback");
  assert.equal((await ask("NW26AAA")).body.name, "Audi A3 Sportback");
  assert.deepEqual(calls, ["MotHistoryDetails NW26AAA", "VehicleDetails NW26AAA"]);
  const [row] = await db.$queryRawUnsafe<{ reply: string }[]>(`SELECT reply FROM ${SECTION}.lookup_saved WHERE kind = 'check'`);
  assert.ok(!row.reply.includes("SECRET"));
});

test("the dealer kit's full check is used first", { skip }, async () => {
  await db.$executeRawUnsafe(`INSERT INTO ${SECTION}.lookup_saved (at, kind, term, reply) VALUES ($1, 'history', 'HH11AAA', $2)`, iso(-3),
    JSON.stringify({ results: { MotHistoryDetails: MOT, VehicleDetails: VEHICLE }, retained: false, warning: "" }));
  assert.equal((await ask("HH11AAA")).body.name, "Porsche 911 Carrera 4S");
  assert.deepEqual(calls, []);
});

test("a plate that's off its car never shows the last one, and no record says so", { skip }, async () => {
  assert.deepEqual(await ask("RT11AAA"), { status: 404, body: { error: "not_found" } });
  // the warning can be on the document only
  assert.equal((await ask("RT22AAA")).status, 404);
  assert.equal((await ask("RT22AAA")).status, 404);
  assert.deepEqual(await ask("ZZ11AAA"), { status: 404, body: { error: "not_found" } });
  assert.deepEqual(await ask("ZZ11AAA"), { status: 404, body: { error: "not_found" } });
  assert.deepEqual(calls, ["MotHistoryDetails RT11AAA", "MotHistoryDetails RT22AAA", "MotHistoryDetails ZZ11AAA", "VehicleDetails ZZ11AAA"]);
});

test("no credit is tried again next time", { skip }, async () => {
  assert.equal((await ask("NC11AAA")).status, 502);
  assert.equal((await ask("NC11AAA")).status, 502);
  assert.equal(calls.length, 2);
});

test("each visitor and each day has a limit, and saved cars still work past it", { skip }, async () => {
  for (let i = 1; i <= 5; i++) assert.equal((await ask(`VV1${i}AAA`, "one")).status, 200);
  assert.equal((await ask("VV16AAA", "one")).status, 429);
  process.env.AUTOCARE_LOOKUP_DAILY_CAP = "1";
  assert.equal((await ask("VV17AAA", "two")).status, 429);
  assert.equal((await ask("VV11AAA", "one")).status, 200);
  assert.equal(calls.length, 5);
});

test("presses at the same moment can't pass the day's limit", { skip }, async () => {
  const paid = (await costs()).filter((c) => !c.reused).length;
  process.env.AUTOCARE_LOOKUP_DAILY_CAP = String(paid + 1);
  const all = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => ask(`CC1${i}AAA`, `v${i}`)));
  assert.equal(calls.length, 1);
  assert.equal(all.filter((r) => r.status === 200).length, 1);
});
