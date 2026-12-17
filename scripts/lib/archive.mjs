// @ts-check
/**
 * The archive: one compact file per completed season (ESPN's table, the results, club summaries worked out from the
 * results, top scorers where they pass a check) plus an index. Pure; scripts/build-archive.mjs and fetch-data.mjs
 * do the IO. Club names and ids come from ESPN's responses, never from src/config/clubs.js.
 *
 * What the coverage audit (PLAN.md, Version 4 Phase 6) found, as rules:
 * - the scoreboard can hold empty event shells, stale postponed/abandoned copies of replayed fixtures, and the same
 *   match twice under two season slugs: keep full-time events only, both clubs in that season's table, one per
 *   home→away pair, preferring the right season slug;
 * - a short season is filled from the club schedules, which must agree wherever both have a match;
 * - ESPN's table is shown as given; where the results or the points do not add up to it, that is a flag, never a
 *   recomputed table;
 * - team statistics are not archived (possession is 0 in 23 of 24 seasons and the rest disagrees with a reference);
 * - a leaders list is kept only if it is plausible and, where a reference winner is known, agrees with it.
 */

export const FIRST_SEASON = 2002;
export const SCHEMA_VERSION = 1;
/** Matches in a 20-club season. */
export const SEASON_MATCHES = 380;
export const CLUBS_PER_SEASON = 20;
export const GAMES_PER_CLUB = 38;
/** Leaders kept per list (ESPN sends 50). */
export const LEADERS_KEPT = 20;

const isObj = (/** @type {unknown} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** @param {unknown} v */
const num = (v) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** "2002" → "2002-03". @param {number} year */
export const seasonLabel = (year) => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;

/** The twelve months (YYYYMM) a season's matches can fall in: August to the next July. @param {number} year */
export function seasonMonths(year) {
  return Array.from({ length: 12 }, (_, k) => {
    const m = 8 + k;
    return `${m > 12 ? year + 1 : year}${String(m > 12 ? m - 12 : m).padStart(2, "0")}`;
  });
}

/**
 * @typedef {{ id: string, name: string, short: string, abbr: string }} ArchiveClub
 * @typedef {{ club: number, pos: number, gp: number, w: number, d: number, l: number, gf: number, ga: number,
 *   pts: number, ded: number }} ArchiveRow
 * @typedef {[string, number, number, number, number]} ArchiveResult  kickoff (UTC, to the minute, ISO), home and away
 *   (indexes into `clubs`), home goals, away goals
 */

/**
 * ESPN's standings for one season: the clubs and the table as ESPN gives it.
 * @param {any} json
 * @returns {{ clubs: ArchiveClub[], table: ArchiveRow[], complete: boolean } | null} null when there is no table
 */
export function readStandings(json) {
  const entries = json?.children?.[0]?.standings?.entries;
  if (!Array.isArray(entries) || !entries.length) return null;
  /** @type {ArchiveClub[]} */
  const clubs = [];
  /** @type {ArchiveRow[]} */
  const table = [];
  for (const e of entries) {
    const id = e?.team?.id;
    const name = e?.team?.displayName;
    if (id == null || typeof name !== "string") return null;
    /** @type {Record<string, number | null>} */
    const s = {};
    for (const x of Array.isArray(e.stats) ? e.stats : []) if (x?.name) s[x.name] = num(x.value);
    const row = {
      club: clubs.length,
      pos: s.rank,
      gp: s.gamesPlayed,
      w: s.wins,
      d: s.ties,
      l: s.losses,
      gf: s.pointsFor,
      ga: s.pointsAgainst,
      pts: s.points,
      ded: s.deductions ?? 0,
    };
    if (Object.values(row).some((v) => typeof v !== "number")) return null;
    clubs.push({
      id: String(id),
      name,
      short: typeof e.team.shortDisplayName === "string" ? e.team.shortDisplayName : name,
      abbr: typeof e.team.abbreviation === "string" ? e.team.abbreviation : "",
    });
    table.push(/** @type {ArchiveRow} */ (row));
  }
  table.sort((a, b) => a.pos - b.pos);
  const complete = clubs.length === CLUBS_PER_SEASON && table.every((r) => r.gp === GAMES_PER_CLUB);
  return { clubs, table, complete };
}

/** "2002-08-17T14:00Z" or similar → minutes since the epoch, or null. @param {unknown} iso */
const toMinutes = (iso) => {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : Math.round(t / 60000);
};

/**
 * Picks the matches that count out of raw scoreboard (or club schedule) events.
 * @param {any[]} events
 * @param {ArchiveClub[]} clubs this season's clubs, from ESPN's table
 * @param {number} year
 * @returns {{ results: ArchiveResult[], ignored: { shells: number, unplayed: number, foreign: number, duplicates: number } }}
 */
export function pickResults(events, clubs, year) {
  const index = new Map(clubs.map((c, i) => [c.id, i]));
  const ignored = { shells: 0, unplayed: 0, foreign: 0, duplicates: 0 };
  /** @type {Map<string, { r: ArchiveResult, rightSlug: boolean }>} */
  const byPair = new Map();
  for (const e of events) {
    const c = e?.competitions?.[0];
    if (!isObj(c) || !Array.isArray(c.competitors)) {
      ignored.shells++;
      continue;
    }
    if (c.status?.type?.name !== "STATUS_FULL_TIME") {
      ignored.unplayed++;
      continue;
    }
    const h = c.competitors.find((/** @type {any} */ x) => x?.homeAway === "home");
    const a = c.competitors.find((/** @type {any} */ x) => x?.homeAway === "away");
    const hi = index.get(String(h?.team?.id));
    const ai = index.get(String(a?.team?.id));
    const hs = num(h?.score?.displayValue ?? h?.score?.value ?? h?.score);
    const as = num(a?.score?.displayValue ?? a?.score?.value ?? a?.score);
    const at = toMinutes(c.date ?? e.date);
    if (hi == null || ai == null || hi === ai || hs == null || as == null || at == null) {
      ignored.foreign++;
      continue;
    }
    const slug = typeof e.season?.slug === "string" ? e.season.slug : "";
    // A slug that names another season is the same match filed twice; one with no slug (or no season) is fine.
    const rightSlug = !slug || slug.startsWith(String(year));
    const key = `${hi}>${ai}`;
    const have = byPair.get(key);
    if (have) {
      ignored.duplicates++;
      if (!have.rightSlug && rightSlug) byPair.set(key, { r: [iso(at), hi, ai, hs, as], rightSlug });
      continue;
    }
    byPair.set(key, { r: [iso(at), hi, ai, hs, as], rightSlug });
  }
  const results = [...byPair.values()]
    .map((v) => v.r)
    .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]));
  return { results, ignored };
}

