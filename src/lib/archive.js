// @ts-check
/**
 * The archive page's logic over data/archive/index.json and data/archive/<year>.json (built once by
 * scripts/build-archive.mjs from ESPN). Pure functions. Club names and ids are ESPN's, from the files themselves.
 *
 * ESPN's table is shown as given; nothing here recomputes points. Figures in the club view are worked out from the
 * results, and the page says so.
 */
import { FetchError } from "./errors.js";
import { expectObject } from "./validate.js";

const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);
const count = (/** @type {unknown} */ v) => Number.isInteger(v) && /** @type {number} */ (v) >= 0;
const text = (/** @type {unknown} */ v) => typeof v === "string" && v !== "";
const toDate = (/** @type {unknown} */ v) => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const bad = () => new FetchError("Unexpected response format (archive)", "data");

/**
 * @typedef {"checked" | "unchecked" | "rejected" | "none"} LeaderStatus
 * @typedef {{ year: number, label: string, builtAt: Date, champion: string, results: number, fromSchedules: number,
 *   flags: number, tableAgrees: boolean, leaders: LeaderStatus, finish: [string, number, number][] }} IndexSeason
 * @typedef {{ generatedAt: Date, clubs: Record<string, string>, seasons: IndexSeason[] }} ArchiveIndex
 */

/**
 * @param {unknown} json archive/index.json
 * @returns {ArchiveIndex}
 */
export function parseArchiveIndex(json) {
  const f = /** @type {any} */ (expectObject(json, "archive index"));
  const generatedAt = toDate(f.generatedAt);
  if (!generatedAt || !isObj(f.clubs) || !Array.isArray(f.seasons)) throw bad();
  const seasons = f.seasons
    .filter(
      (/** @type {any} */ s) =>
        isObj(s) &&
        Number.isInteger(s.year) &&
        text(s.label) &&
        toDate(s.builtAt) &&
        text(s.champion) &&
        count(s.flags) &&
        Array.isArray(s.finish),
    )
    .map((/** @type {any} */ s) => ({
      year: s.year,
      label: s.label,
      builtAt: /** @type {Date} */ (toDate(s.builtAt)),
      champion: s.champion,
      results: count(s.results) ? s.results : 0,
      fromSchedules: count(s.fromSchedules) ? s.fromSchedules : 0,
      flags: s.flags,
      tableAgrees: s.tableAgrees === true,
      leaders: ["checked", "unchecked", "rejected", "none"].includes(s.leaders) ? s.leaders : "none",
      finish: s.finish.filter((/** @type {any} */ r) => Array.isArray(r) && text(r[0]) && count(r[1]) && count(r[2])),
    }))
    .sort((/** @type {IndexSeason} */ a, /** @type {IndexSeason} */ b) => b.year - a.year);
  return { generatedAt, clubs: f.clubs, seasons };
}

/**
 * @typedef {{ id: string, name: string, short: string, abbr: string }} SeasonClub
 * @typedef {{ club: number, pos: number, gp: number, w: number, d: number, l: number, gf: number, ga: number,
 *   pts: number, ded: number }} TableRow
 * @typedef {{ at: Date, home: number, away: number, hs: number, as: number }} Result
 * @typedef {{ id: string, name: string, club: number | null, value: number, apps: number | null }} Leader
 * @typedef {{ club: number, kind: "results" | "points", text: string }} Flag
 * @typedef {{ year: number, label: string, builtAt: Date, clubs: SeasonClub[], table: TableRow[], results: Result[],
 *   leaders: { goals: Leader[], assists: Leader[] } | null,
 *   coverage: { expected: number, results: number, fromSchedules: number, conflicts: number, tableAgrees: boolean,
 *     leaders: LeaderStatus, leadersNote: string | null,
 *     ignored: { shells: number, unplayed: number, foreign: number, duplicates: number } },
 *   flags: Flag[] }} ArchiveSeason
 */

