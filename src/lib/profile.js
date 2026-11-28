// @ts-check
/**
 * Player profile and comparison figures built from what lib/player.js parses. Pure functions. A figure the
 * source doesn't give stays null (shown "–"), never 0. ESPN's game log has no minutes, so none are derived
 * per match.
 */
import { seasonStats } from "./player.js";

/** @typedef {import("./player.js").GameLogEntry} GameLogEntry */
/** @typedef {{ key: string, label: string, value: number | string | null, note?: string }} Card */

/**
 * The headline cards for a player's season, by position: goalkeepers get saves and shots faced where others
 * get goals and shots.
 * @param {{ stats?: Record<string, number | null>, group?: string } | null} player a parsed roster player
 * @param {{ minutes: number, starts: number | null } | null | undefined} fpl league.json minutes entry
 * @returns {Card[]}
 */
export function profileCards(player, fpl) {
  const rows = seasonStats(player, fpl);
  const get = (/** @type {string} */ key) => rows.find((r) => r.key === key)?.value ?? null;
  const s = player?.stats ?? {};
  const raw = (/** @type {string} */ key) => (key in s ? s[key] : null);
  const apps = raw("appearances");
  const subs = raw("subIns");
  const base = [
    { key: "appearances", label: "Appearances", value: apps },
    { key: "starts", label: "Starts", value: apps != null && subs != null ? apps - subs : null },
    { key: "minutes", label: "Minutes", value: get("minutes"), note: "FPL" },
  ];
  const cards = [
    { key: "yellowCards", label: "Yellow cards", value: raw("yellowCards") },
    { key: "redCards", label: "Red cards", value: raw("redCards") },
  ];
  if (player?.group === "Goalkeepers") {
    const saves = raw("saves");
    const faced = raw("shotsFaced");
    return [
      ...base,
      { key: "saves", label: "Saves", value: saves },
      { key: "shotsFaced", label: "Shots faced", value: faced },
      { key: "goalsConceded", label: "Goals conceded", value: raw("goalsConceded") },
      {
        key: "savePct",
        label: "Saves per shot faced",
        value: saves != null && faced ? `${Math.round((saves / faced) * 100)}%` : null,
      },
      ...cards,
    ];
  }
  return [
    ...base,
    { key: "totalGoals", label: "Goals", value: raw("totalGoals") },
    { key: "goalAssists", label: "Assists", value: raw("goalAssists") },
    { key: "totalShots", label: "Shots", value: raw("totalShots") },
    { key: "shotsOnTarget", label: "Shots on target", value: raw("shotsOnTarget") },
    { key: "goalsPer90", label: "Goals per 90", value: get("goalsPer90") },
    { key: "assistsPer90", label: "Assists per 90", value: get("assistsPer90") },
    { key: "foulsSuffered", label: "Fouls won", value: raw("foulsSuffered") },
    { key: "foulsCommitted", label: "Fouls committed", value: raw("foulsCommitted") },
    { key: "offsides", label: "Offsides", value: raw("offsides") },
    ...cards,
  ];
}

/** The match statistics charted over recent games, by position. @param {boolean} keeper */
export const trendKeys = (keeper) =>
  keeper
    ? /** @type {const} */ ([
        ["saves", "Saves"],
        ["goalsConceded", "Goals conceded"],
        ["shotsFaced", "Shots faced"],
      ])
    : /** @type {const} */ ([
        ["totalGoals", "Goals"],
        ["goalAssists", "Assists"],
        ["totalShots", "Shots"],
        ["shotsOnTarget", "Shots on target"],
      ]);

/**
 * One statistic over the last `n` matches, oldest first. Null (not zero) where ESPN gives nothing. Returns
 * null when fewer than two matches have a figure: too little to draw without misleading.
 * @param {GameLogEntry[]} games newest first
 * @param {string} key
 * @param {number} [n]
 */
export function trend(games, key, n = 10) {
  const points = games
    .slice(0, n)
    .reverse()
    .map((g) => ({ game: g, value: g.stats[key] ?? null }));
  if (points.filter((p) => p.value != null).length < 2) return null;
  const known = /** @type {number[]} */ (points.flatMap((p) => (p.value == null ? [] : [p.value])));
  return {
    points,
    max: Math.max(...known),
    total: known.reduce((a, b) => a + b, 0),
    missing: points.length - known.length,
  };
}

/**
 * A factual reason a match stands out, or null. Not a rating.
 * @param {GameLogEntry} game
 * @param {boolean} keeper
 */
export function standout(game, keeper) {
  if (keeper) return game.stats.goalsConceded === 0 ? "None conceded" : null;
  const g = game.stats.totalGoals ?? 0;
  const a = game.stats.goalAssists ?? 0;
  if (!g && !a) return null;
  return [g && `${g} ${g === 1 ? "goal" : "goals"}`, a && `${a} ${a === 1 ? "assist" : "assists"}`]
    .filter(Boolean)
    .join(", ");
}

/**
 * Totals over the last `n` matches; a figure is null when any of those matches lacks it.
 * @param {GameLogEntry[]} games newest first
 * @param {string[]} keys
 */
export function recentTotals(games, keys, n = 5) {
  const list = games.slice(0, n);
  /** @type {Record<string, number | null>} */
  const totals = {};
  for (const k of keys)
    totals[k] =
      list.length && list.every((g) => g.stats[k] != null)
        ? list.reduce((s, g) => s + /** @type {number} */ (g.stats[k]), 0)
        : null;
  return { played: list.length, results: list.map((g) => g.result).reverse(), totals };
}
