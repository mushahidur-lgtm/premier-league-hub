// @ts-check
/**
 * The fixture calendar's logic: the month grid, which days an agenda covers, the one filter both views share,
 * FPL's fixture difficulty and blank/double gameweeks joined to a match, and how a rescheduled fixture is shown.
 * Pure functions over `fixtures.js` (days are "YYYY-MM-DD" in the viewer's zone, stepped as calendar dates).
 *
 * Month and agenda views draw from the same `calendarMatches` and `filterCalendar`, so for the same days and
 * filters they show the same fixtures by construction.
 *
 * Nothing is guessed: a gameweek, a difficulty, a blank or a double is FPL's and is absent when FPL's data is
 * missing; a fixture with no date is listed apart ("awaiting a date"), never placed on a day.
 */
import { clubByEspnId, clubBySlug } from "../config/clubs.js";
import { addDays, dayKey, matchesOnDays, weekdayOf, weekendOf } from "./fixtures.js";
import { fixtureAsMatch } from "./league.js";
import { blankAndDouble, classifyMatch } from "./matchday.js";

/** @typedef {"today" | "week" | "weekend" | "month" | "range"} CalendarSpan */
/** @typedef {"all" | "home" | "away"} CalendarSide */
/** @typedef {"all" | "double" | "blank"} CalendarWeeks */

/** The longest custom range an agenda covers: six weeks (at most two ESPN months are asked for). */
export const MAX_RANGE_DAYS = 42;

export { CALENDAR_SIDES, CALENDAR_SPANS, CALENDAR_WEEKS, isMonthKey } from "./route.js";

/** The month `n` months after `month` (before, when negative). @param {string} month @param {number} n */
export function addMonths(month, n) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Every day of a month, in order. @param {string} month */
export function monthDays(month) {
  const out = [];
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * The month as Monday-first weeks of seven days; days of the neighbouring months that fill the first and last
 * week are marked `inMonth: false`.
 * @param {string} month
 * @returns {{ day: string, inMonth: boolean }[][]}
 */
export function monthGrid(month) {
  const first = `${month}-01`;
  const lead = (weekdayOf(first) + 6) % 7;
  const rows = Math.ceil((lead + monthDays(month).length) / 7);
  const start = addDays(first, -lead);
  return Array.from({ length: rows }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => {
      const day = addDays(start, w * 7 + i);
      return { day, inMonth: day.startsWith(month) };
    }),
  );
}

/**
 * The days an agenda covers.
 * @param {{ span: CalendarSpan, month: string, from: string | null, to: string | null }} q
 * @param {string} today
 * @returns {string[]}
 */
export function agendaDays({ span, month, from, to }, today) {
  switch (span) {
    case "today":
      return [today];
    case "weekend":
      return weekendOf(today);
    case "month":
      return monthDays(month);
    case "range": {
      const a = from ?? today;
      const b = to ?? addDays(a, 6);
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const out = [];
      for (let d = lo; d <= hi && out.length < MAX_RANGE_DAYS; d = addDays(d, 1)) out.push(d);
      return out;
    }
    default:
      return Array.from({ length: 7 }, (_, i) => addDays(today, i));
  }
}

/** Slugs of both sides of a match. @param {any} m */
const sidesOf = (m) => [clubByEspnId(m.home?.id)?.slug ?? null, clubByEspnId(m.away?.id)?.slug ?? null];

/**
 * The matches on the given days, one entry per fixture. ESPN's month scoreboard is current, so a fixture it lists
 * at a new date is there once, at the new date. The one case it cannot settle: ESPN still lists a fixture as
 * postponed at its old date while FPL's list holds a different kick-off. FPL's date is then the current one: the
 * match is shown at that date (marked `movedFrom`), not at the old date and not twice.
 * @param {string[]} days
 * @param {any[]} espn scoreboard matches for the months covering the days
 * @param {import("./league.js").LeagueFixture[] | null} fixtures
 * @param {string} [timeZone]
 */
export function calendarMatches(days, espn, fixtures, timeZone) {
  const wanted = new Set(days);
  const byPair = new Map((fixtures ?? []).map((f) => [`${f.home}-${f.away}`, f]));
  /** Postponed on ESPN, with a different date in FPL's list: the FPL fixture replaces it. */
  const moved = new Map();
  for (const m of espn ?? []) {
    if (!m?.postponed || !m.date) continue;
    const [home, away] = sidesOf(m);
    const f = byPair.get(`${home}-${away}`);
    if (f?.kickoff && Math.abs(f.kickoff.getTime() - m.date.getTime()) > 12 * 3600e3)
      moved.set(m.id, { f, from: m.date });
  }
  const out = [];
  const seen = new Set();
  for (const m of matchesOnDays(days, espn, fixtures, timeZone)) {
    const swap = m.source === "espn" ? moved.get(m.id) : undefined;
    if (swap) continue; // replaced below, at FPL's date
    out.push(m);
    seen.add(m.id ?? `fpl-${m.fplId}`);
  }
  for (const { f, from } of moved.values()) {
    if (!f.kickoff || !wanted.has(dayKey(f.kickoff, timeZone)) || seen.has(`fpl-${f.id}`)) continue;
    out.push({ ...fixtureAsMatch(f), gameweek: f.gameweek, movedFrom: from });
  }
  // A moved fixture whose new date is outside the days is not shown on its old date either.
  return out.sort((a, b) => a.date - b.date || String(a.id).localeCompare(String(b.id)));
}

