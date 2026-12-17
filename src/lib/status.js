// @ts-check
/**
 * Data status (#/status), worked out from data/meta.json: the pipeline's run report, which carries each data
 * file's `asOf`, `missing` and `carriedOver` from the same run. Pure.
 *
 * `parseStatus` keeps counts, dates, flags and known part names only. No text from the file (feed addresses,
 * error messages, problems) gets through, so none can reach the page.
 *
 * A part is: unavailable (listed missing, or no date) > delayed (its own date is older than the threshold) >
 * degraded (carried over, or something in it failed) > healthy. "unknown" is a file written before meta.json
 * reported that data: never assumed healthy.
 */
import { expectObject, isObj } from "./validate.js";
import { FetchError } from "./errors.js";
import { OUTLETS } from "./sources.js";

/** @typedef {"healthy" | "unknown" | "degraded" | "delayed" | "unavailable"} Health */

export const HEALTH_LABEL = {
  healthy: "Healthy",
  unknown: "Not reported",
  degraded: "Degraded",
  delayed: "Delayed",
  unavailable: "Unavailable",
};
/** Worst last. */
const RANK = /** @type {const} */ (["healthy", "unknown", "degraded", "delayed", "unavailable"]);

const LEAGUE_PARTS = /** @type {const} */ (["gameweeks", "form", "leaders", "minutes"]);
const STATS_PARTS = /** @type {const} */ (["current", "previous", "players"]);

/**
 * @typedef {{ missing: string[], carriedOver: string[], asOf: Record<string, Date | null> }} Block
 * @typedef {{
 *   generatedAt: Date,
 *   counts: Record<"feeds" | "feedsOk" | "items" | "rostersOk" | "players", number | null>,
 *   rosters: number | null,
 *   league: Block | null,
 *   stats: (Block & { gaps: number | null }) | null,
 *   fpl: { asOf: Date | null, carriedOver: boolean, players: number | null } | null,
 *   archive: { asOf: Date | null, seasons: number | null, missing: number, problems: number } | null,
 * }} StatusData
 */

const count = (/** @type {unknown} */ v) =>
  Number.isInteger(v) && /** @type {number} */ (v) >= 0 ? /** @type {number} */ (v) : null;

