// @ts-check
/**
 * Data layer: URL builders, loaders, the last-good-copy cache and the `useSource` hook.
 *
 * Layout of the data code:
 *   net.js          fetching: shared in-flight requests, 30 s memo (LRU, TTL per category), retries
 *   parsers.js      ESPN parsers (validate structure, skip bad records, never invent values)
 *   availability.js player availability states
 *   news.js         news.json parsing, classification and ranking
 *
 * Every source is addressed by a key: "standings", "news", "scoreboard", or "<kind>:<id>" for
 * per-club / per-match data ("schedule:<espnId>", "roster:<espnId>", "summary:<eventId>"). Each loads on its own.
 * The last good copy of each key is kept in localStorage so a page paints instantly on the next visit
 * (clearly marked as stale), then refreshes in the background.
 *
 * Browser requests only go to CORS-enabled ESPN endpoints (schedule, standings, roster, scoreboard,
 * summary; never /teams/:id) and to this site's own data/*.json, written by the data pipeline.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FetchError } from "./errors.js";
import { clearMemo, fetchJSON, getNetDiagnostics } from "./net.js";
import { parseMonths, parseRoster, parseSchedules, parseStandings, parseSummary } from "./parsers.js";
import { parseNewsFile } from "./news.js";
import { parseLeague } from "./league.js";
import { parseAthlete, parseGamelog } from "./player.js";
import { parseAthleteSeason, parseStats } from "./stats.js";
import { parseFpl } from "./fpl.js";
import { parseStatus } from "./status.js";
import { parseArchiveIndex, parseArchiveSeason } from "./archive.js";
import { persistentStats, resetDiagnostics } from "./diagnostics.js";
import { isObj } from "./validate.js";
import { OUTLETS } from "./sources.js";
import { bumpRefreshEpoch, useRefreshEpoch } from "./refresh.js";

export { FetchError, clearMemo, fetchJSON };

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const ESPN_CORE = "https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/seasons";
const ESPN_ATHLETES = "https://site.web.api.espn.com/apis/common/v3/sports/soccer/eng.1/athletes";

export const URLS = {
  /** `soccer/all` includes cup and European games; eng.1 is the fallback. */
  schedule: (/** @type {string} */ espnId, scope = "all") =>
    `${ESPN}/${scope === "league" ? "eng.1" : "all"}/teams/${espnId}/schedule`,
  roster: (/** @type {string} */ espnId) => `${ESPN}/eng.1/teams/${espnId}/roster`,
  standings: "https://site.web.api.espn.com/apis/v2/sports/soccer/eng.1/standings",
  /**
   * League-wide fixtures/results. `dates` is one day, "YYYYMMDD"; omitted = ESPN's current round. Date ranges
   * ("YYYYMMDD-YYYYMMDD") returned HTTP 400 when checked on 2026-11-19, so don't rely on them.
   */
  scoreboard: (/** @type {string | undefined} */ dates) => `${ESPN}/eng.1/scoreboard${dates ? `?dates=${dates}` : ""}`,
  /** A whole month, "YYYYMM". Always with `limit`, or ESPN cuts the list short. */
  scoreboardMonth: (/** @type {string} */ month) => `${ESPN}/eng.1/scoreboard?dates=${month}&limit=100`,
  /** A player's bio (CORS OK; this host, not the plain site API). */
  athlete: (/** @type {string} */ id) => `${ESPN_ATHLETES}/${id}`,
  /** A player's season totals from ESPN's core API (any season; CORS OK). */
  athleteSeason: (/** @type {string} */ id, /** @type {string} */ year) =>
    `${ESPN_CORE}/${year}/types/1/athletes/${id}/statistics`,
  /** A player's league matches this season, with per-match stats. */
  gamelog: (/** @type {string} */ id) => `${ESPN_ATHLETES}/${id}/gamelog`,
  summary: (/** @type {string} */ eventId, league = "all") => `${ESPN}/${league || "all"}/summary?event=${eventId}`,
};

/** Same-origin files written by scripts/fetch-data.mjs (public/data/ → <BASE>data/). */
export const dataUrl = (/** @type {string} */ name) => `${import.meta.env?.BASE_URL ?? "/"}data/${name}`;

