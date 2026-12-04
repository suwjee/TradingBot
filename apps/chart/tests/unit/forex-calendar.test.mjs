import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createForexCalendar, parseForexCalendar } from "../../server/forex-calendar.js";
import { newsImpact, newsInstrument } from "../../src/features/forex-events.js";

const row = ({ title = "Non-Farm Employment Change", currency = "USD", date = "12-04-2026",
  time = "1:30pm", impact = "High", url = "https://www.forexfactory.com/calendar/1-us-non-farm-employment-change" } = {}) =>
  `<event><title><![CDATA[${title}]]></title><country>${currency}</country><date>${date}</date><time>${time}</time>
  <impact>${impact}</impact><forecast>75K</forecast><previous>60K</previous><url>${url}</url></event>`;
const calendar = (...rows) => `<?xml version="1.0"?><weeklyevents>${rows.join("")}</weeklyevents>`;

test("the public calendar uses UTC, preserves the detail URL and keeps unscheduled events untimed", () => {
  const [event, tentative] = parseForexCalendar(calendar(row(), row({ title: "OPEC Meetings", time: "Tentative" }),
    row({ url: "https://unknown.example/calendar/1-test" })));
  assert.equal(event.at, Date.parse("2026-12-04T13:30:00Z"));
  assert.match(event.url, /forexfactory\.com\/calendar\/1-us-/);
  assert.equal(event.forecast, "75K");
  assert.equal(tentative.at, null);
});

test("the gold and oil lists apply exact currencies, impact exclusions and the four oil exceptions", () => {
  const impact = (asset, title, currency, rating) => newsImpact(asset, { title, currency, impact: rating });
  assert.equal(newsInstrument("FOREXCOM:XAUUSD"), "gold");
  assert.equal(newsInstrument({ symbol: "USCRUDE" }), "oil");
  assert.equal(newsInstrument("UKOIL"), null);
  assert.equal(impact("gold", "Fed Chair Powell Testifies", "USD", "High"), "high");
  assert.equal(impact("oil", "Fed Chair Powell Testifies", "USD", "High"), null);
  assert.equal(impact("gold", "Non-Farm Employment Change (NFP)", "USD", "Medium"), "medium");
  assert.equal(impact("gold", "ADP Non-Farm Employment Change", "USD", "High"), null);
  assert.equal(impact("oil", "RatingDog Manufacturing PMI", "CNY", "Medium"), "medium");
  assert.equal(impact("oil", "RatingDog Manufacturing PMI", "CNY", "Low"), null);
  for (const [title, currency] of [["Crude Oil Inventories", "USD"], ["API Weekly Statistical Bulletin", "USD"],
    ["OPEC Meetings", "All"], ["OPEC-JMMC Meetings", "All"]]) {
    assert.equal(impact("oil", title, currency, "Low"), "high");
    assert.equal(impact("oil", title, currency === "All" ? "USD" : "All", "High"), null);
    assert.equal(impact("gold", title, currency, "High"), null);
  }
});

function request(service, asset = "") {
  return new Promise(resolve => service.api({ method: "GET", url: `/api/forex-calendar${asset ? "?asset=" + asset : ""}` },
    { writeHead() {}, end: text => resolve(JSON.parse(text)) }));
}

test("one concurrent refresh persists the calendar, corrects a rescheduled event and restores when offline", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "tradingbot-forex-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let time = Date.parse("2026-12-04T10:00:00Z");
  let calls = 0;
  const warnings = [];
  const services = { now: () => time, warn: (...args) => warnings.push(args),
    fetcher: async () => {
      calls++;
      if (calls === 3) throw new Error("offline");
      return new Response(calendar(row(calls === 2 ? { time: "2:30pm" } : {})));
    } };
  const service = createForexCalendar(root, services);
  const [first, oil] = await Promise.all([request(service), request(service, "oil")]);
  assert.equal(calls, 1);
  assert.equal(first.events.gold[0].at, oil.events[0].at);
  time += 60 * 60 * 1000;
  await request(service);
  await new Promise(resolve => setImmediate(resolve));
  const restarted = createForexCalendar(root, services);
  assert.deepEqual((await request(restarted, "gold")).events.map(event => event.at), [Date.parse("2026-12-04T14:30:00Z")]);
  time += 60 * 60 * 1000;
  await request(restarted);
  await new Promise(resolve => setImmediate(resolve));
  const offline = await request(restarted, "gold");
  assert.equal(offline.stale, true);
  assert.equal(offline.events.length, 1);
  assert.equal(warnings[0][0], "FOREX_REFRESH_FAILED");
});