/**
 * @param {unknown} json archive/<year>.json
 * @returns {ArchiveSeason}
 */
export function parseArchiveSeason(json) {
  const f = /** @type {any} */ (expectObject(json, "archive season"));
  const builtAt = toDate(f.builtAt);
  if (!Number.isInteger(f.year) || !text(f.label) || !builtAt || !isObj(f.coverage)) throw bad();
  if (!Array.isArray(f.clubs) || !Array.isArray(f.table) || !Array.isArray(f.results)) throw bad();
  const n = f.clubs.length;
  const inClubs = (/** @type {unknown} */ v) =>
    Number.isInteger(v) && /** @type {number} */ (v) >= 0 && /** @type {number} */ (v) < n;
  const clubs = f.clubs.filter((/** @type {any} */ c) => isObj(c) && text(c.id) && text(c.name));
  if (clubs.length !== n || !n) throw bad();
  const table = f.table.filter(
    (/** @type {any} */ r) =>
      isObj(r) && inClubs(r.club) && ["pos", "gp", "w", "d", "l", "gf", "ga", "pts", "ded"].every((k) => count(r[k])),
  );
  const results = f.results
    .filter(
      (/** @type {any} */ r) =>
        Array.isArray(r) && toDate(r[0]) && inClubs(r[1]) && inClubs(r[2]) && count(r[3]) && count(r[4]),
    )
    .map((/** @type {any} */ r) => ({
      at: /** @type {Date} */ (toDate(r[0])),
      home: r[1],
      away: r[2],
      hs: r[3],
      as: r[4],
    }));
  if (!table.length || !results.length) throw bad();
  const leaderList = (/** @type {any} */ l) =>
    (Array.isArray(l) ? l : []).filter(
      (/** @type {any} */ x) =>
        isObj(x) && text(x.id) && text(x.name) && count(x.value) && (x.club === null || inClubs(x.club)),
    );
  const c = f.coverage;
  return {
    year: f.year,
    label: f.label,
    builtAt,
    clubs,
    table,
    results,
    leaders: isObj(f.leaders) ? { goals: leaderList(f.leaders.goals), assists: leaderList(f.leaders.assists) } : null,
    coverage: {
      expected: count(c.expected) ? c.expected : 380,
      results: count(c.results) ? c.results : results.length,
      fromSchedules: count(c.fromSchedules) ? c.fromSchedules : 0,
      conflicts: count(c.conflicts) ? c.conflicts : 0,
      tableAgrees: c.tableAgrees === true,
      leaders: ["checked", "unchecked", "rejected", "none"].includes(c.leaders) ? c.leaders : "none",
      leadersNote: text(c.leadersNote) ? c.leadersNote : null,
      ignored: {
        shells: count(c.ignored?.shells) ? c.ignored.shells : 0,
        unplayed: count(c.ignored?.unplayed) ? c.ignored.unplayed : 0,
        foreign: count(c.ignored?.foreign) ? c.ignored.foreign : 0,
        duplicates: count(c.ignored?.duplicates) ? c.ignored.duplicates : 0,
      },
    },
    flags: (Array.isArray(f.flags) ? f.flags : []).filter(
      (/** @type {any} */ x) =>
        isObj(x) && inClubs(x.club) && (x.kind === "results" || x.kind === "points") && text(x.text),
    ),
  };
}

/** ESPN's id → index in `season.clubs`, or -1. @param {ArchiveSeason} season @param {string | null} id */
export const clubIndex = (season, id) => (id ? season.clubs.findIndex((c) => c.id === id) : -1);

/**
 * Results of a season, optionally only one club's (and, with `vs`, only its matches against that rival), as
 * played, oldest first.
 * @param {ArchiveSeason} season @param {number} club index or -1 for all @param {number} [vs] index or -1
 */
