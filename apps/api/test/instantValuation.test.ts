import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import express from "express";
import router, { rangeFrom, readReply } from "../src/routes/instantValuation";

// A stand-in for Vehicle Data Global: no real key, no paid lookups.
const reply = (code: number, results: unknown = null) => ({ ResponseInformation: { StatusCode: code }, Results: results });
const valued = (figures: unknown, code = 0) =>
  reply(0, { ValuationDetails: { StatusCode: code, ValuationFigures: figures } });
const ENDS = { figure: "PartExchange", lows: ["Auction", "TradeAverage"] };
const GOOD = valued({ PartExchange: 9876 });

let next: { status: number; body: unknown } = { status: 200, body: GOOD };
let calls = 0;
let vdg: Server, api: Server, base = "";
const listen = (s: Server) => new Promise<number>((ok) => s.listen(0, "127.0.0.1", () => ok((s.address() as AddressInfo).port)));

before(async () => {
  vdg = createServer((_q, res) => {
    calls++;
    res.writeHead(next.status, { "Content-Type": "application/json" });
    res.end(typeof next.body === "string" ? next.body : JSON.stringify(next.body));
  });
  process.env.VDG_API_URL = `http://127.0.0.1:${await listen(vdg)}/`;
  process.env.VDG_API_KEY = "test";
  process.env.INSTANT_VALUE_DAILY_CAP = "3";
  api = createServer(express().use(express.json()).use("/v", router));
  base = `http://127.0.0.1:${await listen(api)}/v`;
});
after(() => { vdg.close(); api.close(); });

const ask = async (reg: string, who: string) => {
  const r = await fetch(base, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": who },
    body: JSON.stringify({ reg, mileage: "42,000" }),
  });
  return [r.status, await r.json()];
};

test("a payment failure is tried again, and doesn't use up the day's lookups", async () => {
  next = { status: 200, body: reply(3) };
  for (let i = 0; i < 5; i++) assert.deepEqual(await ask("AB12CDE", `a${i}`), [502, { error: "unavailable" }]);
  assert.equal(calls, 5);
  next = { status: 200, body: GOOD };
  assert.deepEqual(await ask("AB12CDE", "b"), [200, { reg: "AB12CDE", mileage: 42000, low: null, offer: 9870, car: null }]);
  await ask("AB12CDE", "b");
  assert.equal(calls, 6, "a real price is remembered");
});

test("a plate on retention gets no price, and is only paid for once", async () => {
  process.env.INSTANT_VALUE_DAILY_CAP = "4";
  next = { status: 200, body: { ...GOOD, ResponseInformation: { StatusCode: 21 } } };
  const start = calls;
  for (let i = 0; i < 2; i++) assert.deepEqual(await ask("RT11AAA", "r"), [404, { error: "no_value", car: null }]);
  assert.equal(calls, start + 1);
});

test("a real 'no value' is remembered, and the daily cap still holds", async () => {
  next = { status: 200, body: reply(2) };
  const start = calls;
  assert.equal((await ask("CD12AAA", "c"))[0], 404);
  assert.equal((await ask("CD12AAA", "c"))[0], 404);
  assert.equal(calls, start + 1);
  next = { status: 200, body: "not json" };
  assert.equal((await ask("EF12AAA", "d"))[0], 502);
  assert.equal((await ask("EF12AAA", "d"))[0], 429, "four lookups used: the cap");
});

test("the car's make and model come with the price, or without one, but never for a plate on retention", async () => {
  process.env.INSTANT_VALUE_DAILY_CAP = "100";
  const named = (figures: unknown, code = 0) => reply(0, { ValuationDetails: {
    StatusCode: code, VehicleDescription: "  Audi A3  Sportback ", ValuationFigures: figures } });
  next = { status: 200, body: named({ PartExchange: 9876 }) };
  const start = calls;
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(await ask("GH12AAA", "n"), [200, { reg: "GH12AAA", mileage: 42000, low: null, offer: 9870, car: "Audi A3 Sportback" }]);
  }
  assert.equal(calls, start + 1, "one paid lookup");
  next = { status: 200, body: named({ PartExchange: 0 }) };
  assert.deepEqual(await ask("GH13AAA", "n"), [404, { error: "no_value", car: "Audi A3 Sportback" }]);
  next = { status: 200, body: named({ PartExchange: 9876 }, 21) };
  assert.deepEqual(await ask("GH14AAA", "n"), [404, { error: "no_value", car: null }]);
});

test("the customer gets a range, lowest first, and one price when there is only one", async () => {
  next = { status: 200, body: valued({ PartExchange: 13609, TradeAverage: 13255 }) };
  assert.deepEqual(await ask("JK12AAA", "g"), [200, { reg: "JK12AAA", mileage: 42000, low: 13250, offer: 13600, car: null }]);
  const range = (figures: unknown, less = 0) => rangeFrom({ ValuationFigures: figures }, ENDS, less);
  assert.deepEqual(range({ PartExchange: 9000, TradeAverage: 9500 }), { low: 9000, offer: 9500 }); // the other way round
  assert.deepEqual(range({ TradeAverage: 9500 }), { low: null, offer: 9500 });
  assert.deepEqual(range({ PartExchange: 9001, TradeAverage: 9004 }), { low: null, offer: 9000 }); // the same once rounded
  assert.deepEqual(range({ PartExchange: 9500, TradeAverage: 9000 }, 500), { low: 8500, offer: 9000 });
  assert.equal(range({ PartExchange: 0 }), null);
});

test("the range starts from the auction price only when it is below trade average", async () => {
  const see = async (reg: string, figures: unknown) => {
    next = { status: 200, body: valued(figures) };
    const [, a] = await ask(reg, reg);
    return [a.low, a.offer];
  };
  assert.deepEqual(await see("LM12AAA", { PartExchange: 13600, TradeAverage: 13250, Auction: 13100 }), [13100, 13600]);
  assert.deepEqual(await see("LM13AAA", { PartExchange: 13600, TradeAverage: 13250, Auction: 13400 }), [13250, 13600]);
  assert.deepEqual(await see("LM14AAA", { PartExchange: 13600, TradeAverage: 13250 }), [13250, 13600]);
  assert.deepEqual(await see("LM15AAA", { PartExchange: 13600, Auction: 13100 }), [13100, 13600]);
  process.env.INSTANT_VALUE_LOW = "TradePoor"; // the setting still wins
  assert.deepEqual(await see("LM16AAA", { PartExchange: 13600, TradeAverage: 13250, Auction: 13100, TradePoor: 12100 }), [12100, 13600]);
  delete process.env.INSTANT_VALUE_LOW;
});

test("what each reply means", () => {
  const kind = (status: number, body: unknown) => readReply(status, body, ENDS, 0).kind;
  assert.equal(kind(402, reply(3)), "failed");
  assert.equal(kind(404, reply(8)), "failed"); // wrong package name, not "no value"
  assert.equal(kind(404, reply(2)), "none");
  assert.equal(kind(500, null), "failed");
  assert.equal(kind(200, reply(0, {})), "failed");
  assert.equal(kind(200, valued(null, 10)), "failed"); // the supplier behind the valuation is down
  assert.equal(kind(200, valued({ PartExchange: 0 })), "none");
  assert.equal(kind(200, valued({ PartExchange: 9876 }, 21)), "none"); // retention, on the document only
  assert.equal(kind(200, valued({ PartExchange: 9876 }, 24)), "offer"); // a milder warning still gets a price
  assert.equal(kind(200, GOOD), "offer");
});
