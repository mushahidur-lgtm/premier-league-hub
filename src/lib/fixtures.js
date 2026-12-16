// @ts-check
/**
 * Matches by calendar day: day keys in the viewer's timezone, which ESPN months cover them, and the join of
 * ESPN's scoreboard with FPL's fixture list. Pure functions, shared by the date view (and later the calendar).
 *
 * A day is a "YYYY-MM-DD" string. Days are stepped as calendar dates, never by adding 24 hours, so 23- and
 * 25-hour days (daylight saving) are counted once each.
 *
 * ESPN's scoreboard takes a whole month (`?dates=YYYYMM&limit=100`). Months are chosen in UTC, the convention
 * the gameweek view already uses for days (league.js): no Premier League match kicks off near UTC midnight.
 *
 * Gameweek numbers come only from FPL's fixture list; a match FPL cannot be matched to has none.
 */
import { clubByEspnId } from "../config/clubs.js";
import { fixtureAsMatch } from "./league.js";

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real date written "YYYY-MM-DD", between 2000 and 2100. @param {unknown} s @returns {s is string} */
export function isDayKey(s) {
  const m = typeof s === "string" ? DAY_KEY.exec(s) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** @type {Map<string, Intl.DateTimeFormat>} */
const formatters = new Map();
/** The calendar day an instant falls on in a timezone (default: the viewer's). @param {Date} date @param {string} [timeZone] */
export function dayKey(date, timeZone) {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(zone, f);
  }
  const part = Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
  return `${part.year}-${part.month}-${part.day}`;
}

/** The day `n` calendar days after `key` (before, when negative). @param {string} key @param {number} n */
export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 Sunday … 6 Saturday. @param {string} key */
export function weekdayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Saturday and Sunday of this weekend: on a Sunday that is yesterday and today. @param {string} today */
export function weekendOf(today) {
  const day = weekdayOf(today);
  const saturday = addDays(today, day === 0 ? -1 : 6 - day);
  return [saturday, addDays(saturday, 1)];
}

/** Noon UTC of a day, for formatting it as a date in any zone. @param {string} key */
export const dayAsDate = (key) => new Date(`${key}T12:00:00Z`);

/**
 * The instant a day begins in a timezone.
 * @param {string} key @param {string} [timeZone]
 */
export function startOfDay(key, timeZone) {
  // The day begins within 14 hours either side of its UTC midnight; find the first minute that reads as `key`.
  const utc = Date.parse(`${key}T00:00:00Z`);
  let lo = utc - 15 * 3600e3;
  let hi = utc + 15 * 3600e3;
  while (hi - lo > 60e3) {
    const mid = Math.floor((lo + hi) / 120e3) * 60e3;
    if (dayKey(new Date(mid), timeZone) < key) lo = mid;
    else hi = mid;
  }
  return new Date(hi);
}

/**
 * The ESPN months ("YYYYMM") that can hold matches falling on these days in the viewer's timezone: usually one,
 * two when a day straddles a month boundary.
 * @param {string[]} days @param {string} [timeZone]
 */
export function monthsForDays(days, timeZone) {
  const months = new Set();
  const month = (/** @type {Date} */ d) => d.toISOString().slice(0, 7).replace("-", "");
  for (const key of days) {
    months.add(month(startOfDay(key, timeZone)));
    months.add(month(new Date(startOfDay(addDays(key, 1), timeZone).getTime() - 1)));
  }
  return [...months].sort();
}

/** The season a date belongs to, named by its starting year (July to June). @param {Date} d */
const seasonOf = (d) => d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0);
/** How far FPL's kick-off may be from ESPN's and still be the same fixture's gameweek. */
const SAME_FIXTURE_MS = 3 * 86400e3;

const pairOf = (/** @type {any} */ m) =>
  `${clubByEspnId(m.home?.id)?.slug ?? m.home?.id}-${clubByEspnId(m.away?.id)?.slug ?? m.away?.id}`;

/**
 * The matches of the given days: ESPN's, joined by home and away to FPL's fixture list for the gameweek; a
 * fixture ESPN does not list at all is filled in from FPL (no event id, `source: "fpl"`). Sorted by kick-off.
 * @param {string[]} days
 * @param {any[]} espn scoreboard matches (parsers.js) for the months covering the days
 * @param {import("./league.js").LeagueFixture[] | null} fixtures FPL's season list
 * @param {string} [timeZone]
 */
export function matchesOnDays(days, espn, fixtures, timeZone) {
  const wanted = new Set(days);
  const byPair = new Map((fixtures ?? []).map((f) => [`${f.home}-${f.away}`, f]));
  const fplSeason = (fixtures ?? []).find((f) => f.kickoff)?.kickoff;
  const season = fplSeason ? seasonOf(fplSeason) : null;
  /** Pairs ESPN lists this season, on any day of the months fetched. */
  const listed = new Set();
  const out = [];
  const seen = new Set();
  for (const m of espn ?? []) {
    if (!m?.date || seen.has(m.id)) continue;
    seen.add(m.id);
    const sameSeason = season != null && seasonOf(m.date) === season;
    if (sameSeason) listed.add(pairOf(m));
    if (!wanted.has(dayKey(m.date, timeZone))) continue;
    const f = sameSeason ? byPair.get(pairOf(m)) : undefined;
    const same = !!f?.kickoff && Math.abs(f.kickoff.getTime() - m.date.getTime()) <= SAME_FIXTURE_MS;
    out.push(same ? { ...m, fplId: f.id, gameweek: f.gameweek, source: "espn" } : { ...m, source: "espn" });
  }
  for (const f of fixtures ?? []) {
    if (!f.kickoff || listed.has(`${f.home}-${f.away}`) || !wanted.has(dayKey(f.kickoff, timeZone))) continue;
    out.push({ ...fixtureAsMatch(f), gameweek: f.gameweek });
  }
  return out.sort((a, b) => a.date - b.date || String(a.id).localeCompare(String(b.id)));
}

/**
 * The first day after `day` with a fixture in FPL's list, or null.
 * @param {string} day @param {import("./league.js").LeagueFixture[] | null} fixtures @param {string} [timeZone]
 */
export function nextMatchDay(day, fixtures, timeZone) {
  let best = null;
  for (const f of fixtures ?? []) {
    if (!f.kickoff) continue;
    const key = dayKey(f.kickoff, timeZone);
    if (key > day && (best == null || key < best)) best = key;
  }
  return best;
}