/** Where each kind of data comes from, for the "source · fetched at" line every section shows. */
export const SOURCES = {
  schedule: { name: "ESPN", detail: "club schedule" },
  roster: { name: "ESPN", detail: "squad and injury list" },
  standings: { name: "ESPN", detail: "Premier League table" },
  scoreboard: { name: "ESPN", detail: "Premier League scoreboard" },
  summary: { name: "ESPN", detail: "match summary" },
  scoreboards: { name: "ESPN", detail: "live scores for this gameweek" },
  months: { name: "ESPN", detail: "Premier League scoreboard, by month" },
  athlete: { name: "ESPN", detail: "player profile" },
  gamelog: { name: "ESPN", detail: "player's match log" },
  athleteSeason: { name: "ESPN", detail: "player's season statistics" },
  stats: {
    name: "ESPN and Fantasy Premier League",
    detail: "season statistics, collected by this site's data pipeline",
  },
  fpl: {
    name: "Fantasy Premier League",
    detail: "prices, points and fixture difficulty, collected by this site's data pipeline",
  },
  league: {
    name: "Fantasy Premier League and ESPN",
    detail: "gameweeks, form and leaders, collected by this site's data pipeline",
  },
  status: { name: "This site’s data pipeline", detail: "report of its last run" },
  archive: { name: "ESPN", detail: "past seasons, built once by this site's data pipeline" },
  archiveSeason: { name: "ESPN", detail: "past seasons, built once by this site's data pipeline" },
  news: {
    name: Object.values(OUTLETS)
      .map((o) => o.name)
      .join(", "),
    detail: "news feeds, collected by this site's data pipeline",
  },
};

/**
 * Data older than this (by `asOf`) is shown as stale even straight after a successful fetch. Matters for
 * news: the pipeline runs every 4 hours, so a news.json older than ~2 missed runs means it has stopped.
 * @type {Record<string, number>}
 */
export const STALE_AFTER_MS = {
  news: 10 * 3600e3,
  league: 10 * 3600e3,
  stats: 10 * 3600e3,
  fpl: 10 * 3600e3,
  status: 10 * 3600e3,
};

/**
 * When the data itself was produced: the pipeline's `generatedAt` for news, otherwise the fetch time.
 * @param {string} key
 * @param {any} data
 * @param {Date | null} savedAt
 * @returns {Date | null}
 */
export function asOfOf(key, data, savedAt) {
  const kind = kindOf(key);
  if (
    (kind === "news" || kind === "league" || kind === "stats" || kind === "fpl" || kind === "status") &&
    data?.generatedAt instanceof Date &&
    !Number.isNaN(data.generatedAt.getTime())
  ) {
    return data.generatedAt;
  }
  return savedAt;
}

/** "schedule:<espnId>" → "schedule". @param {string} key */
export const kindOf = (key) => key.split(":")[0];

/* ────────────────────────────── Loaders ────────────────────────────── */

/**
 * @typedef {{ data: any, warnings?: string[], partial?: boolean }} LoadResult
 * Each loader returns a LoadResult or throws (a FetchError) if nothing usable came back. `partial` marks a
 * fallback answer (shown, but never saved over a complete copy).
 */