/** @param {unknown} v */
const toDate = (v) => {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** @param {unknown} list @param {readonly string[]} known */
const only = (list, known) => (Array.isArray(list) ? known.filter((k) => list.includes(k)) : []);

/** @param {any} b @param {readonly string[]} parts @returns {Block | null} */
const block = (b, parts) =>
  isObj(b) && Array.isArray(b.missing)
    ? {
        missing: only(b.missing, parts),
        carriedOver: only(b.carriedOver, parts),
        asOf: Object.fromEntries(parts.map((p) => [p, toDate(b.asOf?.[p])])),
      }
    : null;

/**
 * @param {unknown} json meta.json
 * @returns {StatusData}
 */
export function parseStatus(json) {
  const m = /** @type {any} */ (expectObject(json, "status file"));
  const generatedAt = toDate(m.generatedAt);
  if (!generatedAt) throw new FetchError("Unexpected status file", "data");
  const c = isObj(m.counts) ? m.counts : {};
  const stats = block(m.stats, STATS_PARTS);
  return {
    generatedAt,
    counts: {
      feeds: count(c.feeds),
      feedsOk: count(c.feedsOk),
      items: count(c.items),
      rostersOk: count(c.rostersOk),
      players: count(c.players),
    },
    rosters: Array.isArray(m.rosters) ? m.rosters.length : null,
    league: block(m.league, LEAGUE_PARTS),
    stats: stats && { ...stats, gaps: count(m.stats.gaps) },
    fpl: isObj(m.fpl)
      ? { asOf: toDate(m.fpl.asOf), carriedOver: m.fpl.carriedOver === true, players: count(m.fpl.players) }
      : null,
    archive: isObj(m.archive)
      ? {
          asOf: toDate(m.archive.asOf),
          seasons: count(m.archive.seasons),
          missing: Array.isArray(m.archive.missing) ? m.archive.missing.length : 0,
          problems: Array.isArray(m.archive.problems) ? m.archive.problems.length : 0,
        }
      : null,
  };
}

/**
 * @typedef {{ id: string, label: string, at: Date | null, carried: boolean, health: Health }} Part
 * @typedef {{ id: string, title: string, provider: string, affects: string, health: Health, parts: Part[],
 *   facts: { label: string, value: string }[] }} Dataset
 */

/**
 * @param {{ id: string, label: string, at: Date | null, carried?: boolean, missing?: boolean,
 *   short?: boolean }} part `short`: something inside it failed
 * @param {number} now @param {number} staleAfter
 * @returns {Part}
 */
function judge({ id, label, at, carried = false, missing = false, short = false }, now, staleAfter) {
  const gone = missing || !at;
  return {
    id,
    label,
    at: gone ? null : at,
    carried: !gone && carried,
    health: gone
      ? "unavailable"
      : now - at.getTime() > staleAfter
        ? "delayed"
        : carried || short
          ? "degraded"
          : "healthy",
  };
}

/**
 * A dataset is unavailable only when every part is; with some parts left it is degraded at least.
 * @param {Part[]} parts
 * @returns {Health}
 */
export function combine(parts) {
  if (!parts.length) return "unknown";
  if (parts.every((p) => p.health === "unavailable")) return "unavailable";
  return parts.reduce((worst, p) => {
    const h = p.health === "unavailable" ? "degraded" : p.health;
    return RANK.indexOf(h) > RANK.indexOf(worst) ? h : worst;
  }, /** @type {Health} */ ("healthy"));
}

/** The worst of the datasets, for the page's summary line. @param {Dataset[]} datasets @returns {Health} */
export const overall = (datasets) =>
  datasets.reduce(
    (worst, d) => (RANK.indexOf(d.health) > RANK.indexOf(worst) ? d.health : worst),
    /** @type {Health} */ ("healthy"),
  );

const OUTLET_NAMES = Object.values(OUTLETS)
  .map((o) => o.name)
  .join(", ");

/** @param {string} label @param {number | null} ok @param {number | null} total */
const ofFact = (label, ok, total) => (ok == null || total == null ? [] : [{ label, value: `${ok} of ${total}` }]);
/** @param {string} label @param {number | null} n */
const fact = (label, n) => (n == null ? [] : [{ label, value: String(n) }]);

/**
 * @param {StatusData} s
 * @param {{ now?: number, staleAfter: number }} opts `staleAfter`: how old a part may be before it is "delayed"
 * @returns {Dataset[]}
 */
export function buildStatus(s, { now = Date.now(), staleAfter }) {
  const part = (/** @type {Parameters<typeof judge>[0]} */ p) => judge(p, now, staleAfter);
  /** @param {Omit<Dataset, "health">} d @returns {Dataset} */
  const dataset = (d) => ({ ...d, health: combine(d.parts) });
  /** @param {Block | null} b @param {Record<string, string>} labels @param {Record<string, boolean>} [short] */
  const fromBlock = (b, labels, short = {}) =>
    b
      ? Object.entries(labels).map(([id, label]) =>
          part({
            id,
            label,
            at: b.asOf[id],
            missing: b.missing.includes(id),
            carried: b.carriedOver.includes(id),
            short: short[id],
          }),
        )
      : [];

  const c = s.counts;
  const short =
    (c.feeds != null && c.feedsOk != null && c.feedsOk < c.feeds) ||
    (s.rosters != null && c.rostersOk != null && c.rostersOk < s.rosters);
  const gaps = (s.stats?.gaps ?? 0) > 0;

  const list = [
    dataset({
      id: "news",
      title: "News headlines",
      provider: OUTLET_NAMES,
      affects: "Headlines on the home page, club pages and search, and the injury notes beside players.",
      parts: [part({ id: "stories", label: "Stories and player tags", at: s.generatedAt, short })],
      facts: [
        ...ofFact("News feeds that answered", c.feedsOk, c.feeds),
        ...fact("Stories", c.items),
        ...ofFact("Squads read for player tags", c.rostersOk, s.rosters),
        ...fact("Squad players", c.players),
      ],
    }),
    dataset({
      id: "league",
      title: "Gameweeks, form and leaders",
      provider: "Fantasy Premier League and ESPN",
      affects:
        "Gameweek pages, form guides, fixture search, My Football, top scorers and the minutes shown for players.",
      parts: fromBlock(s.league, {
        gameweeks: "Gameweeks and fixtures",
        form: "Club form",
        leaders: "Top scorers and assists",
        minutes: "Player minutes",
      }),
      facts: [],
    }),
    dataset({
      id: "fpl",
      title: "Fantasy players and prices",
      provider: "Fantasy Premier League",
      affects: "The Fantasy pages: players, squad, planners and fixture difficulty.",
      parts: s.fpl
        ? [
            part({
              id: "fpl",
              label: "Players, prices and fixtures",
              at: s.fpl.asOf,
              carried: s.fpl.carriedOver,
            }),
          ]
        : [],
      facts: s.fpl?.asOf ? fact("Player records", s.fpl.players) : [],
    }),
    dataset({
      id: "stats",
      title: "Season statistics",
      provider: "ESPN, with minutes and expected goals from Fantasy Premier League",
      affects: "The Statistics page and the player figures on My Football.",
      parts: fromBlock(
        s.stats,
        { current: "This season’s club figures", previous: "Last season’s club figures", players: "Player figures" },
        { current: gaps, previous: gaps },
      ),
      facts: gaps ? fact("Club seasons without figures", s.stats?.gaps ?? null) : [],
    }),
  ];
  // Shown once there is something to report: before the first archive is built, there is no fault to show.
  if (s.archive && (s.archive.seasons || s.archive.missing || s.archive.problems)) {
    list.push(
      dataset({
        id: "archive",
        title: "Historical archive",
        provider: "ESPN",
        affects: "The Archive: tables, results and top scorers of completed seasons from 2002-03.",
        // Built once and carried over, so its age is not a fault: only a season that could not be carried over is.
        parts: s.archive
          ? [
              judge(
                {
                  id: "seasons",
                  label: "Completed seasons",
                  at: s.archive.asOf,
                  missing: !s.archive.seasons,
                  short: s.archive.missing > 0,
                },
                now,
                Infinity,
              ),
            ]
          : [],
        facts: s.archive?.seasons
          ? [
              ...fact("Seasons", s.archive.seasons),
              ...(s.archive.missing ? fact("Seasons not carried over", s.archive.missing) : []),
            ]
          : [],
      }),
    );
  }
  return list;
}
