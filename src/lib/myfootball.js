// @ts-check
/**
 * What the My Football dashboard shows about followed clubs and players, from data the site already loads:
 * FPL's season fixture list (league.json), ESPN's scoreboard for the current gameweek, this season's player
 * figures (stats.json) and FPL's player list (fpl.json). Nothing here fetches.
 */
import { clubBySlug } from "../config/clubs.js";
import { matchPhase } from "./hero.js";
import { fixtureAsMatch } from "./league.js";

const COMING = new Set(["upcoming", "kickoff-passed"]);
const time = (/** @type {any} */ m) => m.date?.getTime?.() ?? Number.POSITIVE_INFINITY;
/** ESPN lists a pairing once a season in each direction. @param {any} m */
const pair = (m) => `${m.home.id}-${m.away.id}`;

/**
 * One club's live match, next fixture and latest result. FPL's list covers the season; where ESPN's matches
 * include the same pairing, ESPN's state and score are used.
 * @param {import("./league.js").LeagueFixture[] | null} fixtures
 * @param {string} slug
 * @param {any[]} espn parsed scoreboard matches
 * @param {number} now
 * @returns {{ live: any, next: any, last: any }}
 */
export function clubMatches(fixtures, slug, espn, now) {
  const scored = new Map(espn.map((m) => [pair(m), m]));
  const all = (fixtures ?? [])
    .filter((f) => clubBySlug(f.home) && clubBySlug(f.away) && (f.home === slug || f.away === slug))
    .map((f) => {
      const own = fixtureAsMatch(f);
      const live = scored.get(pair(own));
      return live ? { ...live, fplId: f.id } : own;
    })
    .sort((a, b) => time(a) - time(b));
  const inPhase = (/** @type {(p: string) => boolean} */ test) => all.filter((m) => test(matchPhase(m, now)));
  return {
    live: inPhase((p) => p === "live")[0] ?? null,
    next: inPhase((p) => COMING.has(p))[0] ?? null,
    last: inPhase((p) => p === "completed").at(-1) ?? null,
  };
}

/**
 * A gameweek's matches that involve followed clubs (live first, then still to come, then the rest, newest
 * first), and the live matches that don't.
 * @param {any[]} matches
 * @param {string[]} espnIds followed clubs' ESPN ids
 * @param {number} now
 */
export function followedMatches(matches, espnIds, now) {
  const ids = new Set(espnIds);
  const involves = (/** @type {any} */ m) => ids.has(m.home.id) || ids.has(m.away.id);
  const group = (/** @type {any} */ m) => {
    const p = matchPhase(m, now);
    return p === "live" ? 0 : COMING.has(p) ? 1 : 2;
  };
  const mine = matches
    .filter(involves)
    .sort((a, b) => group(a) - group(b) || (group(a) === 2 ? time(b) - time(a) : time(a) - time(b)));
  return { mine, otherLive: matches.filter((m) => !involves(m) && matchPhase(m, now) === "live") };
}

/**
 * A followed player as the data now has them. The club comes from this season's figures (which follow a
 * transfer), then FPL, then the label saved when they were followed. `listed` is false when neither source has
 * the player: their saved labels are all there is, and nothing about them is guessed.
 * @param {{ id: string, name: string, club: string | null }} follow
 * @param {any[] | null | undefined} stats stats.json player rows
 * @param {any[] | null | undefined} fpl fpl.json players
 */
export function resolvePlayer(follow, stats, fpl) {
  const figures = stats?.find((p) => p.id === follow.id) ?? null;
  const fantasy = fpl?.find((p) => p.espn === follow.id) ?? null;
  return {
    id: follow.id,
    name: figures?.name ?? fantasy?.espnName ?? follow.name,
    club: figures?.club ?? fantasy?.club ?? follow.club,
    position: figures?.position ?? null,
    figures,
    listed: !!(figures || fantasy),
  };
}