export const LOADERS = {
  /** @param {string} espnId @returns {Promise<LoadResult>} */
  schedule: async (espnId) => {
    const pair = (/** @type {string} */ base) => Promise.all([fetchJSON(base), fetchJSON(`${base}?fixture=true`)]);
    try {
      return { data: parseSchedules(await pair(URLS.schedule(espnId)), espnId) };
    } catch {
      return {
        data: parseSchedules(await pair(URLS.schedule(espnId, "league")), espnId),
        warnings: ["Showing Premier League matches only"],
        partial: true,
      };
    }
  },
  /** @param {string} espnId @returns {Promise<LoadResult>} */
  roster: async (espnId) => ({ data: parseRoster(await fetchJSON(URLS.roster(espnId))) }),
  /** @returns {Promise<LoadResult>} */
  standings: async () => ({ data: parseStandings(await fetchJSON(URLS.standings)) }),
  /** @param {string} [dates] @returns {Promise<LoadResult>} */
  scoreboard: async (dates) => ({ data: parseSchedules([await fetchJSON(URLS.scoreboard(dates))], null) }),
  /**
   * Several days of the league scoreboard (one request per day, "YYYYMMDD"), merged: a gameweek's live scores.
   * @param {string[]} days @returns {Promise<LoadResult>}
   */
  scoreboards: async (days) => ({
    data: parseSchedules(await Promise.all(days.map((d) => fetchJSON(URLS.scoreboard(d)))), null),
  }),
  /**
   * Whole months of the league scoreboard ("YYYYMM"), for browsing by date: one request each. If only some
   * arrive, they are shown and the rest reported.
   * @param {string[]} months @returns {Promise<LoadResult>}
   */
  months: async (months) => {
    const got = await Promise.allSettled(months.map((m) => fetchJSON(URLS.scoreboardMonth(m))));
    const ok = got.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = got.find((r) => r.status === "rejected");
    if (!ok.length && failed) throw failed.reason;
    return {
      data: parseMonths(ok),
      warnings: failed ? ["ESPN did not send one of the months needed, so some matches may be missing"] : [],
      partial: !!failed,
    };
  },
  /** @param {string} id @returns {Promise<LoadResult>} */
  athlete: async (id) => ({ data: parseAthlete(await fetchJSON(URLS.athlete(id))) }),
  /** @param {string} id @returns {Promise<LoadResult>} */
  gamelog: async (id) => ({ data: parseGamelog(await fetchJSON(URLS.gamelog(id))) }),
  /** @param {string} id @param {string} year @returns {Promise<LoadResult>} */
  athleteSeason: async (id, year) => {
    try {
      return { data: parseAthleteSeason(await fetchJSON(URLS.athleteSeason(id, year))) };
    } catch (err) {
      // ESPN answers 404 for a season the player has no Premier League record in: that is "none", not an error.
      if (/** @type {any} */ (err)?.status === 404) return { data: null };
      throw err;
    }
  },
  /** Season team and player statistics from the data pipeline. @returns {Promise<LoadResult>} */
  stats: async () => {
    const data = parseStats(await fetchJSON(dataUrl("stats.json")));
    const warnings = [];
    if (data.carriedOver.length) warnings.push(`Not refreshed at the last update: ${data.carriedOver.join(", ")}`);
    if (data.missing.length) warnings.push(`Unavailable: ${data.missing.join(", ")}`);
    return { data, warnings };
  },
  /** Fantasy Premier League players and fixtures from the data pipeline. @returns {Promise<LoadResult>} */
  fpl: async () => {
    const data = parseFpl(await fetchJSON(dataUrl("fpl.json")));
    return { data, warnings: data.carriedOver ? ["Not refreshed at the last update"] : [] };
  },
  /** The archive's index. A site that has no archive yet answers 404: an empty index, not an error. */
  archive: async () => {
    try {
      return { data: parseArchiveIndex(await fetchJSON(dataUrl("archive/index.json"))) };
    } catch (err) {
      if (/** @type {any} */ (err)?.status === 404)
        return { data: { generatedAt: new Date(0), clubs: {}, seasons: [] } };
      throw err;
    }
  },
  /** One completed season. @param {string} year @returns {Promise<LoadResult>} */
  archiveSeason: async (year) => ({ data: parseArchiveSeason(await fetchJSON(dataUrl(`archive/${year}.json`))) }),
  /** The pipeline's run report, for the data status page. @returns {Promise<LoadResult>} */
  status: async () => ({ data: parseStatus(await fetchJSON(dataUrl("meta.json"))) }),
  /** Gameweeks, fixtures, form and leaders from the data pipeline. @returns {Promise<LoadResult>} */
  league: async () => {
    const data = parseLeague(await fetchJSON(dataUrl("league.json")));
    const warnings = [];
    if (data.carriedOver.length) warnings.push(`Not refreshed at the last update: ${data.carriedOver.join(", ")}`);
    if (data.missing.length) warnings.push(`Unavailable: ${data.missing.join(", ")}`);
    return { data, warnings };
  },
  /** @param {string} eventId @param {string} [league] @returns {Promise<LoadResult>} */
  summary: async (eventId, league) => ({ data: parseSummary(await fetchJSON(URLS.summary(eventId, league))) }),
  /**
   * News from the data pipeline. meta.json is optional: without it the news still shows, with a warning.
   * @returns {Promise<LoadResult>}
   */
  news: async () => {
    const [news, meta] = await Promise.allSettled([fetchJSON(dataUrl("news.json")), fetchJSON(dataUrl("meta.json"))]);
    if (news.status === "rejected") throw news.reason;
    const { generatedAt, items } = parseNewsFile(news.value);
    const warnings = [];
    let feeds = null;
    if (meta.status === "fulfilled" && isObj(meta.value) && Array.isArray(meta.value.feeds)) {
      feeds = meta.value.feeds.filter(isObj).map((/** @type {any} */ f) => ({
        club: f.club ?? null,
        outlet: f.outlet ?? null,
        ok: f.ok === true,
        items: Number.isFinite(f.items) ? f.items : 0,
      }));
      const failed = feeds.filter((/** @type {any} */ f) => !f.ok).length;
      if (failed) warnings.push(`${failed} of ${feeds.length} news feeds failed at the last update`);
    } else {
      warnings.push("Feed status unavailable");
    }
    return { data: { generatedAt, items, feeds }, warnings };
  },
};

/**
 * The loader for a key, or null for an unknown key.
 * @param {string} key
 * @returns {(() => Promise<LoadResult>) | null}
 */
const DIGITS = /^[0-9]+$/;