/** @param {number} minutes */
const iso = (minutes) => new Date(minutes * 60000).toISOString().slice(0, 16) + "Z";

/**
 * Adds matches from a second source (club schedules) that the first lacks.
 * @param {ArchiveResult[]} base
 * @param {ArchiveResult[]} extra
 * @returns {{ results: ArchiveResult[], added: number, conflicts: ArchiveResult[] }} `conflicts` are matches both
 *   sources have with different scores (the base score is kept)
 */
export function fillResults(base, extra) {
  const seen = new Map(base.map((r) => [`${r[1]}>${r[2]}`, r]));
  const results = [...base];
  /** @type {ArchiveResult[]} */
  const conflicts = [];
  let added = 0;
  for (const r of extra) {
    const have = seen.get(`${r[1]}>${r[2]}`);
    if (!have) {
      results.push(r);
      seen.set(`${r[1]}>${r[2]}`, r);
      added++;
    } else if (have[3] !== r[3] || have[4] !== r[4]) conflicts.push(r);
  }
  results.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1]));
  return { results, added, conflicts };
}

/**
 * Totals from the results alone.
 * @param {ArchiveResult[]} results
 * @param {number} clubCount
 */
export function tally(results, clubCount) {
  const t = Array.from({ length: clubCount }, () => ({ gp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 }));
  for (const [, h, a, hs, as] of results)
    for (const [i, gf, ga] of [
      [h, hs, as],
      [a, as, hs],
    ]) {
      const x = t[i];
      x.gp++;
      x.gf += gf;
      x.ga += ga;
      if (gf > ga) x.w++;
      else if (gf === ga) x.d++;
      else x.l++;
    }
  return t;
}

/**
 * @typedef {{ club: number, kind: "results" | "points", text: string }} ArchiveFlag
 */

/**
 * Where the results or the points do not add up to ESPN's table. Never changes the table.
 * @param {ArchiveRow[]} table @param {ArchiveResult[]} results @param {ArchiveClub[]} clubs
 * @returns {ArchiveFlag[]}
 */