/**
 * FPL fixtures that have no kick-off yet (rescheduling pending), as matches without a date.
 * @param {import("./league.js").LeagueFixture[] | null} fixtures
 */
export const awaitingDate = (fixtures) =>
  (fixtures ?? [])
    .filter((f) => !f.kickoff && !f.finished)
    .map((f) => ({ ...fixtureAsMatch(f), gameweek: f.gameweek }));

/** Matches grouped by day in the viewer's zone, each day in kick-off order. @param {any[]} matches @param {string} [timeZone] */
export function groupByDay(matches, timeZone) {
  /** @type {Map<string, any[]>} */
  const out = new Map();
  for (const m of matches) {
    if (!m.date) continue;
    const key = dayKey(m.date, timeZone);
    out.set(key, [...(out.get(key) ?? []), m]);
  }
  return out;
}

/**
 * FPL's blank and double gameweeks for every gameweek in the list: clubs with no fixture (blank) or two (double).
 * @param {import("./league.js").LeagueFixture[] | null} fixtures @param {string[]} slugs every club
 * @returns {Map<number, { blank: string[], double: string[] }>}
 */
export function gameweekShape(fixtures, slugs) {
  const out = new Map();
  const weeks = [...new Set((fixtures ?? []).map((f) => f.gameweek).filter((g) => g != null))];
  for (const gw of weeks) out.set(gw, blankAndDouble(fixtures, /** @type {number} */ (gw), slugs));
  return out;
}

/**
 * FPL's difficulty for both sides of each fixture, by "home-away" slugs. Each club's own list holds its rating
 * of the fixture; a side FPL does not rate is null.
 * @param {import("./fpl.js").Fpl | null} fpl
 * @returns {Map<string, { home: number | null, away: number | null }>}
 */
export function difficultyIndex(fpl) {
  const out = new Map();
  for (const [slug, club] of Object.entries(fpl?.clubs ?? {})) {
    for (const f of club.fixtures) {
      const key = f.home ? `${slug}-${f.opp}` : `${f.opp}-${slug}`;
      const entry = out.get(key) ?? { home: null, away: null };
      entry[f.home ? "home" : "away"] = f.fdr;
      out.set(key, entry);
    }
  }
  return out;
}

/**
 * @typedef {{ club: string | null, side: CalendarSide, who: "all" | "followed" | "pinned", show: string,
 *   gw: number | null, weeks: CalendarWeeks }} CalendarFilter
 * @typedef {{ now: number, followed: Set<string>, isPinned: (m: any) => boolean,
 *   shape: Map<number, { blank: string[], double: string[] }> }} CalendarContext
 */

/** Which "show" button a match falls under; cancelled and abandoned are with postponed. @param {any} m @param {number} now */
export function showKind(m, now) {
  const status = classifyMatch(m, now);
  return status === "cancelled" || status === "abandoned" ? "postponed" : status;
}

/**
 * The one filter both views use. Club, side, followed/pinned, status (the same words as the date view), one
 * gameweek, and double or blank gameweeks. "Double" keeps fixtures of clubs that play twice that gameweek. "Blank"
 * keeps the fixtures of gameweeks in which the chosen club (any club, when none is chosen) has none, so the club
 * filter does not apply to it.
 * @param {any[]} matches @param {CalendarFilter} f @param {CalendarContext} ctx
 */
export function filterCalendar(matches, f, ctx) {
  const club = f.club ? clubBySlug(f.club) : null;
  return matches.filter((m) => {
    const [home, away] = sidesOf(m);
    const shape = m.gameweek != null ? ctx.shape.get(m.gameweek) : undefined;
    if (f.weeks === "blank") {
      if (!shape || !(club ? shape.blank.includes(club.slug) : shape.blank.length)) return false;
    } else if (club) {
      const isHome = m.home?.id === club.espnId;
      if (!isHome && m.away?.id !== club.espnId) return false;
      if (f.side === "home" && !isHome) return false;
      if (f.side === "away" && isHome) return false;
    }
    if (f.weeks === "double" && !(shape && [home, away].some((s) => s && shape.double.includes(s)))) return false;
    if (f.gw != null && m.gameweek !== f.gw) return false;
    if (f.who === "followed" && !(ctx.followed.has(m.home?.id) || ctx.followed.has(m.away?.id))) return false;
    if (f.who === "pinned" && !ctx.isPinned(m)) return false;
    return f.show === "all" || showKind(m, ctx.now) === f.show;
  });
}

/** The gameweek line of a match: its number (FPL's) and, when FPL says so, a double or blank week for a club. @param {any} m @param {CalendarContext["shape"]} shape */
export function doubleFor(m, shape) {
  const week = m.gameweek != null ? shape.get(m.gameweek) : undefined;
  return sidesOf(m).filter((s) => s && week?.double.includes(s));
}