export function loaderFor(key) {
  const [kind, id, extra] = key.split(":");
  switch (kind) {
    case "standings":
    case "news":
    case "league":
    case "stats":
    case "fpl":
    case "status":
    case "archive":
      return id ? null : LOADERS[kind];
    case "archiveSeason":
      return id && /^\d{4}$/.test(id) ? () => LOADERS.archiveSeason(id) : null;
    case "athleteSeason":
      return id && extra && DIGITS.test(id) && DIGITS.test(extra) ? () => LOADERS.athleteSeason(id, extra) : null;
    case "scoreboards": {
      const days = (id ?? "").split(",").filter((d) => /^\d{8}$/.test(d));
      return days.length ? () => LOADERS.scoreboards(days) : null;
    }
    case "months": {
      const months = (id ?? "").split(",").filter((m) => /^\d{6}$/.test(m));
      return months.length ? () => LOADERS.months(months) : null;
    }
    case "scoreboard":
      return () => LOADERS.scoreboard(id || undefined);
    case "schedule":
    case "roster":
      return id ? () => LOADERS[kind](id) : null;
    case "athlete":
    case "gamelog":
      return id && DIGITS.test(id) ? () => LOADERS[kind](id) : null;
    case "summary":
      return id ? () => LOADERS.summary(id, extra) : null;
    default:
      return null;
  }
}

/* ────────────────────────────── Persistent cache ────────────────────────────── */

/**
 * Version of what is saved. Bump it by hand when a parser's output shape changes, so copies saved by older
 * code are dropped instead of reaching new components. (Not a build hash: that would wipe every visitor's
 * last good copy on each deploy.) Older `plh-cache-v*` keys are removed on the next write.
 * Also bump it when a pipeline file gains a field the UI reads: a copy inside its fresh window is used without a
 * request, so without a bump visitors would see the old shape for up to that window.
 *   3: league.json gained `minutes` (Phase 8).
 *   4: the match summary gained `timeline` and `h2h` (Phase 11).
 *   5: matches gained `details` (scorers, red cards); fpl.json rules gained the squad limits (v3).
 *   7: matches gained `bookings` (yellow cards).
 *   8: fpl.json gained `season`, `chips`, the saved free transfer rule and players' goals and assists.
 *   9: athleteSeason gained passing, defending and goalkeeping figures (Phase 7 comparison).
 */
export const CACHE_VERSION = 9;
export const CACHE_KEY = `plh-cache-v${CACHE_VERSION}`;
export const ANY_CACHE_VERSION = /^plh-cache-v\d+$/;

const MIN = 60e3;
const DAY = 86400e3;

/**
 * Settings for the last-good-copy cache in localStorage, by full key or by kind, with a "default".
 *   maxBytes   serialised size cap; the oldest-saved sources are evicted to stay under it
 *   maxAgeMs   how long a saved copy may still be shown (as stale); older copies are dropped
 *   freshMs    how long a saved copy counts as current: shown as not stale, and not refetched on mount
 *              (stale-while-revalidate after that). 0 for anything live: scores, schedules, match pages.
 *              The Refresh button and the 10-minute auto-refresh always fetch.
 * @type {{ maxBytes: number, maxAgeMs: Record<string, number>, freshMs: Record<string, number> }}
 */
export const cacheConfig = {
  maxBytes: 2_000_000,
  maxAgeMs: {
    default: 3 * DAY,
    scoreboard: 1 * DAY, // a day-old scoreboard is still worth showing, marked stale, while offline
    standings: 2 * DAY,
    news: 2 * DAY,
    league: 2 * DAY,
    scoreboards: 1 * DAY,
    schedule: 3 * DAY,
    roster: 7 * DAY, // squads change slowly
    athlete: 7 * DAY,
    stats: 2 * DAY,
    fpl: 2 * DAY,
    athleteSeason: 7 * DAY,
    gamelog: 3 * DAY,
    summary: 14 * DAY, // a finished match's summary doesn't change
  },
  freshMs: {
    default: 0,
    standings: 5 * MIN,
    news: 15 * MIN,
    league: 15 * MIN,
    roster: 30 * MIN,
    athlete: 30 * MIN,
    stats: 15 * MIN,
    fpl: 15 * MIN,
    athleteSeason: 60 * MIN,
    gamelog: 10 * MIN,
  },
};

/** @param {{ maxBytes?: number, maxAgeMs?: Record<string, number>, freshMs?: Record<string, number> }} [partial] */
export function configureCache(partial = {}) {
  if (partial.maxBytes != null) cacheConfig.maxBytes = partial.maxBytes;
  if (partial.maxAgeMs) Object.assign(cacheConfig.maxAgeMs, partial.maxAgeMs);
  if (partial.freshMs) Object.assign(cacheConfig.freshMs, partial.freshMs);
}
/** @param {Record<string, number>} table @param {string} key */
const setting = (table, key) => table[key] ?? table[kindOf(key)] ?? table.default;
const maxAgeOf = (/** @type {string} */ key) => setting(cacheConfig.maxAgeMs, key);
/** Is a copy saved at `savedAt` still current for this key? @param {string} key @param {Date} savedAt */
export const isFresh = (key, savedAt, now = Date.now()) => now - savedAt.getTime() < setting(cacheConfig.freshMs, key);

