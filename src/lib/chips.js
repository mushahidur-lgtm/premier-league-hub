// @ts-check
/**
 * Chip planning. FPL's data gives each chip's gameweek window. It says nothing about which chips a manager has
 * used (that is typed in here), and nothing about what a chip does or that only one can be played a gameweek,
 * so those are stated as assumptions. Blank and double gameweeks come from the fixtures as currently
 * scheduled; FPL moves matches, so they can change. Pure functions.
 */
import { CLUBS } from "../config/clubs.js";
import { fromGameweek } from "./fpl.js";
import { squadPlayers } from "./squad.js";

/**
 * @typedef {import("./fpl.js").Fpl} Fpl
 * @typedef {import("./fpl.js").FplChip} FplChip
 * @typedef {import("./squad.js").Squad} Squad
 * @typedef {{ gameweek: number | null, home: string, away: string }} Fixture
 * @typedef {{ used: Record<string, boolean>, plan: Record<string, number> }} ChipState
 */

export const CHIPS_KEY = "plh-fpl-chips-v1";

const NAMES = /** @type {Record<string, string>} */ ({
  wildcard: "Wildcard",
  freehit: "Free Hit",
  bboost: "Bench Boost",
  "3xc": "Triple Captain",
});

/** FPL's own name when it adds a chip this page doesn't know. */
export const chipName = (/** @type {string} */ name) => NAMES[name] ?? name;
export const chipKey = (/** @type {FplChip} */ c) => `${c.name}-${c.start}-${c.stop}`;

/**
 * Which clubs have no match, or two, in a gameweek; null when the fixture list is missing or has nothing
 * scheduled for it (so no club is ever called blank just because the data stops).
 * @param {Fixture[] | null | undefined} fixtures
 * @param {number} gw
 */
export function gameweekOutlook(fixtures, gw) {
  const week = (fixtures ?? []).filter((f) => f.gameweek === gw);
  if (!week.length) return null;
  /** @type {Map<string, number>} */
  const matches = new Map(CLUBS.map((c) => [c.slug, 0]));
  for (const f of week)
    for (const slug of [f.home, f.away]) if (matches.has(slug)) matches.set(slug, (matches.get(slug) ?? 0) + 1);
  const list = [...matches];
  return {
    matches,
    blank: list.filter(([, n]) => n === 0).map(([slug]) => slug),
    double: list.filter(([, n]) => n > 1).map(([slug]) => slug),
  };
}

/**
 * The planned squad in one gameweek: who has no match or two, how many matches the XI and bench have, and the
 * average of FPL's difficulty where fpl.json rates those fixtures (it only holds the next few gameweeks).
 * @param {Squad} squad
 * @param {Fpl} fpl
 * @param {Fixture[] | null | undefined} fixtures
 * @param {number} gw
 */
export function squadWeek(squad, fpl, fixtures, gw) {
  const outlook = gameweekOutlook(fixtures, gw);
  if (!outlook) return null;
  /** @type {string[]} */
  const blank = [];
  /** @type {string[]} */
  const double = [];
  /** @type {number[]} */
  const rated = [];
  let xiMatches = 0;
  let benchMatches = 0;
  for (const { pick, player } of squadPlayers(squad, fpl)) {
    if (!player) continue;
    const n = outlook.matches.get(player.club) ?? 0;
    if (n === 0) blank.push(player.name);
    if (n > 1) double.push(player.name);
    if (pick.start) xiMatches += n;
    else benchMatches += n;
    for (const f of fpl.clubs[player.club]?.fixtures ?? []) if (f.gw === gw && f.fdr != null) rated.push(f.fdr);
  }
  const difficulty = rated.length ? Math.round((rated.reduce((s, x) => s + x, 0) / rated.length) * 10) / 10 : null;
  return { blank, double, xiMatches, benchMatches, difficulty };
}

/**
 * Saved marks and plans for this season's chip windows; anything else is dropped.
 * @param {unknown} raw
 * @param {Fpl} fpl
 * @returns {ChipState}
 */
export function parseChipState(raw, fpl) {
  const s = /** @type {any} */ (raw);
  /** @type {ChipState} */
  const out = { used: {}, plan: {} };
  if (!s || typeof s !== "object" || s.v !== 1 || s.season !== fpl.season) return out;
  for (const chip of fpl.chips ?? []) {
    const key = chipKey(chip);
    if (s.used?.[key] === true) out.used[key] = true;
    const gw = s.plan?.[key];
    if (Number.isInteger(gw) && gw >= 1 && gw <= 99) out.plan[key] = gw;
  }
  return out;
}

export const savedChipState = (/** @type {ChipState} */ state, /** @type {Fpl} */ fpl) => ({
  v: 1,
  season: fpl.season,
  ...state,
});

/**
 * Plans that can't happen as written.
 * @param {ChipState} state
 * @param {Fpl} fpl
 * @returns {string[]}
 */
export function planWarnings(state, fpl) {
  const from = fromGameweek(fpl);
  /** @type {string[]} */
  const out = [];
  /** @type {Map<number, string[]>} */
  const byWeek = new Map();
  for (const chip of fpl.chips ?? []) {
    const key = chipKey(chip);
    const gw = state.plan[key];
    if (gw == null) continue;
    const name = chipName(chip.name);
    if (state.used[key]) out.push(`${name} is marked as used, but is planned for Gameweek ${gw}.`);
    if (gw < chip.start || gw > chip.stop)
      out.push(`${name} can only be played in Gameweeks ${chip.start}–${chip.stop} (FPL), not Gameweek ${gw}.`);
    else if (gw < from) out.push(`Gameweek ${gw}, planned for ${name}, has passed.`);
    byWeek.set(gw, [...(byWeek.get(gw) ?? []), name]);
  }
  for (const [gw, names] of byWeek)
    if (names.length > 1)
      out.push(`${names.join(" and ")} are both planned for Gameweek ${gw}. We assume one chip a gameweek.`);
  return out;
}
