import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import express from "express";
import router, { cleanContact, cleanReview } from "../src/routes/reviews";

const GOOD = { area: "motors", name: " Test  Person ", stars: 2, text: "Slow to answer, but the car is fine.", contact: "07700 900123", agreed: true };

test("a review is checked and tidied, and low stars are taken like any other", () => {
  assert.deepEqual(cleanReview(GOOD), { area: "motors", service: null, name: "Test Person", stars: 2, text: GOOD.text, contact: "07700900123" });
  for (const bad of [{ area: "skh" }, { stars: 0 }, { stars: 6 }, { stars: 4.5 }, { stars: "5" }, { text: "ok" }, { text: "x".repeat(601) }, { name: "" }, { contact: "call me" }, { agreed: false }, { agreed: "true" }])
    assert.equal(typeof cleanReview({ ...GOOD, ...bad }), "string", JSON.stringify(bad));
});

test("the same customer looks the same however they write their number or email", () => {
  for (const n of ["07700 900123", "+44 7700 900123", "+44 (0)7700 900123", "0044 7700 900123"]) assert.equal(cleanContact(n), "07700900123", n);
  assert.equal(cleanContact(" Sam@Example.Test "), "sam@example.test");
  for (const n of ["", "12345", "sam@", "javascript:alert(1)", null, 5]) assert.equal(cleanContact(n), null);
});

// The website's database, held in memory.
type Row = Record<string, unknown>;
const rows: Row[] = [];
const review = {
  create: async ({ data }: { data: Row }) => { const r = { id: `r${rows.length}`, status: "new", ...data }; rows.push(r); return r; },
  findFirst: async ({ where }: { where: Row }) => rows.find((r) => r.contact === where.contact && r.area === where.area) ?? null,
  findMany: async ({ where, select }: { where: Row; select: Row }) => rows.filter((r) => r.status === where.status).map((r) => Object.fromEntries(Object.keys(select).map((k) => [k, r[k]]))),
};
let api: Server, base = "";
before(async () => {
  const app = express().use(express.json()).use((req, res, next) => {
    const key = String(req.query.business);
    res.locals.site = { business: { key, adminSchema: "not a schema" }, look: key, prisma: { review } };
    next();
  }).use("/r", router);
  api = createServer(app);
  await new Promise<void>((ok) => api.listen(0, "127.0.0.1", () => ok()));
  base = `http://127.0.0.1:${(api.address() as AddressInfo).port}/r`;
});
after(() => { api.close(); });
const send = async (body: object, who = "a", business = "ace") =>
  (await fetch(`${base}?business=${business}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": who }, body: JSON.stringify(body) })).status;
const shown = async (business = "ace") => { const r = await fetch(`${base}?business=${business}`); return [r.status, await r.json()] as const; };

test("a review waits to be checked, then shows without the contact details", async () => {
  assert.equal(await send({ ...GOOD, status: "shown" }), 201);
  assert.deepEqual(await shown(), [200, []], "nothing shows until the dealer kit says so, whatever was sent");
  rows[0].status = "shown";
  const [, list] = await shown();
  assert.deepEqual(Object.keys(list[0]).sort(), ["area", "id", "name", "service", "stars", "text"]);
});

test("repeats, robots and floods are kept out", async () => {
  assert.equal(await send({ ...GOOD, contact: "+44 7700 900123" }), 409);
  const n = rows.length;
  assert.equal(await send({ ...GOOD, contact: "robot@x.test", website: "http://spam.test" }), 201);
  assert.equal(rows.length, n, "the hidden box was filled in, so nothing is kept");
  for (let i = 0; i < 5; i++) assert.equal(await send({ ...GOOD, contact: `p${i}@x.test` }, "flood"), 201);
  assert.equal(await send({ ...GOOD, contact: "p6@x.test" }, "flood"), 429);
  assert.equal(await send({ ...GOOD, contact: "p6@x.test" }, "someone else"), 201);
});

test("SKH's website has no reviews", async () => {
  assert.equal(await send({ ...GOOD, contact: "skh@x.test" }, "b", "skh"), 404);
  assert.equal((await shown("skh"))[0], 404);
});
