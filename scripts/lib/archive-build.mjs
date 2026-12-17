// @ts-check
/**
 * Builds season files from ESPN, once (scripts/build-archive.mjs, or fetch-data.mjs when ARCHIVE_BUILD is set).
 * The 4-hourly run never calls this. `getJson` is injected so tests need no network: it resolves to the parsed
 * JSON, or null for "not there" (HTTP 404), and throws on any other failure.
 */
import {
  buildIndex,
  buildSeason,
  FIRST_SEASON,
  readStandings,
  seasonMonths,
  SEASON_MATCHES,
  pickResults,
} from "./archive.mjs";

const SB = "https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard";
export const standingsUrl = (/** @type {number} */ year) =>
  `https://site.web.api.espn.com/apis/v2/sports/soccer/eng.1/standings?season=${year}`;
/** `limit` must stay above the busiest month (108 in December 2009): a month that fills it is treated as cut off. */
export const MONTH_LIMIT = 200;
export const monthUrl = (/** @type {string} */ ym) => `${SB}?dates=${ym}&limit=${MONTH_LIMIT}`;
export const leadersUrl = (/** @type {number} */ year) =>
  `https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/statistics?season=${year}`;
export const scheduleUrl = (/** @type {string} */ id, /** @type {number} */ year) =>
  `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/teams/${id}/schedule?season=${year}`;

/**
 * @template T
 * @param {(() => Promise<T>)[]} jobs @param {number} limit
 * @returns {Promise<T[]>}
 */
async function pool(jobs, limit) {
  /** @type {T[]} */
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await jobs[i]();
      }
    }),
  );
  return out;
}

/**
 * Builds one season.
 * @param {{ year: number, now: Date, getJson: (url: string) => Promise<any>, concurrency?: number }} o
 * @returns {Promise<{ file: any, requests: number } | { error: string, requests: number }>}
 */
export async function buildSeasonFromEspn({ year, now, getJson, concurrency = 6 }) {
  let requests = 0;
  /** @param {string} url */
  const get = async (url) => {
    requests++;
    return getJson(url);
  };
  try {
    const standings = await get(standingsUrl(year));
    const read = readStandings(standings);
    if (!read) return { error: "ESPN has no table for this season", requests };
    if (!read.complete) return { error: "the season is not complete (every club must have played 38)", requests };
    /** @type {any[]} */
    const events = [];
    const cut = [];
    const months = await pool(
      seasonMonths(year).map((ym) => async () => ({ ym, json: await get(monthUrl(ym)) })),
      concurrency,
    );
    for (const { ym, json } of months) {
      const list = Array.isArray(json?.events) ? json.events : [];
      if (list.length >= MONTH_LIMIT) cut.push(ym);
      events.push(...list);
    }
    if (cut.length) return { error: `the scoreboard for ${cut.join(", ")} may be cut off at ${MONTH_LIMIT}`, requests };
    /** @type {any[] | null} */
    let scheduleEvents = null;
    if (pickResults(events, read.clubs, year).results.length < SEASON_MATCHES) {
      const lists = await pool(
        read.clubs.map((c) => async () => {
          const j = await get(scheduleUrl(c.id, year));
          return Array.isArray(j?.events) ? j.events : [];
        }),
        concurrency,
      );
      scheduleEvents = lists.flat();
    }
    const leaders = await get(leadersUrl(year));
    const built = buildSeason({ year, now, standings, events, scheduleEvents, leaders });
    return "error" in built ? { error: built.error, requests } : { file: built.file, requests };
  } catch (err) {
    return { error: `ESPN request failed: ${/** @type {any} */ (err)?.message ?? err}`, requests };
  }
}

/**
 * Builds the listed seasons (default: every season from FIRST_SEASON to `lastYear`) and returns the files plus a
 * report; seasons that fail are listed with the reason, never guessed.
 * @param {{ years?: number[], lastYear: number, now: Date, getJson: (url: string) => Promise<any>, log?: (s: string) => void }} o
 */
export async function buildArchive({ years, lastYear, now, getJson, log = () => {} }) {
  const list = years ?? Array.from({ length: lastYear - FIRST_SEASON + 1 }, (_, i) => FIRST_SEASON + i);
  /** @type {any[]} */
  const files = [];
  /** @type {{ year: number, error: string }[]} */
  const failed = [];
  let requests = 0;
  for (const year of list) {
    const r = await buildSeasonFromEspn({ year, now, getJson });
    requests += r.requests;
    if ("file" in r) {
      files.push(r.file);
      log(
        `${r.file.label}: ${r.file.coverage.results} results (${r.file.coverage.fromSchedules} from club schedules), ${r.file.flags.length} flags, leaders ${r.file.coverage.leaders}`,
      );
    } else {
      failed.push({ year, error: r.error });
      log(`${year}: not built (${r.error})`);
    }
  }
  return { files, failed, requests, index: files.length ? buildIndex(files, now) : null };
}

/**
 * The regular run's part: fetch the season files the live site already serves, so each deploy keeps them. Never
 * rebuilds anything. `getJson` resolves to the parsed JSON (null when the live site has no such file) and throws on
 * a network failure; each file is tried twice.
 * @param {{ getJson: (path: string) => Promise<any>, have: Set<number>, validate: (f: any) => string[],
 *   validateIndex: (i: any) => string[] }} o `path` is relative to the data folder ("archive/2003.json")
 * @returns {Promise<{ files: any[], listed: number[], missing: number[], problems: string[] }>}
 */
export async function carryOverArchive({ getJson, have, validate, validateIndex }) {
  /** @type {string[]} */
  const problems = [];
  /** @param {string} path */
  const tryGet = async (path) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await getJson(path);
      } catch (err) {
        if (attempt) problems.push(`${path}: ${/** @type {any} */ (err)?.message ?? err}`);
      }
    }
    return undefined;
  };
  const index = await tryGet("archive/index.json");
  if (!index) return { files: [], listed: [], missing: [], problems };
  const bad = validateIndex(index);
  if (bad.length) {
    problems.push(`the live archive index fails its check: ${bad.slice(0, 3).join("; ")}`);
    return { files: [], listed: [], missing: [], problems };
  }
  const listed = /** @type {number[]} */ (index.seasons.map((/** @type {any} */ s) => s.year));
  const wanted = listed.filter((y) => !have.has(y));
  const got = await pool(
    wanted.map((year) => async () => ({ year, file: await tryGet(`archive/${year}.json`) })),
    4,
  );
  /** @type {any[]} */
  const files = [];
  /** @type {number[]} */
  const missing = [];
  for (const { year, file } of got) {
    const invalid = file ? validate(file) : ["no file"];
    if (file && !invalid.length && file.year === year) files.push(file);
    else {
      missing.push(year);
      if (file) problems.push(`archive/${year}.json fails its check: ${invalid.slice(0, 2).join("; ")}`);
    }
  }
  return { files, listed, missing, problems };
}
