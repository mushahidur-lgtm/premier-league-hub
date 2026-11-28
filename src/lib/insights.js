// @ts-check
/**
 * Fantasy insights: rankings of figures FPL already publishes. Past and present only, never a prediction.
 * Pure functions over lib/fpl.js rows (player, fixture run, share of minutes, availability).
 */
import { fixtureRun, fromGameweek, POSITIONS } from "./fpl.js";

/** @typedef {import("./fpl.js").Row} Row */

const top = (/** @type {Row[]} */ list, /** @type {(r: Row) => number} */ value, /** @type {number} */ n) =>
  [...list]
    .sort((a, b) => value(b) - value(a) || (b.player.points ?? 0) - (a.player.points ?? 0))
    .slice(0, n)
    .map((row) => ({ row, value: value(row) }));

/** Most total points in each position. @param {Row[]} list */
export const bestByPosition = (list, n = 3) =>
  POSITIONS.map((pos) => ({
    pos,
    players: top(
      list.filter((r) => r.player.pos === pos && r.player.points != null),
      (r) => /** @type {number} */ (r.player.points),
      n,
    ),
  }));

/**
 * Total points per £1m of today's price, among players who have played at least `minShare` of their club's
 * minutes (so a cheap substitute with one good game doesn't lead).
 * @param {Row[]} list
 */
export const bestValue = (list, n = 8, minShare = 0.5) =>
  top(
    list.filter((r) => r.player.points != null && r.player.price > 0 && (r.share ?? 0) >= minShare),
    (r) => /** @type {number} */ (r.player.points) / (r.player.price / 10),
    n,
  );

/**
 * Form (FPL's points per match over the last 30 days) above the season's points per match, by how far.
 * @param {Row[]} list
 */
export const improvingForm = (list, n = 8, minShare = 0.3) =>
  top(
    list.filter(
      (r) =>
        r.player.form != null && r.player.ppg != null && r.player.form > r.player.ppg && (r.share ?? 0) >= minShare,
    ),
    (r) => /** @type {number} */ (r.player.form) - /** @type {number} */ (r.player.ppg),
    n,
  );

/** Highest share of their club's league minutes. @param {Row[]} list */
export const mostMinutes = (list, n = 8) =>
  top(
    list.filter((r) => r.share != null),
    (r) => /** @type {number} */ (r.share),
    n,
  );

/** Widely owned players who aren't expected to be available (FPL's flag, or a news report). @param {Row[]} list */
export const availabilityConcerns = (list, n = 10) =>
  top(
    list.filter((r) => r.availability !== "available" && r.player.owned != null),
    (r) => /** @type {number} */ (r.player.owned),
    n,
  );

/**
 * Every club's run over the next `n` gameweeks, easiest average difficulty first (unrated last).
 * @param {import("./fpl.js").Fpl} fpl
 */
export function clubRuns(fpl, n = 5) {
  const from = fromGameweek(fpl);
  return Object.entries(fpl.clubs)
    .map(([slug, club]) => ({ slug, run: fixtureRun(club, from, n) }))
    .sort((a, b) => (a.run.difficulty ?? 9) - (b.run.difficulty ?? 9) || b.run.matches - a.run.matches);
}