export function resultsFor(season, club, vs = -1) {
  if (club < 0) return season.results;
  return season.results.filter((r) =>
    vs >= 0
      ? (r.home === club && r.away === vs) || (r.home === vs && r.away === club)
      : r.home === club || r.away === club,
  );
}

/**
 * Month key "YYYY-MM" in the viewer's time zone, then the results in it.
 * @param {Result[]} results
 * @param {(d: Date) => string} monthOf
 * @returns {{ month: string, results: Result[] }[]}
 */
export function groupByMonth(results, monthOf) {
  /** @type {{ month: string, results: Result[] }[]} */
  const groups = [];
  for (const r of results) {
    const m = monthOf(r.at);
    const last = groups.at(-1);
    if (last && last.month === m) last.results.push(r);
    else groups.push({ month: m, results: [r] });
  }
  return groups;
}

/**
 * What one club did, worked out from the results (not ESPN's table).
 * @param {ArchiveSeason} season @param {number} club
 */
export function clubSummary(season, club) {
  const mine = resultsFor(season, club);
  const split = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 });
  const home = split();
  const away = split();
  let cleanSheets = 0;
  let failedToScore = 0;
  /** @type {{ r: Result, gf: number, ga: number } | null} */
  let biggestWin = null;
  /** @type {{ r: Result, gf: number, ga: number } | null} */
  let heaviestDefeat = null;
  let run = 0;
  let longestUnbeaten = 0;
  let wins = 0;
  let longestWins = 0;
  for (const r of mine) {
    const isHome = r.home === club;
    const gf = isHome ? r.hs : r.as;
    const ga = isHome ? r.as : r.hs;
    const t = isHome ? home : away;
    t.p++;
    t.gf += gf;
    t.ga += ga;
    if (gf > ga) t.w++;
    else if (gf === ga) t.d++;
    else t.l++;
    if (ga === 0) cleanSheets++;
    if (gf === 0) failedToScore++;
    if (gf > ga && (!biggestWin || gf - ga > biggestWin.gf - biggestWin.ga)) biggestWin = { r, gf, ga };
    if (ga > gf && (!heaviestDefeat || ga - gf > heaviestDefeat.ga - heaviestDefeat.gf)) heaviestDefeat = { r, gf, ga };
    run = gf >= ga ? run + 1 : 0;
    longestUnbeaten = Math.max(longestUnbeaten, run);
    wins = gf > ga ? wins + 1 : 0;
    longestWins = Math.max(longestWins, wins);
  }
  return { home, away, cleanSheets, failedToScore, biggestWin, heaviestDefeat, longestUnbeaten, longestWins };
}

/**
 * A club's finish in every season it is in the index: newest first.
 * @param {ArchiveIndex} index @param {string} id ESPN's club id
 * @returns {{ year: number, label: string, pos: number, pts: number, champion: boolean }[]}
 */
export function clubHistory(index, id) {
  return index.seasons.flatMap((s) => {
    const row = s.finish.find((f) => f[0] === id);
    return row ? [{ year: s.year, label: s.label, pos: row[1], pts: row[2], champion: s.champion === id }] : [];
  });
}

/** Every club in the index, by name. @param {ArchiveIndex} index */
export const indexClubs = (index) =>
  Object.entries(index.clubs)
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

/** The season to show: the requested one if it exists, else the newest. @param {ArchiveIndex} index @param {number | null} year */
export const pickSeason = (index, year) => index.seasons.find((s) => s.year === year) ?? index.seasons[0] ?? null;

/** Plain words for how far a season's leaders can be trusted. @param {LeaderStatus} status */
export const LEADERS_WORDS = {
  checked:
    "The top scorer matches a published Golden Boot list. The rest of the list, and the assists, are ESPN’s and were not cross-checked.",
  unchecked: "ESPN’s lists. Nothing was available to cross-check them against.",
  rejected: "Not shown: ESPN’s list did not pass a check.",
  none: "Not shown: ESPN has no list for this season.",
};