const DATE_KEYS = new Set([
  "date",
  "updated",
  "savedAt",
  "dob",
  "generatedAt",
  "kickoff",
  "deadline",
  "gameweeksAt",
  "formAt",
  "leadersAt",
  "minutesAt",
  "asOf",
  "playersAt",
]);
const revive = (/** @type {string} */ k, /** @type {unknown} */ v) =>
  DATE_KEYS.has(k) && typeof v === "string" ? new Date(v) : v;
const validDate = (/** @type {unknown} */ d) => d instanceof Date && !Number.isNaN(d.getTime());

/**
 * Cached data crosses a JSON round trip (and possibly an older version of the app), so check it
 * before it reaches the UI: anything that would later throw on `match.date.getTime()` is dropped.
 * @param {any} data
 */
function sanitizeSchedule(data) {
  if (!data || !Array.isArray(data.fixtures) || !Array.isArray(data.results)) return null;
  const ok = (/** @type {any} */ m) => m && typeof m === "object" && validDate(m.date);
  return { ...data, fixtures: data.fixtures.filter(ok), results: data.results.filter(ok) };
}
/** @param {any} data */
function sanitizeNews(data) {
  if (!data || !Array.isArray(data.items)) return null;
  const items = data.items.filter(
    (/** @type {any} */ i) => i && typeof i === "object" && (i.date === null || validDate(i.date)),
  );
  return { ...data, items };
}
/** Checks by kind, so every "schedule:<espnId>" key is sanitised. */
/** @type {Record<string, (data: any) => any>} */
const CACHE_CHECKS = {
  schedule: sanitizeSchedule,
  scoreboard: sanitizeSchedule,
  scoreboards: sanitizeSchedule,
  news: sanitizeNews,
  fpl: (/** @type {any} */ d) => {
    try {
      return isObj(d) ? parseFpl(d) : null;
    } catch {
      return null;
    }
  },
  // A saved league file is re-checked like a fresh one (dates revived, malformed records dropped).
  league: (/** @type {any} */ d) => {
    try {
      return isObj(d)
        ? parseLeague({
            ...d,
            asOf: { gameweeks: d.gameweeksAt, form: d.formAt, leaders: d.leadersAt, minutes: d.minutesAt },
          })
        : null;
    } catch {
      return null;
    }
  },
};

/**
 * One parsed copy of the cache blob (up to maxBytes), reused while the stored string is unchanged and
 * replaced by writeCache, so mounting several sources doesn't re-parse it each time.
 * @type {{ raw: string | null, parsed: Record<string, any> }}
 */
let cacheCopy = { raw: null, parsed: {} };
function parsedCache() {
  const raw = localStorage.getItem(CACHE_KEY);
  if (!raw) return {};
  if (raw !== cacheCopy.raw) {
    const parsed = JSON.parse(raw, revive);
    cacheCopy = { raw, parsed: isObj(parsed) ? parsed : {} };
  }
  return cacheCopy.parsed;
}

/**
 * @typedef {{ data: any, savedAt: Date, partial?: boolean }} CacheEntry
 */

/**
 * One saved source if it is within its maximum age and well-formed, else null. Checks only that key, so a
 * component mounting one source doesn't sanitise every other saved source.
 * @param {string} key
 * @returns {CacheEntry | null}
 */
export function readCacheEntry(key, now = Date.now()) {
  try {
    const v = parsedCache()[key];
    if (!v || !validDate(v.savedAt)) return null;
    if (now - v.savedAt.getTime() >= maxAgeOf(key)) {
      persistentStats.expired++;
      return null;
    }
    const check = CACHE_CHECKS[kindOf(key)];
    const data = check ? check(v.data) : v.data;
    return data == null ? null : { ...v, data };
  } catch {
    return null;
  }
}

/**
 * Every saved source that is still within its maximum age and well-formed: { [key]: { data, savedAt } }.
 * @returns {Record<string, CacheEntry>}
 */
export function readCache(now = Date.now()) {
  /** @type {Record<string, CacheEntry>} */
  const out = {};
  let keys = [];
  try {
    keys = Object.keys(parsedCache());
  } catch {
    return out;
  }
  for (const key of keys) {
    const entry = readCacheEntry(key, now);
    if (entry) out[key] = entry;
  }
  return out;
}

/** Removes saved copies written by other cache versions. */
function dropOtherVersions() {
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k !== CACHE_KEY && ANY_CACHE_VERSION.test(k)) localStorage.removeItem(k);
  }
}

/**
 * Saves one source. Expired copies of other sources are pruned first; then, if the whole cache would exceed
 * `maxBytes`, or the browser refuses the write (quota), the oldest-saved *other* sources are evicted.
 * Returns whether the write happened.
 * @param {string} key
 * @param {unknown} data
 * @param {Date} [savedAt]
 * @param {{ partial?: boolean }} [opts]
 */
