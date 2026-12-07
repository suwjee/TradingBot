import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { writeAtomicCalculationCache } from "./calculation-cache.js";
import { relevantForexEvents } from "../src/features/forex-events.js";
import { sendApiJson } from "./api-routing.js";
import { fetchProvider } from "./provider-fetch.js";

// The official XML export carries the event detail URLs; its timestamps are UTC.
const SOURCE = "https://nfs.faireconomy.media/ff_calendar_thisweek.xml";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const RETRY_DELAY = 5 * 60 * 1000;

function field(record, key) {
  const match = record.match(new RegExp(`<${key}>([\\s\\S]*?)</${key}>`));
  const value = match?.[1].trim() ?? "";
  if (value.startsWith("<![CDATA[") && value.endsWith("]]>")) return value.slice(9, -3).trim();
  const entities = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">" };
  return value.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) => entities[entity]);
}

export function parseForexCalendar(xml) {
  if (!/<weeklyevents>[\s\S]*<\/weeklyevents>/i.test(xml)) throw new Error("Forex Factory returned an invalid XML calendar.");
  return [...xml.matchAll(/<event>([\s\S]*?)<\/event>/g)].flatMap(([, record]) => {
    const title = field(record, "title");
    const currency = field(record, "country");
    const date = field(record, "date").match(/^(\d{2})-(\d{2})-(\d{4})$/);
    const time = field(record, "time").match(/^(\d{1,2}):(\d{2})(am|pm)$/i);
    const url = field(record, "url");
    if (!title || !currency || !date || !/^https:\/\/www\.forexfactory\.com\/calendar\/\d+-[\w-]+$/i.test(url)) return [];
    const [, month, day, year] = date;
    const dayAt = Date.parse(`${year}-${month}-${day}T00:00:00Z`);
    if (!Number.isFinite(dayAt)) return [];
    const at = time && Number(time[1]) >= 1 && Number(time[1]) <= 12 && Number(time[2]) < 60
      ? dayAt + ((Number(time[1]) % 12 + (time[3].toLowerCase() === "pm" ? 12 : 0)) * 60 + Number(time[2])) * 60_000
      : null;
    const id = createHash("sha256").update(`${url}\n${dayAt}\n${at ?? ""}`).digest("hex").slice(0, 24);
    return [{ id, title, currency, dayAt, at, url, impact: field(record, "impact"),
      forecast: field(record, "forecast"), previous: field(record, "previous") }];
  });
}

function weekStart(dayAt) {
  return dayAt - new Date(dayAt).getUTCDay() * DAY;
}

export function createForexCalendar(cacheRoot, { warn, fetcher = fetchProvider, now = Date.now } = {}) {
  const file = path.join(cacheRoot, "forex-calendar.json");
  let state = null;
  let nextAttempt = 0;
  let pending;
  let stale = false;
  let lastFailure;
  try {
    const raw = fs.readFileSync(file, "utf8");
    state = JSON.parse(raw);
    if (!Array.isArray(state.events) || !Number.isSafeInteger(state.fetchedAt)) throw new Error("Invalid forex calendar cache.");
    nextAttempt = state.fetchedAt + HOUR;
  } catch (error) {
    state = null;
    if (error.code !== "ENOENT") warn?.("FOREX_CACHE_LOAD_FAILED", error, { action: "The next successful refresh will replace the cache." });
  }

  function refresh() {
    if (pending) return pending;
    if (now() < nextAttempt) return Promise.resolve();
    nextAttempt = now() + HOUR;
    pending = (async () => {
      let retryDelay = RETRY_DELAY;
      try {
        const response = await fetcher(SOURCE, { signal: AbortSignal.timeout(8_000) });
        if (!response.ok) {
          const retryAfter = response.headers.get("retry-after");
          const delay = /^\d+$/.test(retryAfter ?? "") ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - now();
          if (Number.isFinite(delay)) retryDelay = Math.max(RETRY_DELAY, delay);
          throw new Error(`Forex Factory calendar export returned HTTP ${response.status}.`);
        }
        const received = parseForexCalendar(new TextDecoder("windows-1252").decode(await response.arrayBuffer()));
        if (!received.length) throw new Error("Forex Factory returned no readable events. The previous calendar was kept.");
        const latestDay = Math.max(...received.map(event => event.dayAt));
        if (state && latestDay < state.latestDay) throw new Error("Forex Factory returned an older edition of the calendar.");
        const weeks = new Set(received.map(event => weekStart(event.dayAt)));
        const relevant = received.filter(event => relevantForexEvents([event], "gold").length
          || relevantForexEvents([event], "oil").length);
        const oldest = now() - 150 * DAY;
        const archive = (state?.events ?? []).filter(event => event.dayAt >= oldest && !weeks.has(weekStart(event.dayAt)));
        const events = [...new Map([...archive, ...relevant].map(event => [event.id, event])).values()]
          .sort((a, b) => (a.at ?? a.dayAt) - (b.at ?? b.dayAt) || a.title.localeCompare(b.title));
        const updated = { fetchedAt: now(), latestDay, events };
        state = updated;
        try { writeAtomicCalculationCache(file, JSON.stringify(updated)); }
        catch (error) { warn?.("FOREX_CACHE_SAVE_FAILED", error, { action: "Check free space and write access to the project cache." }); }
        stale = false;
        lastFailure = undefined;
      } catch (error) {
        nextAttempt = now() + retryDelay;
        stale = true;
        if (lastFailure !== error.message) warn?.("FOREX_REFRESH_FAILED", error, { provider: "Forex Factory", route: "/api/forex-calendar",
          action: "Check internet access to nfs.faireconomy.media. The last saved calendar stays available." });
        lastFailure = error.message;
      } finally {
        pending = null;
      }
    })();
    return pending;
  }

  async function api(req, res) {
    if (req.method !== "GET") return sendApiJson(res, 405, { error: "GET is required." }, { Allow: "GET" });
    const asset = new URL(req.originalUrl || req.url, "http://localhost").searchParams.get("asset");
    if (asset && !["gold", "oil"].includes(asset)) return sendApiJson(res, 400, { error: "Asset must be gold or oil." });
    if (!state) await refresh();
    else void refresh();
    const events = state?.events ?? [];
    const data = asset ? relevantForexEvents(events, asset) : {
      gold: relevantForexEvents(events, "gold"), oil: relevantForexEvents(events, "oil"),
    };
    return sendApiJson(res, 200, { provider: "Forex Factory", fetchedAt: state?.fetchedAt ?? null,
      stale: stale || !state || now() - state.fetchedAt > 2 * HOUR, events: data });
  }
  return { api, refresh };
}