export function reconcile(table, results, clubs) {
  /** @type {ArchiveFlag[]} */
  const flags = [];
  const t = tally(results, clubs.length);
  for (const r of table) {
    const x = t[r.club];
    const off = /** @type {const} */ ([
      ["played", x.gp, r.gp],
      ["wins", x.w, r.w],
      ["draws", x.d, r.d],
      ["defeats", x.l, r.l],
      ["goals for", x.gf, r.gf],
      ["goals against", x.ga, r.ga],
    ]).filter(([, mine, theirs]) => mine !== theirs);
    if (off.length)
      flags.push({
        club: r.club,
        kind: "results",
        text: `The results give ${off.map(([k, mine, theirs]) => `${mine} ${k} where ESPN's table has ${theirs}`).join(", ")}.`,
      });
    const worked = r.w * 3 + r.d - r.ded;
    if (worked !== r.pts)
      flags.push({
        club: r.club,
        kind: "points",
        text: `ESPN lists ${r.pts} points; wins and draws give ${r.w * 3 + r.d}${r.ded ? ` less ${r.ded} deducted` : ", and ESPN records no deduction"}. ESPN's figure is shown.`,
      });
  }
  return flags;
}

/** The Golden Boot winner(s) per season: goals, surnames (lower case, no accents). Wikipedia, read 2026-12-16. */
export const SCORER_REFERENCE = /** @type {Record<number, { goals: number, names: string[] }>} */ ({
  2002: { goals: 25, names: ["nistelrooy"] },
  2003: { goals: 30, names: ["henry"] },
  2004: { goals: 25, names: ["henry"] },
  2005: { goals: 27, names: ["henry"] },
  2006: { goals: 20, names: ["drogba"] },
  2007: { goals: 31, names: ["ronaldo"] },
  2008: { goals: 19, names: ["anelka"] },
  2009: { goals: 29, names: ["drogba"] },
  2010: { goals: 20, names: ["berbatov", "tevez"] },
  2011: { goals: 30, names: ["persie"] },
  2012: { goals: 26, names: ["persie"] },
  2013: { goals: 31, names: ["suarez"] },
  2014: { goals: 26, names: ["aguero"] },
  2015: { goals: 25, names: ["kane"] },
  2016: { goals: 29, names: ["kane"] },
  2017: { goals: 32, names: ["salah"] },
  2018: { goals: 22, names: ["salah", "mane", "aubameyang"] },
  2019: { goals: 23, names: ["vardy"] },
  2020: { goals: 23, names: ["kane"] },
  2021: { goals: 23, names: ["son", "salah"] },
  2022: { goals: 36, names: ["haaland"] },
  2023: { goals: 27, names: ["haaland"] },
  2024: { goals: 29, names: ["salah"] },
  2025: { goals: 27, names: ["haaland"] },
});

/** @param {string} s */
const plain = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * @typedef {{ id: string, name: string, club: number | null, value: number, apps: number | null }} ArchiveLeader
 * @typedef {{ status: "checked" | "unchecked" | "rejected" | "none", reason: string | null,
 *   goals: ArchiveLeader[], assists: ArchiveLeader[] }} ArchiveLeaders
 */

/**
 * @param {any} list a `goalsLeaders` or `assistsLeaders` entry
 * @param {ArchiveClub[]} clubs
 * @returns {ArchiveLeader[]}
 */
function readLeaderList(list, clubs) {
  const index = new Map(clubs.map((c, i) => [c.id, i]));
  return (Array.isArray(list?.leaders) ? list.leaders : [])
    .map((/** @type {any} */ l) => {
      const apps = /Matches: (\d+)/.exec(String(l?.displayValue ?? ""));
      return {
        id: String(l?.athlete?.id ?? ""),
        name: typeof l?.athlete?.displayName === "string" ? l.athlete.displayName : "",
        club: index.get(String(l?.athlete?.team?.id)) ?? null,
        value: num(l?.value),
        apps: apps ? Number(apps[1]) : null,
      };
    })
    .filter((/** @type {any} */ l) => /^\d+$/.test(l.id) && l.name && l.value != null && l.value >= 0);
}

/**
 * A season's top scorers and assisters from ESPN's statistics response. The list is dropped, with the reason, when
 * it is empty, implausible (more goals than games in a season) or disagrees with the known winner.
 * @param {any} json
 * @param {number} year @param {ArchiveClub[]} clubs
 * @returns {ArchiveLeaders}
 */