export function writeCache(key, data, savedAt = new Date(), { partial = false } = {}) {
  try {
    dropOtherVersions();
    /** @type {Record<string, any>} */
    let all;
    try {
      all = { ...parsedCache() };
    } catch {
      all = {}; // unreadable blob: start again
    }
    const now = savedAt.getTime(); // the moment of this write
    for (const [k, v] of Object.entries(all)) {
      const t = new Date(v?.savedAt ?? 0).getTime();
      if (k !== key && !(now - t < maxAgeOf(k))) {
        delete all[k];
        persistentStats.expired++;
      }
    }
    all[key] = partial ? { data, savedAt, partial: true } : { data, savedAt };
    const oldestOther = () =>
      Object.entries(all)
        .filter(([k]) => k !== key)
        .sort((a, b) => new Date(a[1]?.savedAt ?? 0).getTime() - new Date(b[1]?.savedAt ?? 0).getTime())[0];
    let json = JSON.stringify(all);
    while (json.length > cacheConfig.maxBytes) {
      const victim = oldestOther();
      if (!victim) {
        persistentStats.rejected++; // this source alone is over the limit
        return false;
      }
      delete all[victim[0]];
      persistentStats.evicted++;
      json = JSON.stringify(all);
    }
    for (let tries = 0; ; tries++) {
      try {
        localStorage.setItem(CACHE_KEY, json);
        cacheCopy = { raw: json, parsed: all }; // no re-parse: `all` is what was just stored
        persistentStats.bytes = json.length;
        return true;
      } catch (err) {
        const victim = tries < 4 ? oldestOther() : null;
        if (!victim) throw err;
        delete all[victim[0]];
        persistentStats.evicted++;
        json = JSON.stringify(all);
      }
    }
  } catch {
    persistentStats.writeFailures++; // storage full or unavailable: caching is optional
    return false;
  }
}

/**
 * Cache and provider counters for debugging; also available in the console as `plhDiagnostics()`, and cleared
 * only when asked, with `plhDiagnostics.reset()`.
 */
export const getDiagnostics = () => getNetDiagnostics();
if (typeof window !== "undefined")
  /** @type {any} */ (window).plhDiagnostics = Object.assign(() => getDiagnostics(), { reset: resetDiagnostics });

/* ────────────────────────────── Shared loading ────────────────────────────── */

/** Kinds whose real answer is never empty. */
/**
 * Kinds never written to localStorage: a month of matches would crowd out everything else, and the data status
 * page must show what the site serves now, not a saved answer.
 */
const NEVER_SAVED = new Set(["months", "status", "archive", "archiveSeason"]);

const NEVER_EMPTY = new Set(["standings", "roster", "news", "league"]);

/** Kinds whose data says which matches are in play. */
const LIVE_KINDS = new Set(["scoreboard", "scoreboards", "schedule", "summary", "months"]);

/**
 * A copy of `data` in which no match is in play: ESPN's "in" becomes "pre". A saved answer is only a record of how
 * things stood, so it may keep its score but must not be shown as live (the live mark, "Live now", the live count,
 * polling and alerts all key off "in"). Dates and other non-plain values are shared, not copied.
 * @template T
 * @param {T} data
 * @returns {T}
 */
export function unliveData(data) {
  /** @param {any} v @returns {any} */
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v === null || typeof v !== "object" || Object.getPrototypeOf(v) !== Object.prototype) return v;
    const out = /** @type {Record<string, any>} */ ({});
    for (const [k, x] of Object.entries(v)) out[k] = k === "state" && x === "in" ? "pre" : walk(x);
    return out;
  };
  return walk(data);
}

/** @type {Map<string, { token: number, promise: Promise<LoadResult & { savedAt: Date, fromCache?: boolean }> }>} */
const flights = new Map();
/** @type {Map<string, number>} */
const newest = new Map();
let tokens = 0;

/**
 * Loads one key. Callers asking for a key that is already loading share that request, unless
 * `force` is set (a refresh), in which case a new request starts and only the newest result is
 * written to the cache, so an older, slower response can't overwrite fresher data.
 * @param {string} key
 * @param {{ force?: boolean, loader?: () => Promise<LoadResult> }} [opts]
 */
export function loadSource(key, { force = false, loader } = {}) {
  const running = flights.get(key);
  if (running && !force) return running.promise;
  const load = loader ?? loaderFor(key);
  if (!load) return Promise.reject(new FetchError(`Unknown data source "${key}"`, "data"));
  const token = ++tokens;
  newest.set(key, token);
  const promise = (async () => {
    const { data, warnings = [], partial = false } = await load();
    const savedAt = new Date();
    if (newest.get(key) !== token) return { data, warnings, savedAt };
    const saved = readCacheEntry(key);
    // A table, squad or news file is never really empty: an empty answer is a provider fault, so keep
    // showing (and keep) the last good copy rather than replacing it.
    if (saved && NEVER_EMPTY.has(kindOf(key)) && isEmptyData(data) && !isEmptyData(saved.data)) {
      return {
        data: saved.data,
        warnings: [...warnings, "The provider returned no data; showing the last good copy"],
        savedAt: saved.savedAt,
        fromCache: true,
      };
    }
    // A fallback answer is shown, but never saved over a complete copy.
    if (!NEVER_SAVED.has(kindOf(key)) && !(partial && saved && !saved.partial))
      writeCache(key, data, savedAt, { partial });
    return { data, warnings, savedAt };
  })().finally(() => {
    if (flights.get(key)?.token === token) flights.delete(key);
  });
  flights.set(key, { token, promise });
  return promise;
}

/** The Refresh button: drop the 30 s memo and tell every mounted source to reload. */
export function refreshAll() {
  clearMemo();
  bumpRefreshEpoch();
}

/** Test helper. */
export function resetSourceState() {
  flights.clear();
  newest.clear();
}

/* ────────────────────────────── Hook ────────────────────────────── */

/**
 * @typedef {"loading" | "ok" | "empty" | "refreshing" | "error" | "idle"} SourceStatus
 * @typedef {{
 *   status: SourceStatus, data: any, rawData: any, error: string | null, warnings: string[], savedAt: Date | null,
 *   asOf: Date | null, stale: boolean, empty: boolean, source: { name: string, detail: string } | null, reload: () => Promise<boolean>
 * }} SourceState
 */

/** Default emptiness test: no rows / items / players / fixtures-and-results. @param {any} data */
export function isEmptyData(data) {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (Array.isArray(data.rows)) return data.rows.length === 0;
  if (Array.isArray(data.items)) return data.items.length === 0;
  if (Array.isArray(data.players)) return data.players.length === 0;
  if (Array.isArray(data.fixtures) && Array.isArray(data.results)) return !data.fixtures.length && !data.results.length;
  return false;
}

/** @param {string | null} key */
function initial(key) {
  const cached = key ? readCacheEntry(key) : null;
  if (key) cached ? persistentStats.hits++ : persistentStats.misses++;
  const current = cached != null && key != null && isFresh(key, cached.savedAt);
  return {
    key,
    status: /** @type {SourceStatus} */ (key ? (current ? "ok" : cached ? "refreshing" : "loading") : "idle"),
    data: cached?.data ?? null,
    error: /** @type {string | null} */ (null),
    warnings: /** @type {string[]} */ ([]),
    savedAt: cached?.savedAt ?? null,
    // The data is current: it arrived from the network while mounted, or is a saved copy inside its fresh window.
    fresh: current,
  };
}

/**
 * One data source for a component. Shows the last good copy at once (if any), then loads fresh data;
 * reloads on refreshAll(). Pass `null` as the key to load nothing (e.g. before a club is known).
 *
 *   status    loading (nothing to show yet) · refreshing (showing older data, fetching) · ok · empty ·
 *             error (see `error`; `data` may still hold the last good copy) · idle (no key)
 *   stale     true when `data` is a saved copy, a refresh failed, or `asOf` is older than
 *             STALE_AFTER_MS for this kind, so the UI can say so
 *   rawData   `data` exactly as loaded, for deciding whether to keep polling: `data` itself never shows a saved copy of
 *             live data as in play, but one failed poll must not stop the polling of a match that was
 *   savedAt   when `data` was fetched; `source` names where it came from
 *   asOf      when the data was produced (news: the pipeline run; otherwise = savedAt). Show this one.
 *
 * @param {string | null} key
 * @param {{ isEmpty?: (data: any) => boolean }} [opts]
 * @returns {SourceState}
 */