export function readLeaders(json, year, clubs) {
  const none = (/** @type {ArchiveLeaders["status"]} */ status, /** @type {string | null} */ reason) => ({
    status,
    reason,
    goals: /** @type {ArchiveLeader[]} */ ([]),
    assists: /** @type {ArchiveLeader[]} */ ([]),
  });
  const stats = Array.isArray(json?.stats) ? json.stats : [];
  const goals = readLeaderList(
    stats.find((/** @type {any} */ s) => s?.name === "goalsLeaders"),
    clubs,
  );
  const assists = readLeaderList(
    stats.find((/** @type {any} */ s) => s?.name === "assistsLeaders"),
    clubs,
  );
  if (!goals.length) return none("none", "ESPN has no scorers for this season");
  for (const g of goals)
    if (g.value > GAMES_PER_CLUB)
      return none("rejected", `ESPN lists ${g.name} with ${g.value} goals, more than a season has games`);
  // Not checked against the club's total: ESPN files a player under his latest club, so a mid-season move would
  // make the old club's scorers look short.
  const ref = SCORER_REFERENCE[year];
  if (ref) {
    const top = goals.reduce((m, g) => Math.max(m, g.value), 0);
    const leaders = goals.filter((g) => g.value === top);
    const found = (/** @type {string} */ n) => leaders.some((g) => plain(g.name).includes(n));
    if (top !== ref.goals || !ref.names.every(found) || leaders.length !== ref.names.length)
      return none(
        "rejected",
        `ESPN's top scorer (${leaders[0].name}, ${top}) disagrees with the Golden Boot list (${ref.goals})`,
      );
  }
  return {
    status: ref ? "checked" : "unchecked",
    reason: null,
    goals: goals.slice(0, LEADERS_KEPT),
    assists: assists.slice(0, LEADERS_KEPT),
  };
}

/**
 * @typedef {{ expected: number, results: number, fromSchedules: number,
 *   ignored: { shells: number, unplayed: number, foreign: number, duplicates: number },
 *   conflicts: number, tableAgrees: boolean, leaders: ArchiveLeaders["status"], leadersNote: string | null }} ArchiveCoverage
 */

/**
 * One season's file. `scheduleResults` is the club-schedule fill (null when it wasn't needed or couldn't be fetched).
 * @param {{ year: number, now: Date, standings: any, events: any[], scheduleEvents?: any[] | null, leaders: any }} input
 * @returns {{ file: any } | { error: string }}
 */
export function buildSeason({ year, now, standings, events, scheduleEvents = null, leaders }) {
  const read = readStandings(standings);
  if (!read) return { error: "ESPN has no table for this season" };
  if (!read.complete) return { error: "the season is not complete (every club must have played 38)" };
  const { clubs, table } = read;
  const picked = pickResults(events, clubs, year);
  let results = picked.results;
  let fromSchedules = 0;
  let conflicts = 0;
  if (scheduleEvents) {
    const extra = pickResults(scheduleEvents, clubs, year);
    const filled = fillResults(results, extra.results);
    results = filled.results;
    fromSchedules = filled.added;
    conflicts = filled.conflicts.length;
  }
  if (results.length !== SEASON_MATCHES) return { error: `${results.length} of ${SEASON_MATCHES} matches found` };
  const flags = reconcile(table, results, clubs);
  const lead = readLeaders(leaders, year, clubs);
  /** @type {ArchiveCoverage} */
  const coverage = {
    expected: SEASON_MATCHES,
    results: results.length,
    fromSchedules,
    ignored: picked.ignored,
    conflicts,
    tableAgrees: !flags.some((f) => f.kind === "results"),
    leaders: lead.status,
    leadersNote: lead.reason,
  };
  return {
    file: {
      version: SCHEMA_VERSION,
      year,
      label: seasonLabel(year),
      builtAt: now.toISOString(),
      source: "ESPN",
      clubs,
      table,
      results,
      leaders:
        lead.status === "checked" || lead.status === "unchecked" ? { goals: lead.goals, assists: lead.assists } : null,
      coverage,
      flags,
    },
  };
}

/**
 * The index: what exists, how complete each season is, and each club's finish in each season (so a club's history
 * needs no season files).
 * @param {any[]} files season files
 * @param {Date} now
 */
export function buildIndex(files, now) {
  const sorted = [...files].sort((a, b) => b.year - a.year);
  /** @type {Record<string, string>} */
  const names = {};
  for (const f of sorted) for (const c of f.clubs) if (!names[c.id]) names[c.id] = c.name;
  return {
    version: SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    source: "ESPN",
    clubs: names,
    seasons: sorted.map((f) => ({
      year: f.year,
      label: f.label,
      builtAt: f.builtAt,
      champion: f.clubs[f.table[0].club].id,
      results: f.coverage.results,
      fromSchedules: f.coverage.fromSchedules,
      flags: f.flags.length,
      tableAgrees: f.coverage.tableAgrees,
      leaders: f.coverage.leaders,
      finish: f.table.map((/** @type {ArchiveRow} */ r) => [f.clubs[r.club].id, r.pos, r.pts]),
    })),
  };
}

/** @param {unknown} year */
export const seasonFile = (year) => `${year}.json`;