export function useSource(key, { isEmpty = isEmptyData } = {}) {
  const [state, setState] = useState(() => initial(key));
  // A new key (e.g. another club) starts from that key's own cache, never the previous key's data.
  if (state.key !== key) setState(initial(key));
  const request = useRef(0);

  const load = useCallback(
    async (force = false) => {
      if (!key) return false;
      const id = ++request.current;
      if (!force) {
        // Stale-while-revalidate: a saved copy inside its fresh window is used as is, with no request.
        const saved = readCacheEntry(key);
        if (saved && isFresh(key, saved.savedAt)) {
          const { data, savedAt } = saved;
          setState((s) => (s.key === key ? { ...s, status: "ok", data, savedAt, error: null, fresh: true } : s));
          return true;
        }
      }
      setState((s) => (s.key === key ? { ...s, status: s.data != null ? "refreshing" : "loading", error: null } : s));
      try {
        const r = await loadSource(key, { force });
        if (id !== request.current) return true;
        setState({
          key,
          status: "ok",
          data: r.data,
          error: null,
          warnings: r.warnings ?? [],
          savedAt: r.savedAt,
          fresh: !r.fromCache,
        });
        return true;
      } catch (err) {
        if (id === request.current) {
          const message = /** @type {any} */ (err)?.message ?? "Failed to load";
          setState((s) => (s.key === key ? { ...s, status: "error", error: message } : s));
        }
        return false;
      }
    },
    [key],
  );

  useEffect(() => {
    load();
  }, [load]);

  // refreshAll() bumps the epoch; reload (bypassing any request in progress) when it changes.
  const epoch = useRefreshEpoch();
  const seenEpoch = useRef(epoch);
  useEffect(() => {
    if (epoch === seenEpoch.current) return;
    seenEpoch.current = epoch;
    load(true);
  }, [epoch, load]);

  const reload = useCallback(() => load(true), [load]);
  // A saved copy (or the last answer before a failed refresh) of live data must never show a match as in play.
  const saved = state.data != null && (!state.fresh || state.status === "error");
  const shown = useMemo(
    () => (saved && key && LIVE_KINDS.has(kindOf(key)) ? unliveData(state.data) : state.data),
    [saved, key, state.data],
  );
  const hasData = shown != null;
  const empty = hasData && isEmpty(shown);
  const asOf = key ? asOfOf(key, shown, state.savedAt) : null;
  const limit = key ? STALE_AFTER_MS[kindOf(key)] : undefined;
  const tooOld = limit != null && asOf != null && Date.now() - asOf.getTime() > limit;
  return {
    status: state.status === "ok" && empty ? "empty" : state.status,
    data: shown,
    rawData: state.data,
    error: state.error,
    warnings: state.warnings,
    savedAt: state.savedAt,
    asOf,
    stale: hasData && (!state.fresh || state.status === "error" || tooOld),
    empty,
    source: key ? (SOURCES[/** @type {keyof typeof SOURCES} */ (kindOf(key))] ?? null) : null,
    reload,
  };
}

const AUTO_REFRESH_MS = 10 * 60e3;

/**
 * Mount once (in the app shell): refreshes every mounted source every 10 minutes while the tab is
 * visible, and on return to the tab after that long.
 */
export function useAutoRefresh(intervalMs = AUTO_REFRESH_MS) {
  const last = useRef(Date.now());
  useEffect(() => {
    const maybe = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current > intervalMs) {
        last.current = Date.now();
        refreshAll();
      }
    };
    const id = setInterval(maybe, 60e3);
    document.addEventListener("visibilitychange", maybe);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", maybe);
    };
  }, [intervalMs]);
}

/**
 * Re-fetches one live source every `intervalMs` while `active` (a match in play) and the tab is visible, and
 * at once when the tab becomes visible again after that long. Stops when `active` turns false.
 * @param {() => unknown} reload the source's reload
 * @param {boolean} active
 * @param {number} intervalMs
 */
export function useLivePoll(reload, active, intervalMs) {
  const last = useRef(Date.now());
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    if (!active) return undefined;
    last.current = Date.now();
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() - last.current >= intervalMs - 1000) {
        last.current = Date.now();
        latest.current();
      }
    };
    const id = setInterval(tick, intervalMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, intervalMs]);
}

/** @type {Map<string, { subs: Set<{ run: () => unknown, background: boolean }>, stop: () => void }>} */
const sharedPolls = new Map();

/**
 * Like useLivePoll, for a source several components show at once (home's matchday slab and its fixtures):
 * one timer per key calls every subscriber's reload in the same tick, so they share one request.
 * @param {string | null} key
 * @param {() => unknown} reload
 * @param {boolean} active
 * @param {number} intervalMs
 * @param {{ background?: boolean }} [opts] `background`: keep this subscriber's polling while the tab is hidden
 * (browser alerts the visitor turned on). Others only poll while visible.
 */
export function useSharedPoll(key, reload, active, intervalMs, { background = false } = {}) {
  const latest = useRef(reload);
  latest.current = reload;
  useEffect(() => {
    if (!active || !key) return undefined;
    let poll = sharedPolls.get(key);
    if (!poll) {
      const subs = new Set();
      let last = Date.now();
      const tick = () => {
        const visible = document.visibilityState === "visible";
        const due = [...subs].filter((s) => visible || s.background);
        if (!due.length || Date.now() - last < intervalMs - 1000) return;
        last = Date.now();
        for (const s of due) s.run();
      };
      const id = setInterval(tick, intervalMs);
      document.addEventListener("visibilitychange", tick);
      poll = {
        subs,
        stop: () => {
          clearInterval(id);
          document.removeEventListener("visibilitychange", tick);
        },
      };
      sharedPolls.set(key, poll);
    }
    const mine = { run: () => latest.current(), background };
    const joined = poll;
    joined.subs.add(mine);
    return () => {
      joined.subs.delete(mine);
      if (!joined.subs.size) {
        joined.stop();
        sharedPolls.delete(key);
      }
    };
  }, [key, active, intervalMs, background]);
}
